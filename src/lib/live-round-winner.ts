import { displayLastName } from "@/lib/fight-headline";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import { filmMmss, filmRoundClosed, filmRoundControl, filmRoundStrikes, filmRoundTakedowns } from "@/lib/film-marks";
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
/** Takedowns and control are null when ESPN did not send them (review 8-dic: unknown, never 0). */
export type RoundCorner = { ssl: number; td: number | null; ctrl: number | null };
export type RoundCall = {
  round: number;
  red: RoundCorner;
  blue: RoundCorner;
  /** Who did more; null «igualado» or pending. */
  winner: Side | null;
  /** What decided it: the strikes, the takedowns (tie-break), the control (tie-break); null when even or pending. */
  by: "ssl" | "td" | "ctrl" | null;
  /**
   * Review 8-dic (Codex, finding 2): the strikes are even and the tie-break that
   * comes next is missing for a corner: no colour and NOT «igualado» (it may
   * not be even at all), «sin datos de derribos para desempatar».
   */
  pending?: "td" | "ctrl";
};

export function roundWinner(round: number, red: RoundCorner, blue: RoundCorner): RoundCall {
  if (red.ssl !== blue.ssl) return { round, red, blue, winner: red.ssl > blue.ssl ? "red" : "blue", by: "ssl" };
  for (const by of ["td", "ctrl"] as const) {
    const r = red[by];
    const b = blue[by];
    if (r == null || b == null) return { round, red, blue, winner: null, by: null, pending: by };
    if (r !== b) return { round, red, blue, winner: r > b ? "red" : "blue", by };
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

/**
 * The calls of the closed rounds 1..through, from ESPN's samples ([] with no
 * samples, a corner with no id or never sampled). Review 8-dic (Codex, finding
 * 1): only up to the first round without its STATISTICAL CLOSE
 * (filmRoundClosed): a sample of both corners at the bell, at 0:00, in ESPN's
 * 'post' or End of fight, or in the next round's first seconds. `through`
 * (closedThrough) says which rounds the page's state calls over; the samples
 * must prove it too, or the figures may be half a round.
 */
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
  // Only the rounds closed with samples of BOTH corners, up to the first that is
  // not (a corner never sampled would read 0 everywhere; after a gap, the next
  // round would carry two rounds' strikes; with no close, half a round).
  const open = filmRoundClosed(samples, redId, blueId, n).indexOf(false);
  if (open >= 0) n = open;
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

/** «sin datos de derribos para desempatar»: a pending call's words. */
const pendingWords = (what: "td" | "ctrl") => `sin datos ${what === "td" ? "de derribos" : "de control"} para desempatar`;

/**
 * What decided a tie-broken round, with whose it was: «desempata 1 derribo de
 * Kopylov», «desempatan los derribos de X (2 a 1)», «desempata el control de X
 * (1:20 a 0:45)». Both figures are known (roundWinner decides only so).
 */
function tieBreakWords(call: RoundCall, red: string, blue: string): string {
  const who = call.winner === "red" ? red : blue;
  const w = call.winner === "red" ? call.red : call.blue;
  const l = call.winner === "red" ? call.blue : call.red;
  if (call.by === "td") {
    return l.td === 0 ? `desempata ${derribos(w.td ?? 0)} de ${who}` : `desempatan los derribos de ${who} (${w.td} a ${l.td})`;
  }
  return `desempata el control de ${who} (${filmMmss(w.ctrl ?? 0)} a ${filmMmss(l.ctrl ?? 0)})`;
}

/** «R4: 26 a 26, desempata 1 derribo de Kopylov», for a tie-broken, even or pending round; null otherwise. */
function tieNote(call: RoundCall, red: string, blue: string): string | null {
  if (call.by === "ssl") return null;
  const head = `R${call.round}: ${call.red.ssl} a ${call.blue.ssl}`;
  if (call.pending) return `${head}, ${pendingWords(call.pending)}`;
  if (call.by == null) return `${head}, igualado en todo`;
  return `${head}, ${tieBreakWords(call, red, blue)}`;
}

export type RoundsLegend = {
  /** Rounds where he landed MORE significant strikes (review 8-dic: never a tie-broken one). */
  red: { name: string; n: number };
  blue: { name: string; n: number };
  /** Rounds even in strikes that a takedown or the control broke (the note says whose). */
  tieBroken: number;
  /** Rounds «igualado». */
  even: number;
  /** Rounds even in strikes whose tie-break ESPN did not send. */
  pending: number;
  /** The line under: each tie-break, then the warning («no es la tarjeta de los jueces»). */
  note: string;
};

/** How the note always ends: the state line may cut the tie-breaks' detail before it, never this (RoundsLegendLine). */
export const JUDGES_WARNING = "no es la tarjeta de los jueces";

/**
 * The line under the pills: «Asaltos con más golpes: Adesanya 3 · Kopylov 0 · 1
 * desempatado» and its note. Review 8-dic (Codex, finding 6): it
 * counts only the rounds won in strikes; a tie-broken round was NOT «más
 * golpes», so it is counted apart and the note says whose it was. null with
 * no closed round.
 */
export function roundsLegend(calls: readonly RoundCall[], redName: string, blueName: string): RoundsLegend | null {
  if (calls.length === 0) return null;
  const red = lastOf(redName);
  const blue = lastOf(blueName);
  const notes = calls.map((c) => tieNote(c, red, blue)).filter((n): n is string => n != null);
  const warning = JUDGES_WARNING;
  const bySsl = (side: Side) => calls.filter((c) => c.by === "ssl" && c.winner === side).length;
  return {
    red: { name: red, n: bySsl("red") },
    blue: { name: blue, n: bySsl("blue") },
    tieBroken: calls.filter((c) => c.winner != null && c.by !== "ssl").length,
    even: calls.filter((c) => c.winner == null && !c.pending).length,
    pending: calls.filter((c) => c.pending).length,
    note: notes.length > 0 ? `${notes.join(" · ")} · ${warning}` : `${warning[0].toUpperCase()}${warning.slice(1)}`,
  };
}

/** What a pill says on hover and to a screen reader. */
export function roundCallTitle(call: RoundCall, redName: string, blueName: string): string {
  const red = lastOf(redName);
  const blue = lastOf(blueName);
  if (call.by === "ssl") return `R${call.round}, más golpes: ${red} ${call.red.ssl}, ${blue} ${call.blue.ssl}`;
  const head = `R${call.round}: ${call.red.ssl} a ${call.blue.ssl}`;
  if (call.pending) return `${head}; ${pendingWords(call.pending)}`;
  if (call.by == null) return `${head}; igualado en golpes, derribos y control`;
  return `${head}; ${tieBreakWords(call, red, blue)}`;
}

// ── [t6-4] Mejora 4: the sentence that best tells the fight ─────────────────
// The owner's option 3 (maqueta-t6-4-directo-4-mejoras.html §4): when the
// winner falls, the band's headline adds one sentence with the strikes. Five
// rules, the FIRST that fits wins:
//   1. it ended in the 1st round → nothing;
//   2. the winner landed more in EVERY COMPLETE round, at least two → «tras
//      dominar los N asaltos: X a Y en golpes» (after a finish, «los N primeros
//      asaltos», with those rounds' figures: review 8-dic, the round cut short is
//      never «dominated», not even with a 1-0 in its seconds);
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
// sentence only when every round it tells is there and CLOSED (closedRoundCalls),
// never with half figures. After a finish the last round is never told, so it
// need not be there.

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
  /** The closed rounds of the fight (closedRoundCalls up to endRound). */
  calls: readonly RoundCall[];
  redName: string;
  blueName: string;
}): ResultStory | null {
  // 1. Ended in the 1st round (or no known end): nothing to tell.
  if (endRound == null || endRound <= 1) return null;
  // Review 8-dic: with no method we do not know whether the last round was cut short.
  if (!method) return null;
  const bucket = bucketWinMethod(method);
  const decision = bucket === "decision";
  const finish = bucket === "ko" || bucket === "submission";
  // Review 8-dic: unless on the cards, the last round was cut short (KO,
  // submission, DQ…): it is never «the round he lost», «his best round» nor a
  // round «dominated». Only the COMPLETE rounds are told, and all of them must
  // be there (closed), never half of them.
  const told = decision ? endRound : endRound - 1;
  const before = calls.filter((c) => c.round <= told);
  if (before.length !== told || before.some((c, i) => c.round !== i + 1)) return null;
  const loser: Side = winner === "red" ? "blue" : "red";
  const lead = (c: RoundCall) => c[winner].ssl - c[loser].ssl;
  /** A total over the told rounds; null when any round lacks it (review 8-dic: unknown is not 0). */
  const sum = (side: Side, key: keyof RoundCorner): number | null =>
    before.reduce<number | null>((n, c) => (n == null || c[side][key] == null ? null : n + (c[side][key] as number)), 0);
  const w = { ssl: sum(winner, "ssl") ?? 0, td: sum(winner, "td"), ctrl: sum(winner, "ctrl") };
  const l = { ssl: sum(loser, "ssl") ?? 0, td: sum(loser, "td"), ctrl: sum(loser, "ctrl") };
  const more = (a: number | null, b: number | null) => a != null && b != null && a > b;

  // 2. More strikes in every complete round (two or more).
  if (before.length >= 2 && before.every((c) => lead(c) > 0)) {
    const n = ROUNDS_WORD[before.length] ?? before.length;
    return {
      text: decision ? ` tras dominar los ${n} asaltos:` : ` tras dominar los ${n} primeros asaltos:`,
      strong: `${w.ssl} a ${l.ssl}`,
      tail: "en golpes",
    };
  }
  // 3. Fewer strikes in total, on the cards: what he did do. Only a decision
  // (review 8-dic: a DQ «con 4 derribos, aunque…» told a false story).
  if (decision && w.ssl < l.ssl) {
    const other = displayLastName(loser === "red" ? redName : blueName) || (loser === "red" ? redName : blueName);
    const did = more(w.td, l.td) ? ` con ${derribos(w.td ?? 0)}` : more(w.ctrl, l.ctrl) ? ` con ${filmMmss(w.ctrl ?? 0)} de control` : "";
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
