import { mainBoutOf } from "@/lib/event-card";
import type { BoutSection } from "@/lib/event-sections";
import { displayLastName } from "@/lib/fight-headline";
import { boutOutcome } from "@/lib/fight-result";
import { formatWeightClass } from "@/lib/format";
import { PRE_WINDOW_MS, firstSegmentStart, type LiveEventTimes } from "@/lib/live-event";
import type { PreviaView } from "@/lib/live-sala";
import type { PorraBout, PorraResultBout } from "@/lib/porra";
import type { EventBout } from "@/lib/types";

// [d-20] The server half of the porra (lib/porra.ts is the client half): what
// the client island needs, already in Spanish and minimal (serialisable
// props), with each corner's fighter id: the porra stores and scores the
// FIGHTER picked, so a corner corrected after the pick does not flip it.
// 🔒 Pro (lib/pro.ts): only the model's FAVOURITE leaves the server (free, as
// in previaView), never a %.

const MADRID = "Europe/Madrid";
const HOUR = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const WEEKDAY = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, weekday: "long" });

const surname = (name: string) => displayLastName(name) || name;

function cardOrder(sections: BoutSection[]): EventBout[] {
  const all = sections.flatMap((s) => s.bouts);
  const main = mainBoutOf(all) ?? all[0] ?? null;
  return main ? [main, ...all.filter((b) => b.fightId !== main.fightId)] : all;
}

/**
 * Every fight of the next card, in card order with the main event first (the
 * mock-up's full-width row), each with the model's favourite from the room's
 * own preview (previaView: frozen > this morning's). A fight with no row has
 * no «Modelo» (null), never a guess; «a la par» is «even».
 */
export function porraBouts(sections: BoutSection[], view: PreviaView | null): PorraBout[] {
  const rows = new Map(view?.sections.flatMap((s) => s.rows.map((r) => [r.bout.fightId, r] as const)) ?? []);
  return cardOrder(sections).map((b, i) => {
    const row = rows.get(b.fightId);
    const wc = b.weightClass ? formatWeightClass(b.weightClass) : null;
    const main = i === 0;
    return {
      fightId: b.fightId,
      redId: b.red.id,
      blueId: b.blue.id,
      red: surname(b.red.name),
      blue: surname(b.blue.name),
      label: [main ? "Estelar" : null, wc].filter(Boolean).join(" · "),
      main,
      model: row ? (row.corner ?? "even") : null,
    };
  });
}

export type PorraDeadline = {
  /** When the picks close (ISO): PRE_WINDOW_MS before the first segment. */
  closesAt: string;
  /** «las 23:00 del viernes», «la 01:00 del sábado» (Spain's time, the civil day). */
  text: string;
};

/**
 * When the picks close, in Spain's time. NOT the first segment: from
 * PRE_WINDOW_MS (24 h) before it, resolveLivePhase says "pre" and /en-vivo is
 * the night's preview broadcast, which has no porra (Saturday's page does not
 * change). So the porra closes when the room goes, and says so: promising
 * «las 23:00 del sábado» on a page that is gone by Friday at 23:00 was false
 * by a whole day. Null with no time (no deadline is made up).
 */
export function porraDeadline(times: LiveEventTimes): PorraDeadline | null {
  const first = firstSegmentStart(times);
  if (!first) return null;
  const at = new Date(first.getTime() - PRE_WINDOW_MS);
  const hour = HOUR.format(at);
  return {
    closesAt: at.toISOString(),
    text: `${hour.startsWith("01:") ? "la" : "las"} ${hour} del ${WEEKDAY.format(at)}`,
  };
}

/** The last night's fights with their results, for Sunday's comparison (every fight of the card). */
export function porraResultBouts(sections: BoutSection[]): PorraResultBout[] {
  return sections
    .flatMap((s) => s.bouts)
    .map((b) => ({
      fightId: b.fightId,
      redId: b.red.id,
      blueId: b.blue.id,
      red: surname(b.red.name),
      blue: surname(b.blue.name),
      outcome: boutOutcome({ winnerId: b.winnerId, method: b.method, redId: b.red.id, blueId: b.blue.id }),
    }));
}
