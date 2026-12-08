import { splitEventName } from "@/lib/event-card";
import { groupBoutsBySegment } from "@/lib/event-sections";
import { sectionsEarliestFirst, segmentLabel, segmentStart } from "@/lib/live-sala";
import { sedeEs } from "@/lib/sede";
import { SITE_URL } from "@/lib/site-url";
import type { EventDetail } from "@/lib/types";

// [d-20] «Añadir al calendario» (maqueta-envivo, Thursday pane, under the
// Horario): the night's segments as an iCalendar file (RFC 5545), one VEVENT
// per segment with a REAL start, from the same data as the room's schedule
// (lib/live-sala.ts scheduleCards: groupBoutsBySegment + segmentStart).
//
// The rules of the format this file keeps, each pinned by event-ics.test.ts:
// - every line ends in CRLF, the last one too (§3.1);
// - a content line longer than 75 OCTETS (UTF-8, not characters) is folded:
//   CRLF + one space, never inside a multi-byte character (§3.1);
// - TEXT values escape «\», «;», «,» and the newline (§3.3.11);
// - every time is UTC («…Z»): a 03:00 main event in Madrid is 02:00Z the same
//   Sunday, and no VTIMEZONE is needed;
// - UID is stable per event and segment (a phone that imports it twice
//   updates, it does not duplicate); DTSTAMP is when the file was made;
// - DTEND is the next segment's start, or start + 2 h for the last one (the
//   UFC does not publish when a card ends).
// A segment with no time is left out (never a made-up hour); with none, or
// once the night is well over (ICS_EXPIRES_AFTER_MS after the last segment's
// start), there is no file (null: the route's 404).
// Pure: the event and `now` in, the file out (app/eventos/[id]/calendario.ics).

const CRLF = "\r\n";
/** The last segment has no published end: two hours, the length of a UFC main card's broadcast slot. */
export const LAST_SEGMENT_MS = 2 * 60 * 60 * 1000;
/**
 * How long after the LAST segment's start the file is still served. Not its
 * DTEND: the 2 h slot is a guess, and a 03:00 Madrid main card (Las Vegas) is
 * often still running at 05:05, when the link 404'd (Codex review, d-20).
 * 12 h covers the longest night and the morning after, then the file goes.
 */
export const ICS_EXPIRES_AFTER_MS = 12 * 60 * 60 * 1000;
const MAX_OCTETS = 75;

/**
 * The route's cache: none of its own. getEventDetail already keeps the event
 * up to 60 s (lib/queries/events.ts); a CDN minute ON TOP of it would let the
 * file be up to ~120 s old while /eventos/<id> is at most 60 s old. So the
 * browser and the CDN revalidate every time, and only the event detail's own
 * 60 s applies.
 */
export const ICS_CACHE_CONTROL = "public, max-age=0, must-revalidate";

/** Where the room's link points (app/eventos/[id]/calendario.ics/route.ts). */
export function icsHref(eventId: number): string {
  return `/eventos/${eventId}/calendario.ics`;
}

/** «20261213T020000Z». */
export function icsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** TEXT escaping (RFC 5545 §3.3.11): backslash, semicolon, comma and newline. */
export function icsEscape(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

const encoder = new TextEncoder();
const octets = (s: string) => encoder.encode(s).length;

/**
 * Folds one content line at 75 octets (RFC 5545 §3.1): the first chunk up to
 * 75, each next one a space plus up to 74. Cuts between code points only, so a
 * «á» or an emoji is never split in two. Returns the line WITHOUT its final CRLF.
 */
export function icsFold(line: string): string {
  if (octets(line) <= MAX_OCTETS) return line;
  const out: string[] = [];
  let chunk = "";
  let size = 0;
  let limit = MAX_OCTETS;
  for (const ch of line) {
    const n = octets(ch);
    if (size + n > limit) {
      out.push(chunk);
      chunk = "";
      size = 0;
      limit = MAX_OCTETS - 1; // the leading space counts
    }
    chunk += ch;
    size += n;
  }
  out.push(chunk);
  return out.join(`${CRLF} `);
}

export type IcsSegment = { key: string; label: string; start: Date; end: Date; fights: string[] };

type IcsEvent = Pick<EventDetail, "id" | "name" | "location" | "bouts" | "eventDate" | "startTime" | "prelimsTime" | "earlyPrelimsTime">;

/**
 * The night's segments with a real start, earliest first, each with its end
 * (the next one's start, else start + 2 h) and its fights («Charles Oliveira
 * vs Diego Lopes»), in the card's order.
 */
export function icsSegments(event: IcsEvent): IcsSegment[] {
  const timed = sectionsEarliestFirst(groupBoutsBySegment(event.bouts))
    .map((s) => ({ section: s, start: segmentStart(s.key, event) }))
    .filter((x): x is { section: (typeof x)["section"]; start: Date } => x.start != null);
  return timed.map(({ section, start }, i) => {
    const next = timed[i + 1]?.start;
    const end = next && next.getTime() > start.getTime() ? next : new Date(start.getTime() + LAST_SEGMENT_MS);
    return {
      key: section.key,
      label: segmentLabel(section),
      start,
      end,
      fights: section.bouts.map((b) => `${b.red.name} vs ${b.blue.name}`),
    };
  });
}

/** «UFC 335» for a numbered card; the whole name otherwise («UFC Fight Night: Adesanya vs. Magomedov»). */
export function icsTitle(name: string): string {
  const { series } = splitEventName(name);
  return series && /^UFC \d+$/i.test(series) ? series : name.trim();
}

/** A safe file name: ASCII letters, digits and dashes only («ufc-335.ics»). */
export function icsFilename(event: Pick<EventDetail, "id" | "name">): string {
  const slug = icsTitle(event.name)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${slug || `velada-${event.id}`}.ics`;
}

export function eventUrl(id: number): string {
  return `${SITE_URL}/eventos/${id}`;
}

/**
 * The .ics of the night, or null when it has no segment with a time or the
 * night is well over at `now` (ICS_EXPIRES_AFTER_MS after the last start).
 */
export function buildEventIcs(event: IcsEvent, now: Date): string | null {
  const segments = icsSegments(event);
  if (segments.length === 0) return null;
  const lastStart = Math.max(...segments.map((s) => s.start.getTime()));
  if (now.getTime() >= lastStart + ICS_EXPIRES_AFTER_MS) return null;
  const title = icsTitle(event.name);
  const url = eventUrl(event.id);
  const host = new URL(SITE_URL).host;
  const where = sedeEs(event.location) ?? event.location;
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MMA Status//La sala//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(title)}`,
  ];
  for (const s of segments) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:evento-${event.id}-${s.key}@${host}`,
      `DTSTAMP:${icsUtc(now)}`,
      `DTSTART:${icsUtc(s.start)}`,
      `DTEND:${icsUtc(s.end)}`,
      `SUMMARY:${icsEscape(`${title} · ${s.label}`)}`,
      `DESCRIPTION:${icsEscape([...s.fights, "", url].join("\n"))}`,
      ...(where ? [`LOCATION:${icsEscape(where)}`] : []),
      `URL:${url}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join(CRLF) + CRLF;
}
