import { describe, expect, it } from "vitest";

import { ICS_EXPIRES_AFTER_MS, LAST_SEGMENT_MS, buildEventIcs, icsEscape, icsFilename, icsFold, icsHref, icsSegments, icsTitle, icsUtc } from "@/lib/event-ics";
import { SITE_URL } from "@/lib/site-url";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// [d-20] «Añadir al calendario» of «La sala»: the night's segments as an
// iCalendar file (RFC 5545). The format's rules are the point here: CRLF,
// folding at 75 OCTETS, TEXT escaping, UTC times, a stable UID per segment.

function fighter(id: number, name: string): EventBoutFighter {
  return {
    id, name, nickname: null, headshotUrl: null, nationality: null, wins: 1, losses: 0, draws: 0, rank: null,
    heightCm: null, reachCm: null, stance: null, birthDate: null,
  };
}

function bout(fightId: number, order: number, segment: string | null, red: string, blue: string): EventBout {
  return {
    fightId, weightClass: null, method: null, endRound: null, endTime: null, scheduledRounds: order === 1 ? 5 : 3,
    winnerId: null, boutOrder: order, cardSegment: segment, status: null, isTitleFight: false, oddsRed: null, oddsBlue: null,
    red: fighter(fightId * 10 + 1, red), blue: fighter(fightId * 10 + 2, blue),
  };
}

type IcsInput = Parameters<typeof buildEventIcs>[0];

/** UFC 335 in Las Vegas: 23:00, 01:00 and 03:00 in Madrid (22:00Z Saturday, 00:00Z and 02:00Z Sunday). */
function vegas(over: Partial<EventDetail> = {}): IcsInput {
  return {
    id: 1200,
    name: "UFC 335: Oliveira vs. Lopes",
    eventDate: "2026-12-12",
    location: "T-Mobile Arena, Las Vegas, Nevada, USA",
    earlyPrelimsTime: "2026-12-12T22:00:00+00:00",
    prelimsTime: "2026-12-13T00:00:00+00:00",
    startTime: "2026-12-13T02:00:00+00:00",
    bouts: [
      bout(1, 1, "main", "Charles Oliveira", "Diego Lopes"),
      bout(2, 2, "main", "Alex Pereira", "Sergei Pavlovich"),
      bout(3, 3, "prelims", "Chris Gutierrez", "Cody Haddon"),
      bout(4, 4, "early_prelims", "Cameron Pasley", "Ateba Tafa"),
    ],
    ...over,
  };
}

const THURSDAY = new Date("2026-12-10T11:00:00Z");
const HOST = new URL(SITE_URL).host;
/** The logical lines: unfolded (CRLF + space removed) and split on CRLF. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n").slice(0, -1);
const prop = (lines: string[], name: string) => lines.filter((l) => l.startsWith(`${name}:`)).map((l) => l.slice(name.length + 1));

describe("event-ics · the format (RFC 5545)", () => {
  it("TEXT escaping: backslash, semicolon, comma and newline", () => {
    expect(icsEscape("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });

  it("UTC times with Z", () => {
    expect(icsUtc(new Date("2026-12-13T02:00:00+00:00"))).toBe("20261213T020000Z");
  });

  it("folds at 75 octets: CRLF + one space, each physical line ≤ 75 octets, unfolding gives the line back", () => {
    const line = `DESCRIPTION:${"x".repeat(200)}`;
    const folded = icsFold(line);
    const physical = folded.split("\r\n");
    expect(physical.length).toBeGreaterThan(2);
    for (const [i, p] of physical.entries()) {
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
      if (i > 0) expect(p.startsWith(" ")).toBe(true);
    }
    expect(new TextEncoder().encode(physical[0]).length).toBe(75);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });

  it("counts octets, not characters, and never splits a multi-byte character", () => {
    const line = `SUMMARY:${"Conceição á ñ 🥊 ".repeat(10)}`;
    const physical = icsFold(line).split("\r\n");
    for (const p of physical) {
      expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
      // a split surrogate pair or a split UTF-8 sequence would not round-trip
      expect(new TextDecoder("utf-8", { fatal: true }).decode(new TextEncoder().encode(p))).toBe(p);
      expect(p).not.toMatch(/[\uD800-\uDBFF]$/);
    }
    expect(icsFold(line).replace(/\r\n /g, "")).toBe(line);
  });

  it("a short line is not folded", () => {
    expect(icsFold("VERSION:2.0")).toBe("VERSION:2.0");
  });

  it("every line ends in CRLF (the last one too) and no bare LF or CR is left", () => {
    const ics = buildEventIcs(vegas(), THURSDAY)!;
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const p of ics.split("\r\n")) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75);
  });
});

describe("event-ics · the night", () => {
  it("Las Vegas card (03:00 in Madrid): three VEVENTs in UTC, across midnight, earliest first", () => {
    const lines = unfold(buildEventIcs(vegas(), THURSDAY)!);
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(3);
    expect(prop(lines, "DTSTART")).toEqual(["20261212T220000Z", "20261213T000000Z", "20261213T020000Z"]);
    // each ends when the next starts; the last, two hours later
    expect(prop(lines, "DTEND")).toEqual(["20261213T000000Z", "20261213T020000Z", "20261213T040000Z"]);
    expect(prop(lines, "SUMMARY")).toEqual([
      "UFC 335 · Preliminares tempranas",
      "UFC 335 · Preliminares",
      "UFC 335 · Cartelera estelar",
    ]);
  });

  it("stable UIDs per event and segment, and a DTSTAMP of when the file was made", () => {
    const a = unfold(buildEventIcs(vegas(), THURSDAY)!);
    const b = unfold(buildEventIcs(vegas(), new Date("2026-12-11T09:30:00Z"))!);
    expect(prop(a, "UID")).toEqual([
      `evento-1200-early_prelims@${HOST}`,
      `evento-1200-prelims@${HOST}`,
      `evento-1200-main@${HOST}`,
    ]);
    expect(prop(b, "UID")).toEqual(prop(a, "UID"));
    expect(prop(a, "DTSTAMP")).toEqual(Array(3).fill("20261210T110000Z"));
    expect(prop(b, "DTSTAMP")[0]).toBe("20261211T093000Z");
  });

  it("the production UID domain is mmastatus.app", () => {
    // SITE_URL unset falls back to the public domain (lib/site-url.ts)
    if (!process.env.SITE_URL) expect(HOST).toBe("mmastatus.app");
  });

  it("DESCRIPTION: the segment's fights and the event's URL, escaped; LOCATION in Spanish, commas escaped", () => {
    const lines = unfold(buildEventIcs(vegas(), THURSDAY)!);
    const main = prop(lines, "DESCRIPTION")[2];
    expect(main).toBe(`Charles Oliveira vs Diego Lopes\\nAlex Pereira vs Sergei Pavlovich\\n\\n${SITE_URL}/eventos/1200`);
    expect(prop(lines, "URL")[0]).toBe(`${SITE_URL}/eventos/1200`);
    const loc = prop(lines, "LOCATION")[0];
    expect(loc).toContain("\\,");
    expect(loc).not.toMatch(/[^\\],/);
  });

  it("a segment with no time is left out (never a made-up hour); the last timed one gets two hours", () => {
    const lines = unfold(buildEventIcs(vegas({ earlyPrelimsTime: null, prelimsTime: null }), THURSDAY)!);
    expect(prop(lines, "SUMMARY")).toEqual(["UFC 335 · Cartelera estelar"]);
    expect(prop(lines, "DTEND")).toEqual(["20261213T040000Z"]);
    expect(LAST_SEGMENT_MS).toBe(2 * 3600_000);
  });

  it("no segment with a time: no file", () => {
    expect(buildEventIcs(vegas({ earlyPrelimsTime: null, prelimsTime: null, startTime: null }), THURSDAY)).toBeNull();
  });

  it("a card with no segments: one «Cartelera» event at the first time", () => {
    const flat = vegas({ bouts: vegas().bouts.map((b) => ({ ...b, cardSegment: null })) });
    const lines = unfold(buildEventIcs(flat, THURSDAY)!);
    expect(prop(lines, "SUMMARY")).toEqual(["UFC 335 · Cartelera"]);
    expect(prop(lines, "DTSTART")).toEqual(["20261212T220000Z"]);
  });

  // [d-20] Codex review: the file used to go (404) at the last segment's DTEND,
  // two hours after a 03:00 Madrid main card started, with the card often still
  // running. It now stays until ICS_EXPIRES_AFTER_MS (12 h) after the last start.
  it("Las Vegas card: still a file during the main card and well past its 2 h DTEND (05:05 in Madrid)", () => {
    expect(buildEventIcs(vegas(), new Date("2026-12-13T03:00:00Z"))).not.toBeNull();
    // 05:05 in Madrid = 04:05Z: past DTEND (04:00Z), the card may still be on
    expect(buildEventIcs(vegas(), new Date("2026-12-13T04:05:00Z"))).not.toBeNull();
    // Sunday morning, still within the 12 h: a file
    expect(buildEventIcs(vegas(), new Date("2026-12-13T13:59:00Z"))).not.toBeNull();
    // DTEND stays the 2 h slot (the calendar entry does not grow)
    expect(prop(unfold(buildEventIcs(vegas(), new Date("2026-12-13T04:05:00Z"))!), "DTEND")[2]).toBe("20261213T040000Z");
  });

  it("a night well over (12 h after the last segment's start): no file", () => {
    expect(ICS_EXPIRES_AFTER_MS).toBe(12 * 3600_000);
    expect(buildEventIcs(vegas(), new Date("2026-12-13T14:00:00Z"))).toBeNull();
    expect(buildEventIcs(vegas(), new Date("2026-12-14T02:00:00Z"))).toBeNull();
  });

  it("segments in the card's order with their own labels", () => {
    expect(icsSegments(vegas()).map((s) => [s.key, s.label, s.fights.length])).toEqual([
      ["early_prelims", "Preliminares tempranas", 1],
      ["prelims", "Preliminares", 1],
      ["main", "Cartelera estelar", 2],
    ]);
  });
});

describe("event-ics · names", () => {
  it("«UFC 335» for a numbered card, the whole name for a Fight Night", () => {
    expect(icsTitle("UFC 335: Oliveira vs. Lopes")).toBe("UFC 335");
    expect(icsTitle("UFC Fight Night: Adesanya vs. Magomedov")).toBe("UFC Fight Night: Adesanya vs. Magomedov");
  });

  it("a safe file name: ASCII, dashes, .ics", () => {
    expect(icsFilename({ id: 1200, name: "UFC 335: Oliveira vs. Lopes" })).toBe("ufc-335.ics");
    expect(icsFilename({ id: 1105, name: "UFC Fight Night: Adesanya vs. Magomedov" })).toBe("ufc-fight-night-adesanya-vs-magomedov.ics");
    expect(icsFilename({ id: 7, name: "UFC Noche: Conceição \"x\"; y" })).toBe("ufc-noche-conceicao-x-y.ics");
    expect(icsFilename({ id: 9, name: "«»" })).toBe("velada-9.ics");
  });

  it("the room's link", () => {
    expect(icsHref(1200)).toBe("/eventos/1200/calendario.ics");
  });
});
