import { displayLastName } from "@/lib/fight-headline";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import { filmMmss, filmRoundControl, filmRoundSampled, filmRoundStrikes, filmRoundTakedowns } from "@/lib/film-marks";
import { bucketWinMethod } from "@/lib/fighter-highlights";
import type { LivePageState } from "@/lib/live-view-types";

// [t6-4] Mejora 3 (the owner's option 3 + 3b-2, maqueta-t6-4-directo-4-mejoras.html,
// 8-dic-2026): the R1-R5 pills of the state line are painted with the colour of
// whoever landed MORE SIGNIFICANT STRIKES in each round already CLOSED. A tie
// goes to more takedowns, then to more control; all even is «igualado» (no
// colour). The words say what is measured, «Más golpes», and never «ganó el
// asalto»: it is not the judges' card (the 1105's main event: Adesanya landed
// more in 4 of 5 rounds and the three judges gave it to Kopylov).
//
// Pure. The figures per round are ESPN's live ones, cut as the film cuts them
// (lib/film-marks.ts), so the pills and the bars under the film never disagree.

export type Side = "red" | "blue";
export type RoundCorner = { ssl: number; td: number; ctrl: number };
export type RoundCall = {
  round: number;
  red: RoundCorner;
  blue: RoundCorner;
  /** Who did more; null «igualado». */
  winner: Side | null;
  /** What decided it: the strikes, the takedowns (tie-break), the control (tie-break); null when even. */
  by: "ssl" | "td" | "ctrl" | null;
};

export function roundWinner(round: number, red: RoundCorner, blue: RoundCorner): RoundCall {
  for (const by of ["ssl", "td", "ctrl"] as const) {
    if (red[by] !== blue[by]) return { round, red, blue, winner: red[by] > blue[by] ? "red" : "blue", by };
  }
  return { round, red, blue, winner: null, by: null };
}

/**
 * The last CLOSED round, never one half way (ESPN drops a round's strikes in a
 * burst when it ends): in «combate», the ones before ESPN's period, and that
 * one too from the first pass of the break (`rest`); in «sellando», up to
 * ESPN's period; once decided, up to the final round. 0 with no pills.
 */
export function closedThrough({
  state,
  period,
  rest,
  endRound,
}: {
  state: LivePageState;
  period: number | null;
  rest: boolean;
  endRound: number | null;
}): number {
  const p = period != null && Number.isFinite(period) ? Math.max(0, Math.round(period)) : 0;
  switch (state) {
    case "combate":
      return rest ? p : Math.max(0, p - 1);
    case "sellando":
      return p;
    case "resultado":
    case "terminado":
      return endRound != null && Number.isFinite(endRound) ? Math.max(0, endRound) : 0;
    default:
      return 0;
  }
}

/** The calls of the closed rounds 1..through, from ESPN's samples ([] with no samples, a corner with no id or never sampled). */
export function closedRoundCalls(
  samples: readonly FightTimelineSample[],
  redId: number | null,
  blueId: number | null,
  through: number,
): RoundCall[] {
  if (redId == null || blueId == null || through <= 0) return [];
  const strikes = filmRoundStrikes(samples, redId, blueId);
  let n = Math.min(through, strikes.length);
  if (n <= 0) return [];
  // Review 8-dic: only the rounds with samples of BOTH corners, up to the first
  // without (a corner never sampled would read 0 everywhere; after a gap, the
  // next round would carry two rounds' strikes).
  const seenRed = filmRoundSampled(samples, redId, n);
  const seenBlue = filmRoundSampled(samples, blueId, n);
  const gap = seenRed.findIndex((seen, i) => !seen || !seenBlue[i]);
  if (gap >= 0) n = gap;
  if (n <= 0) return [];
  const td = { red: filmRoundTakedowns(samples, redId, n), blue: filmRoundTakedowns(samples, blueId, n) };
  const ctrl = { red: filmRoundControl(samples, redId, n), blue: filmRoundControl(samples, blueId, n) };
  return strikes.slice(0, n).map((s, i) =>
    roundWinner(
      s.round,
      { ssl: s.red.ssl, td: td.red[i], ctrl: ctrl.red[i] },
      { ssl: s.blue.ssl, td: td.blue[i], ctrl: ctrl.blue[i] },
    ),
  );
}

const lastOf = (name: string) => displayLastName(name) || name;
const derribos = (n: number) => `${n} derribo${n === 1 ? "" : "s"}`;

/** «R4: 26 a 26, desempata 1 derribo», for a tie-broken or even round; null otherwise. */
function tieNote(call: RoundCall): string | null {
  if (call.by === "ssl") return null;
  const head = `R${call.round}: ${call.red.ssl} a ${call.blue.ssl}`;
  if (call.by == null) return `${head}, igualado en todo`;
  const w = call.winner === "red" ? call.red : call.blue;
  const l = call.winner === "red" ? call.blue : call.red;
  if (call.by === "td") {
    return l.td === 0 ? `${head}, desempata ${derribos(w.td)}` : `${head}, desempatan los derribos (${w.td} a ${l.td})`;
  }
  return `${head}, desempata el control (${filmMmss(w.ctrl)} a ${filmMmss(l.ctrl)})`;
}

export type RoundsLegend = {
  red: { name: string; n: number };
  blue: { name: string; n: number };
  /** Rounds «igualado». */
  even: number;
  /** The line under: each tie-break, then the warning («no es la tarjeta de los jueces»). */
  note: string;
};

/** The line under the pills: «Más golpes: Adesanya 3 · Kopylov 1» and its note. null with no closed round. */
export function roundsLegend(calls: readonly RoundCall[], redName: string, blueName: string): RoundsLegend | null {
  if (calls.length === 0) return null;
  const notes = calls.map(tieNote).filter((n): n is string => n != null);
  const warning = "no es la tarjeta de los jueces";
  return {
    red: { name: lastOf(redName), n: calls.filter((c) => c.winner === "red").length },
    blue: { name: lastOf(blueName), n: calls.filter((c) => c.winner === "blue").length },
    even: calls.filter((c) => c.winner == null).length,
    note: notes.length > 0 ? `${notes.join(" · ")} · ${warning}` : `${warning[0].toUpperCase()}${warning.slice(1)}`,
  };
}

/** What a pill says on hover and to a screen reader. */
export function roundCallTitle(call: RoundCall, redName: string, blueName: string): string {
  const red = lastOf(redName);
  const blue = lastOf(blueName);
  if (call.by === "ssl") return `R${call.round}, más golpes: ${red} ${call.red.ssl}, ${blue} ${call.blue.ssl}`;
  const head = `R${call.round}: ${call.red.ssl} a ${call.blue.ssl}`;
  if (call.by == null) return `${head}; igualado en golpes, derribos y control`;
  const who = call.winner === "red" ? red : blue;
  const w = call.winner === "red" ? call.red : call.blue;
  const l = call.winner === "red" ? call.blue : call.red;
  if (call.by === "td") {
    return l.td === 0
      ? `${head}; desempata ${derribos(w.td)} de ${who}`
      : `${head}; desempatan los derribos de ${who} (${w.td} a ${l.td})`;
  }
  return `${head}; desempata el control de ${who} (${filmMmss(w.ctrl)} a ${filmMmss(l.ctrl)})`;
}

// ── [t6-4] Mejora 4: the sentence that best tells the fight ─────────────────
// The owner's option 3 (maqueta-t6-4-directo-4-mejoras.html §4): when the
// winner falls, the band's headline adds one sentence with the strikes. Five
// rules, the FIRST that fits wins:
//   1. it ended in the 1st round → nothing;
//   2. the winner landed more in EVERY round → «tras dominar los N asaltos: X a Y en golpes»;
//   3. a DECISION with fewer strikes in total → what he did do (takedowns, else
//      control) «, aunque <the other> conectó más golpes: X a Y». Never after a
//      KO, a submission or a DQ: there the finish is what he did, and rule 4
//      tells it (the 1105's M. Santos, 12 a 43 in total, «tras perder el 1.º»);
//   4. KO or submission after losing an EARLIER round in strikes → «tras perder
//      el N.º en golpes: X a Y» (the round he lost by most);
//   5. else his best round → «tras dominar el N.º asalto: X a Y en golpes»; if he won none, nothing.
// Rules 4 and 5 never take the round of a finish (KO, submission, DQ…): it was
// cut short, so its few strikes are neither «the round he lost» nor his best
// (review 8-dic). With no method yet, nothing.
// The figures are the rounds' ESPN live counts (the bars under the film): a
// sentence only when every round of the fight is there, never with half figures.

export type ResultStory = {
  /** Goes right after the method's words: starts with a space or a comma. */
  text: string;
  /** The figure, in bold. */
  strong: string;
  /** After the figure («en golpes»), or null. */
  tail: string | null;
};

const ROUNDS_WORD: Record<number, string> = { 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco" };
/** «1.er», «2.º», «3.er» before «asalto». */
const beforeNoun = (n: number) => `${n}.${n === 1 || n === 3 ? "er" : "º"}`;

export function resultStory({
  winner,
  method,
  endRound,
  calls,
  redName,
  blueName,
}: {
  winner: Side;
  method: string | null;
  endRound: number | null;
  /** Every round of the fight (closedRoundCalls up to endRound). */
  calls: readonly RoundCall[];
  redName: string;
  blueName: string;
}): ResultStory | null {
  // 1. Ended in the 1st round (or no known end): nothing to tell.
  if (endRound == null || endRound <= 1 || calls.length !== endRound) return null;
  // Review 8-dic: with no method we do not know whether the last round was cut short.
  if (!method) return null;
  const loser: Side = winner === "red" ? "blue" : "red";
  const sum = (side: Side, key: keyof RoundCorner) => calls.reduce((n, c) => n + c[side][key], 0);
  const w = { ssl: sum(winner, "ssl"), td: sum(winner, "td"), ctrl: sum(winner, "ctrl") };
  const l = { ssl: sum(loser, "ssl"), td: sum(loser, "td"), ctrl: sum(loser, "ctrl") };
  const bucket = bucketWinMethod(method);
  const decision = bucket === "decision";
  const finish = bucket === "ko" || bucket === "submission";
  const lead = (c: RoundCall) => c[winner].ssl - c[loser].ssl;
  // Review 8-dic: unless on the cards, the last round was cut short (KO,
  // submission, DQ…): it is never «the round he lost» nor «his best round».
  const before = decision ? calls : calls.filter((c) => c.round < endRound);

  // 2. More strikes in every round (the last one too, even cut short).
  if (calls.every((c) => lead(c) > 0)) {
    return { text: ` tras dominar los ${ROUNDS_WORD[calls.length] ?? calls.length} asaltos:`, strong: `${w.ssl} a ${l.ssl}`, tail: "en golpes" };
  }
  // 3. Fewer strikes in total, on the cards: what he did do. Only a decision
  // (review 8-dic: a DQ «con 4 derribos, aunque…» told a false story).
  if (decision && w.ssl < l.ssl) {
    const other = displayLastName(loser === "red" ? redName : blueName) || (loser === "red" ? redName : blueName);
    const did = w.td > l.td ? ` con ${derribos(w.td)}` : w.ctrl > l.ctrl ? ` con ${filmMmss(w.ctrl)} de control` : "";
    return { text: `${did}, aunque ${other} conectó más golpes:`, strong: `${l.ssl} a ${w.ssl}`, tail: null };
  }
  // 4. A finish after losing an EARLIER round in strikes: the one he lost by most.
  const lost = before.filter((c) => lead(c) < 0);
  if (finish && lost.length > 0) {
    const worst = lost.reduce((a, b) => (lead(b) < lead(a) ? b : a));
    return { text: ` tras perder el ${worst.round}.º en golpes:`, strong: `${worst[winner].ssl} a ${worst[loser].ssl}`, tail: null };
  }
  // 5. His best round, if he won one (before the finish).
  const won = before.filter((c) => lead(c) > 0);
  if (won.length === 0) return null;
  const best = won.reduce((a, b) => (lead(b) > lead(a) ? b : a));
  return { text: ` tras dominar el ${beforeNoun(best.round)} asalto:`, strong: `${best[winner].ssl} a ${best[loser].ssl}`, tail: "en golpes" };
}
