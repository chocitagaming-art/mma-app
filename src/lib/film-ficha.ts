// d-14 (d14-3): the data «La película» of /fights/[id] needs of its own.
//
// The fight page shows a FINISHED fight, so a few things the live film of
// /en-vivo draws as they came must be read differently here. Everything is
// done on top of filmMarks/filmTotals, never inside them: /en-vivo keeps
// drawing exactly what it drew (decision 7 of 3-dic-2026).
//
//   · Takedowns and submission attempts ESPN withdrew at the close are capped
//     at the corner's FINAL figure (fight-timeline.tsx did the same for
//     takedowns). The cap only takes away, it never invents a mark.
//   · The accessible label does not say the grip time: FightGrip, next to it,
//     says it from the official record, and the house word is «agarre», never
//     «control» (fight-grip.tsx:26-28).
//   · The clock and the X axis end at the official end of the fight
//     (endRound/endTime), not at the scheduled rounds: there is no «time not
//     fought» left to hatch in a fight that is over (decision 3).

import { fightDurationSeconds } from "@/lib/fight-grip";
import {
  MAX_PERIOD,
  periodForSeconds,
  type FightTimeline,
  type FightTimelineSample,
} from "@/lib/fight-timeline";
import {
  FILM_NO_CLOCK,
  filmClock,
  filmClockOn,
  filmMmss,
  filmRoundStrikes,
  filmTotals,
  type FilmCorner,
  type FilmCornerTotals,
  type FilmMark,
  type FilmRound,
} from "@/lib/film-marks";
import { methodKind } from "@/lib/event-figures";
import type { FilmFinish } from "@/lib/film-player";
import { formatControlTime, formatMethodCategory, isDecisionMethod } from "@/lib/format";
import { ENDED_WAIT, REST_WORD } from "@/lib/live-clock";

export type FichaFilmTotals = { red: FilmCornerTotals; blue: FilmCornerTotals };

/**
 * filmTotals, with the submission attempts and the knockdowns read like the
 * takedowns: ESPN's LAST figure for the corner, not the running maximum of the
 * live samples. Never above what the marks add up to (the cap only takes away).
 * Knockdowns since 31-dic: in 18724 ESPN gave Topuria one and withdrew it; the
 * film said «Caída: 1» beside a table with 0, and the record says 0. Of the 128
 * corners with one, that is the only one withdrawn: the last figure is right.
 */
export function fichaFilmTotals(
  samples: readonly FightTimelineSample[],
  redId: number | null,
  blueId: number | null,
  timeline: FightTimeline,
): FichaFilmTotals {
  const live = filmTotals(samples, redId, blueId, timeline);
  const lastOf = (id: number | null, key: "sub" | "tdl" | "kd"): number | null => {
    if (id == null) return null;
    for (let i = samples.length - 1; i >= 0; i--) {
      const value = samples[i].byFighter[String(id)]?.[key];
      if (value != null) return value;
    }
    return null;
  };
  // Takedowns too: the timeline's tdTotal only reads samples that bring `ssl`
  // (buildCornerSeries skips the others), so a closing sample with `tdl` and no
  // `ssl` would keep a withdrawn takedown (Codex, 3-dic: tdl 1 → 2 → 1).
  const cap = (value: number, last: number | null) => (last == null ? value : Math.max(0, Math.min(value, last)));
  const corner = (t: FilmCornerTotals, id: number | null): FilmCornerTotals => ({
    ...t,
    td: cap(t.td, lastOf(id, "tdl")),
    sub: cap(t.sub, lastOf(id, "sub")),
    kd: cap(t.kd, lastOf(id, "kd")),
  });
  return { red: corner(live.red, redId), blue: corner(live.blue, blueId) };
}

const MARK_ID = /^(red|blue)-(?:kd|td|sub)-(\d+)$/;

/**
 * The marks of the fight page: takedowns, attempts and knockdowns capped, per
 * corner, at the final figure. The FIRST ones stay (a correction always
 * withdraws the last one credited). A mark ×2 over budget keeps its id and
 * drops to ×1. Glyphs stacked on the same point close the gap a withdrawn one
 * leaves (the knockdown ring, level 0, never moves).
 */
export function fichaFilmMarks(marks: readonly FilmMark[], totals: FichaFilmTotals): FilmMark[] {
  const budget: Record<FilmCorner, { td: number; sub: number; kd: number }> = {
    red: { td: totals.red.td, sub: totals.red.sub, kd: totals.red.kd },
    blue: { td: totals.blue.td, sub: totals.blue.sub, kd: totals.blue.kd },
  };
  const kept: FilmMark[] = [];
  for (const mark of marks) {
    const left = budget[mark.corner][mark.kind];
    const count = Math.min(mark.count, Math.max(0, left));
    if (count <= 0) continue;
    budget[mark.corner][mark.kind] = left - count;
    kept.push(count === mark.count ? mark : { ...mark, count });
  }
  // Re-stack per point (corner + index of the point, read from the stable id).
  const levels = new Map<string, number>();
  return kept.map((mark) => {
    if (mark.kind === "kd") return mark;
    const match = MARK_ID.exec(mark.id);
    const point = match ? `${match[1]}-${match[2]}` : mark.id;
    const level = (levels.get(point) ?? 0) + 1;
    levels.set(point, level);
    return level === mark.level ? mark : { ...mark, level };
  });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function cornerWords(name: string, t: FilmCornerTotals): string {
  return (
    `${name} ${plural(t.ssl, "golpe", "golpes")}, ${plural(t.td, "derribo", "derribos")}, ` +
    `${plural(t.sub, "intento de sumisión", "intentos de sumisión")} y ${plural(t.kd, "caída", "caídas")}`
  );
}

/**
 * The film's aria-label on the fight page. Strikes, takedowns, attempts and
 * knockdowns per corner; no grip time (FightGrip says it from the record).
 * Without a record (`official: false`, a fight still going on) it ends at the
 * last sample, not at «the end of the fight».
 *
 * `measured`: whether each corner has a line (timeline[corner].final != null).
 * A corner ESPN never measured is «sin datos de ESPN», as the scoreboard's «—»,
 * never a row of made-up zeros (Codex, 3-dic). Default: both measured.
 */
export function fichaFilmLabel(
  names: { red: string; blue: string },
  totals: FichaFilmTotals,
  clock: { round: number; clock: string; official?: boolean; left?: boolean; ended?: boolean },
  measured: { red: boolean; blue: boolean } = { red: true, blue: true },
): string {
  const until = clock.official === false ? "hasta la última muestra, en el asalto" : "hasta el final del combate en el asalto";
  const words = (corner: FilmCorner) =>
    measured[corner] ? cornerWords(names[corner], totals[corner]) : `${names[corner]}: sin datos de ESPN`;
  return (
    // with no clock («R2 —») the sentence ends at the round; in the break [b-descanso], «en el descanso»
    `Golpes significativos según las muestras de ESPN, ${until} ${clock.round}` +
    `${
      clock.clock === FILM_NO_CLOCK
        ? ""
        : clock.clock === REST_WORD
          ? ", en el descanso"
          : clock.ended
            ? `, fin del asalto, ${ENDED_WAIT}`
            : `, ${clock.left ? "quedan " : ""}${clock.clock}`
    }. ` +
    `${words("red")}; ${words("blue")}.`
  );
}

/**
 * Seconds of the official end of the fight: (endRound − 1)·300 + endTime.
 * KO in R1 at 0:45 → 45; R3 5:00 → 900; no record → null. Same definition as
 * the grip block (fight-grip.ts) on purpose: one fight, one duration.
 */
export function fichaFilmEndSeconds(endRound: number | null, endTime: string | null): number | null {
  return fightDurationSeconds(endRound, endTime);
}

/**
 * The X domain of the fight page: the official end; without a record, the last
 * second with a sample; and never shorter than that last second.
 */
export function fichaFilmDomain(
  lastSampleSeconds: number,
  endRound: number | null,
  endTime: string | null,
): number {
  const end = fichaFilmEndSeconds(endRound, endTime);
  return Math.max(end ?? lastSampleSeconds, lastSampleSeconds);
}

/**
 * Rounds actually fought (R1..Rn plates). The official round of the record
 * when there is one: «R2 0:00» is two rounds although its 300 s are one, and a
 * stray «R1 6:28» is one although its 388 s spill into a second (Codex, 3-dic).
 * Without a record, the rounds of the domain: 900 → 3, never 4.
 *
 * The record counts only when it is COMPLETE (round and a valid time), as for
 * the clock and the axis: endRound 3 with no endTime is no record, or the R3
 * plate would sit on the right edge of an axis that ends in R2 while the clock
 * says «R2 2:00» (Codex, 3-dic).
 */
export function fichaFilmRounds(
  domainSeconds: number,
  endRound: number | null = null,
  endTime: string | null = null,
): number {
  const complete = fichaFilmEndSeconds(endRound, endTime) != null;
  if (complete && endRound != null && Number.isInteger(endRound) && endRound >= 1 && endRound <= MAX_PERIOD) return endRound;
  return periodForSeconds(domainSeconds);
}

/**
 * The scoreboard clock: the official end of the record (R3 4:34) when there is
 * one; otherwise, the clock of the last sample (filmClock). `official` says
 * which: without a record the fight may still be going on, so nothing may call
 * that clock «the end of the fight».
 *
 * [reloj] 6-dic (directo-3-reloj.html option 1): without a record and with the
 * fight still on (`ongoing`: ESPN's last sample is 'in'), the clock is the time
 * LEFT (`left: true`, the page writes «quedan»), as /en-vivo's scoreboard and
 * film, the TV and ESPN. A record, or ESPN's closing 'post', keeps the time
 * played: the official format of a result. `ongoing` is ESPN's last sample
 * (its period and display_clock): in the break («-») the clock is «R2 —»,
 * as /en-vivo's scoreboard, never «0:00 quedan» (filmClockOn).
 */
export function fichaFilmClock(
  now: number,
  endRound: number | null,
  endTime: string | null,
  ongoing: false | { period: number; displayClock: string | null; statusName?: string | null } = false,
  /** Review 7-dic: the fight's scheduled rounds; after the last one there is no «Descanso» (filmClockOn). */
  scheduledRounds?: number | null,
  /** [e-ko-mitad] ESPN has held its «End» clock (lib/live-event stoppageHeld). */
  held = false,
): { round: number; clock: string; label: string; official: boolean; left: boolean; ended?: true } {
  const end = fichaFilmEndSeconds(endRound, endTime);
  if (end == null || endRound == null) {
    return ongoing
      ? { ...filmClockOn(ongoing, scheduledRounds, held), official: false }
      : { ...filmClock(now), official: false, left: false };
  }
  const clock = filmMmss(end - (endRound - 1) * 300);
  return { round: endRound, clock, label: `R${endRound} ${clock}`, official: true, left: false };
}

/** What a screen reader hears before the scoreboard clock (the clock itself is «R3 4:34»). */
export function fichaFilmClockLead(official: boolean): string {
  return official ? "Final del combate: " : "Última muestra: ";
}

/**
 * Where ESPN redid the count, if it did (a cumulative line that goes down):
 *   · "cierre": one line's LAST stretch goes down (14232: blue 65 → 46 at the
 *     close);
 *   · "cierre-dos": BOTH lines' last stretch goes down (18726: red 35 → 29 and
 *     blue 42 → 13; «una línea baja» would be false, Codex 3-dic);
 *   · "durante": a line goes down earlier but its last stretch does not
 *     (10 → 7 → 9: saying «it drops in the last stretch» would be false, Codex
 *     3-dic);
 *   · null: no line ever goes down.
 * Painted as is (decision 6), with the matching sentence in the note.
 */
export type FichaFilmCorrection = "cierre" | "cierre-dos" | "durante" | null;

export function fichaFilmCorrected(timeline: FightTimeline): FichaFilmCorrection {
  let during = false;
  let closing = 0;
  for (const corner of ["red", "blue"] as const) {
    const points = timeline[corner].points;
    if (points.length >= 2 && points[points.length - 1].value < points[points.length - 2].value) closing++;
    if (points.some((p, i) => i > 0 && p.value < points[i - 1].value)) during = true;
  }
  if (closing === 2) return "cierre-dos";
  if (closing === 1) return "cierre";
  return during ? "durante" : null;
}

/** One row of the official record per round (fight_stats_rounds, UFCStats): what the bars need. */
export type FichaActaRound = { fighterId: number; round: number; sigStrikesLanded: number };

/**
 * [b-acta] 7-dic-2026 · the bars per round of the fight page. The owner's pick
 * (fallos-1105 page, b-acta): with the official record per round the bars are
 * the RECORD's significant strikes, the very figures «Asalto a asalto» says
 * right under the film; without it, ESPN's live count (filmRoundStrikes) as
 * /en-vivo draws it. 21254 drew R1 14/24 · 17/72 (ESPN: sig./total landed)
 * over a record that said 14 de 23 · 14 de 35 (UFCStats: sig. landed/attempted).
 *
 * The record has no total strikes, so its bars carry no light bar (tsl null:
 * FilmRounds then says «Golpes significativos por asalto» and the legend drops
 * the «clara = totales» row).
 *
 * The record counts only when it is WHOLE: both corners in every round from 1
 * to its last, and, with an official end, its last round is that one (a record
 * that stops at R2 of a fight that ended in R3 is a record still being loaded).
 * Anything less → ESPN, never a row of bars half from each source.
 * Measured on 7-dic-2026: the 253 fights with live samples all have a whole
 * record, and its rounds match end_round in all of them.
 */
export function fichaFilmRoundStrikes(
  samples: readonly FightTimelineSample[],
  acta: readonly FichaActaRound[],
  redId: number | null,
  blueId: number | null,
  endRound: number | null,
): { rounds: FilmRound[]; source: "acta" | "espn" } {
  const official = fichaFilmActaRounds(acta, redId, blueId, endRound);
  if (official) return { rounds: official, source: "acta" };
  return { rounds: filmRoundStrikes(samples, redId, blueId), source: "espn" };
}

function fichaFilmActaRounds(
  acta: readonly FichaActaRound[],
  redId: number | null,
  blueId: number | null,
  endRound: number | null,
): FilmRound[] | null {
  if (redId == null || blueId == null || acta.length === 0) return null;
  const cell = new Map<string, number>();
  let last = 0;
  for (const row of acta) {
    if (row.fighterId !== redId && row.fighterId !== blueId) continue;
    if (!Number.isInteger(row.round) || row.round < 1 || row.round > MAX_PERIOD) return null;
    cell.set(`${row.fighterId}-${row.round}`, Math.max(0, row.sigStrikesLanded));
    last = Math.max(last, row.round);
  }
  if (last === 0) return null;
  if (endRound != null && Number.isInteger(endRound) && endRound >= 1 && last !== endRound) return null;
  const rounds: FilmRound[] = [];
  for (let round = 1; round <= last; round++) {
    const red = cell.get(`${redId}-${round}`);
    const blue = cell.get(`${blueId}-${round}`);
    if (red == null || blue == null) return null;
    rounds.push({ round, red: { ssl: red, tsl: null }, blue: { ssl: blue, tsl: null } });
  }
  return rounds;
}

/**
 * [b-acta] Do the record's bars add up to something else than ESPN's big
 * figure? Only when the SUM of a corner is not its big figure (ESPN's last
 * word, which the line ends at): 46 of 506 corners on 7-dic-2026, nights of
 * jul-ago-2026 and 19881 (54 in the record, 34 at ESPN).
 * [e-nota-acta] Ronda 3: rounds are NOT compared one by one. ESPN's live line
 * and the record almost never split a fight the same way (21254: 34 | 41 both
 * ways, but the blue line climbs 17 in R1 over a bar of 14), and that check
 * put the note on 212 of 238 films; the owner wants it only when the sum is off.
 * A corner ESPN never measured (null, «—» on the scoreboard) is no contradiction.
 */
export function fichaFilmActaMismatch(
  rounds: readonly FilmRound[],
  finals: { red: number | null; blue: number | null },
): boolean {
  const sum = (corner: FilmCorner) => rounds.reduce((total, r) => total + r[corner].ssl, 0);
  return (["red", "blue"] as const).some((corner) => finals[corner] != null && sum(corner) !== finals[corner]);
}

/**
 * [crece-6] How the film ends: the plate over the cage («KO, gana Vera») and the
 * short word of the block that closes the pulse. Only with the official end
 * (round and time): a fight still on, or with no record, has no finish.
 */
export function fichaFilmFinish(input: {
  method: string | null;
  winner: FilmCorner | null;
  names: { red: string; blue: string };
  endRound: number | null;
  endTime: string | null;
}): FilmFinish | null {
  const { method, winner, names } = input;
  const end = fichaFilmEndSeconds(input.endRound, input.endTime);
  if (!method?.trim() || end == null || input.endRound == null) return null;
  const at = { round: input.endRound, clock: filmMmss(end - (input.endRound - 1) * 300) };
  if (winner == null) {
    return { kind: "other", winner, caption: isDecisionMethod(method) ? "Empate" : formatMethodCategory(method), short: "FIN", ...at };
  }
  const kind = methodKind(method, 1) ?? "other";
  const how = { ko: "KO", sub: "Sumisión", dec: "Decisión", other: formatMethodCategory(method) }[kind];
  const short = { ko: "KO", sub: "SUM", dec: "DEC", other: "FIN" }[kind];
  return { kind, winner, caption: `${how}, gana ${names[winner]}`, short, ...at };
}

export type FilmLegendRow = { kind: FilmMark["kind"] | "grip"; corner: FilmCorner | null; text: string };

const LEGEND_WORDS = {
  kd: ["Caída", "Caídas"],
  td: ["Derribo", "Derribos"],
  sub: ["Intento de sumisión", "Intentos de sumisión"],
} as const;

/**
 * [crece-6] The legend: only what this film has, with its count and whose
 * («Caídas: 3 de Vera», «Derribos: 2 de Vera, 1 de Jourdain»). `corner` colours
 * the glyph when all of them are of one corner; null = both. `gripSeconds`:
 * the official seconds when the record has them, or ESPN's.
 */
export function fichaFilmLegend(
  marks: readonly FilmMark[],
  names: { red: string; blue: string },
  gripSeconds: { red: number; blue: number },
): FilmLegendRow[] {
  const rows: FilmLegendRow[] = [];
  const corners = ["red", "blue"] as const;
  const cornerOf = (n: { red: number; blue: number }) => (n.red > 0 && n.blue > 0 ? null : n.red > 0 ? "red" : "blue");
  for (const kind of ["kd", "td", "sub"] as const) {
    const n = { red: 0, blue: 0 };
    for (const m of marks) if (m.kind === kind) n[m.corner] += m.count;
    if (n.red + n.blue === 0) continue;
    const who = corners.filter((c) => n[c] > 0).map((c) => `${n[c]} de ${names[c]}`);
    rows.push({ kind, corner: cornerOf(n), text: `${LEGEND_WORDS[kind][n.red + n.blue === 1 ? 0 : 1]}: ${who.join(", ")}` });
  }
  if (gripSeconds.red + gripSeconds.blue > 0) {
    const who = corners.filter((c) => gripSeconds[c] > 0).map((c) => `${names[c]} sujeta ${formatControlTime(gripSeconds[c])}`);
    rows.push({ kind: "grip", corner: cornerOf(gripSeconds), text: `Agarre: ${who.join(", ")} en total` });
  }
  return rows;
}

/**
 * The note under the film: where each figure comes from. `gripBeside`: the
 * official grip block (FightGrip) is on the page next to the film; without it
 * the note does not point at a block that is not there. `actaMismatch`
 * (fichaFilmActaMismatch): the bars come from the record and do not add up to
 * the big figure; one short sentence says why.
 */
export function fichaFilmNote(
  correction: FichaFilmCorrection,
  gripBeside: boolean,
  actaMismatch = false,
): string {
  let note =
    "Las líneas son golpes significativos, de las muestras de ESPN tomadas durante el combate. Cada marca cae en " +
    "la muestra en que llega (una cada ~20-30 s), no en el segundo exacto; la sombra cubre el tramo entre dos " +
    "muestras en que uno sujetaba al otro.";
  if (gripBeside) note += " El reparto oficial del agarre sale del acta.";
  if (correction === "cierre") note += " Al cerrar, ESPN rehízo la cuenta: por eso una línea baja en el último tramo.";
  if (correction === "cierre-dos") note += " Al cerrar, ESPN rehízo la cuenta: por eso las dos líneas bajan en el último tramo.";
  if (correction === "durante") note += " ESPN corrigió la cuenta durante el combate: por eso una línea baja en un tramo.";
  // [b-acta] only when the record's bars do not add up to ESPN's big figure
  if (actaMismatch) {
    note += " Las barras por asalto son del acta oficial; las líneas y la cifra grande, de ESPN, y no siempre cuadran.";
  }
  return note;
}
