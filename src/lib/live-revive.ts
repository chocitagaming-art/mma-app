// [d-20] «Revive la última» (maqueta-envivo, Sunday to Wednesday pane, phase 2):
// the last night replayed fight by fight, in the order they were fought. This
// module is the PURE half, shared by the server (which builds the card,
// lib/live-revive-card.ts) and the client player (components/live/
// live-revive.tsx): the replay's types, its clock, its per-round fractions and
// its state machine. No React, no database, no import with a side effect: it
// ships in the player's bundle.
//
// Time model (the mock-up's, «Como en la opción A»): the official record only
// has round TOTALS, not the second each strike landed, so inside a round its
// bars grow at a steady pace up to the round's total. Each fight lasts about
// REVIVE_SECONDS_PER_FIGHT of screen time whatever its real length (a 25-minute
// decision and a 44-second KO both take ~10 s), then the result stays on
// screen REVIVE_HOLD_MS before the next fight starts. A fight with no record
// per round (no film) runs shorter: there is nothing to watch but its clock.
// With prefers-reduced-motion nothing grows: each fight jumps to its end.

export type ReviveCorner = "red" | "blue";
/** The model's verdict on a decided fight: «a la par» (p = 0.5) counts and is never a hit (lib/model-tally.ts). */
export type ReviveVerdict = "hit" | "miss" | "even";

export type ReviveFighter = {
  /** The surname, as the room writes names («Adesanya»). */
  name: string;
  /** The full name, for the face's alt text and the silhouette. */
  fullName: string;
  headshotUrl: string | null;
  /**
   * «Nigeria»: the country, "" when unknown. No record: the card's is today's,
   * which already counts the fight being replayed (lib/live-revive-card.ts).
   */
  meta: string;
};

/** One round of the official record: significant strikes and takedowns per corner. */
export type ReviveRound = { red: number; blue: number; redTd: number; blueTd: number };

export type ReviveFight = {
  fightId: number;
  /** «Preliminares», «Cartelera estelar», «Estelar». */
  segment: string;
  /**
   * [d-20] Its segment's start in Spain's time («01:00»), for the card list's
   * group headings; null without it. Optional: a fight built by hand has none.
   */
  hour?: string | null;
  /** «Peso medio», null when the card does not say. */
  weightClass: string | null;
  /** The raw weight class («Women's Strawweight»): the silhouette's gender when there is no headshot. */
  division: string | null;
  red: ReviveFighter;
  blue: ReviveFighter;
  /** Scheduled rounds (3 or 5), at least the rounds fought; unknown → only the rounds the record knows. */
  scheduledRounds: number;
  /** "draw" and "nc" have no winner. */
  outcome: ReviveCorner | "draw" | "nc";
  /** The method in Spanish («KO/TKO (golpes)», «Decisión unánime»), null when the record has none. */
  method: string | null;
  /** The official end: its round (null without one) and the seconds into it (null without the official time). */
  endRound: number | null;
  endSeconds: number | null;
  /** The official record per round, R1 first; EMPTY = no film (the fight shows its result only). */
  rounds: ReviveRound[];
  /**
   * The model's frozen pick: `pct` null behind the Pro switch (lib/pro.ts);
   * `verdict` null when the fight is not counted (a draw or a no contest).
   * Null with no frozen forecast for the fight: then no «Acierto/Fallo».
   */
  model: { corner: ReviveCorner | null; pct: number | null; verdict: ReviveVerdict | null } | null;
};

export const ROUND_SECONDS = 300;
/** Screen seconds per fight with a film (the mock-up's «unos 10 segundos»). */
export const REVIVE_SECONDS_PER_FIGHT = 10;
/** Screen seconds of a fight with no record per round: only its clock runs. */
export const REVIVE_SECONDS_NO_FILM = 4;
/** How long the result of a fight stays before the next one starts. */
export const REVIVE_HOLD_MS = 2600;
/** With reduced motion each fight is shown at its end, a little longer. */
export const REVIVE_HOLD_REDUCED_MS = 4000;

/** Rounds actually fought: the official end's, else the record's, else the scheduled ones. */
export function roundsFought(f: ReviveFight): number {
  if (f.endRound != null && f.endRound >= 1) return f.endRound;
  if (f.rounds.length > 0) return f.rounds.length;
  return Math.max(1, f.scheduledRounds);
}

/** Seconds fought in round `ri` (0-based): the last one lasts what the record says, the rest 5:00. */
export function roundLength(f: ReviveFight, ri: number): number {
  const last = roundsFought(f) - 1;
  if (ri === last && f.endSeconds != null && f.endSeconds > 0) return Math.min(ROUND_SECONDS, f.endSeconds);
  return ROUND_SECONDS;
}

/** The fight's real length in seconds: (rounds − 1) · 5:00 + the last round's time. */
export function fightSeconds(f: ReviveFight): number {
  const n = roundsFought(f);
  return (n - 1) * ROUND_SECONDS + roundLength(f, n - 1);
}

/** Share of round `ri` already shown at fight time `t` (0..1); 0 for a round never fought. */
export function roundFrac(f: ReviveFight, ri: number, t: number): number {
  if (ri < 0 || ri >= roundsFought(f)) return 0;
  return Math.max(0, Math.min(1, (t - ri * ROUND_SECONDS) / roundLength(f, ri)));
}

/** Significant strikes shown at `t`, per corner (rounded); null with no record per round. */
export function totalsAt(f: ReviveFight, t: number): { red: number; blue: number } | null {
  if (f.rounds.length === 0) return null;
  let red = 0;
  let blue = 0;
  f.rounds.forEach((r, ri) => {
    const frac = roundFrac(f, ri, t);
    red += r.red * frac;
    blue += r.blue * frac;
  });
  return { red: Math.round(red), blue: Math.round(blue) };
}

/** «4:58» from seconds. */
export function mmss(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The replay's clock: while it runs, the round and the time LEFT in it (as the
 * live page and the TV say it, «R2 quedan 3:12»); at the end, the official
 * round and time (the format of a result, «R2 final 0:44»).
 *
 * Only what the record says: at the end, the round is the official end's
 * (null without one: never a round guessed from the record or the schedule)
 * and the time only with the official time too. While it runs, a fight that
 * knows neither its end nor its rounds has no clock at all (round and time
 * null): it would walk through rounds nobody knows were fought.
 */
export function clockAt(f: ReviveFight, t: number): { round: number | null; time: string | null; final: boolean } {
  const dur = fightSeconds(f);
  if (t >= dur) {
    const round = f.endRound != null && f.endRound >= 1 ? f.endRound : null;
    const time = round != null && f.endSeconds != null ? mmss(roundLength(f, round - 1)) : null;
    return { round, time, final: true };
  }
  if ((f.endRound == null || f.endRound < 1) && f.rounds.length === 0) return { round: null, time: null, final: false };
  const round = Math.min(roundsFought(f), Math.floor(Math.max(0, t) / ROUND_SECONDS) + 1);
  return { round, time: mmss(ROUND_SECONDS - (Math.max(0, t) - (round - 1) * ROUND_SECONDS)), final: false };
}

// ── The replay's state ───────────────────────────────────────────────────────

export type ReviveState = {
  /** The fight on screen (index into the card, earliest first). */
  idx: number;
  /** Fight time of the fight on screen, in seconds. */
  t: number;
  /** Fights already finished (played to the end or skipped). */
  done: readonly boolean[];
  playing: boolean;
  /** Milliseconds the finished fight's result still stays on screen. */
  hold: number;
};

export function initialState(fights: readonly ReviveFight[]): ReviveState {
  return { idx: 0, t: 0, done: fights.map(() => false), playing: false, hold: 0 };
}

/**
 * The card's identity: its fight ids in order. The player is keyed by it
 * (live-idle's <RevivePlayer key>), so a refresh that brings another card, a
 * shorter one or the same fights in another order starts the replay over
 * instead of keeping an index and finished marks that belong to other fights.
 */
export function reviveCardKey(fights: readonly ReviveFight[]): string {
  return fights.map((f) => f.fightId).join(",");
}

/** The state belongs to a card of this shape (its index in range, one finished mark per fight). */
export function reviveFits(s: ReviveState, fights: readonly ReviveFight[]): boolean {
  return Number.isInteger(s.idx) && s.idx >= 0 && s.idx < fights.length && s.done.length === fights.length;
}

const withDone = (done: readonly boolean[], i: number) => done.map((d, j) => d || j === i);

/** The last fight is on screen and over. */
export function atEnd(s: ReviveState, fights: readonly ReviveFight[]): boolean {
  if (fights.length === 0) return true;
  return s.idx === fights.length - 1 && s.t >= fightSeconds(fights[s.idx]);
}

/** Every fight is finished: «Así acabó la última» may uncover. */
export function allDone(s: ReviveState): boolean {
  return s.done.length > 0 && s.done.every(Boolean);
}

/** Play from where it is; from the very end it starts over. */
export function play(s: ReviveState, fights: readonly ReviveFight[]): ReviveState {
  if (fights.length === 0) return s;
  if (atEnd(s, fights)) return { ...initialState(fights), playing: true };
  return { ...s, playing: true };
}

export function pause(s: ReviveState): ReviveState {
  return s.playing ? { ...s, playing: false } : s;
}

/**
 * One frame: `dtMs` of screen time. A fight with a film grows its fight time
 * so that it lasts REVIVE_SECONDS_PER_FIGHT; one without, REVIVE_SECONDS_NO_FILM.
 * With `reduced` it jumps to the end at once. At the end the fight is marked
 * done and its result holds; then the next one starts, and after the last the
 * replay stops.
 */
export function tick(s: ReviveState, fights: readonly ReviveFight[], dtMs: number, reduced = false): ReviveState {
  if (!s.playing || fights.length === 0) return s;
  const f = fights[s.idx];
  const dur = fightSeconds(f);
  const dt = Math.max(0, Math.min(dtMs, 100)); // a background tab must not jump a whole fight
  if (s.t < dur) {
    const screen = f.rounds.length > 0 ? REVIVE_SECONDS_PER_FIGHT : REVIVE_SECONDS_NO_FILM;
    const t = reduced ? dur : Math.min(dur, s.t + (dt / 1000) * (dur / screen));
    if (t < dur) return { ...s, t };
    return { ...s, t, done: withDone(s.done, s.idx), hold: reduced ? REVIVE_HOLD_REDUCED_MS : REVIVE_HOLD_MS };
  }
  const hold = s.hold - dt;
  if (hold > 0) return { ...s, hold };
  if (s.idx < fights.length - 1) return { ...s, idx: s.idx + 1, t: 0, hold: 0 };
  return { ...s, hold: 0, playing: false };
}

/** «Siguiente combate»: the fight on screen is marked finished (its result goes to the list) and the next one starts. */
export function next(s: ReviveState, fights: readonly ReviveFight[]): ReviveState {
  if (fights.length === 0 || atEnd(s, fights)) return s;
  const done = withDone(s.done, s.idx);
  if (s.idx < fights.length - 1) return { ...s, idx: s.idx + 1, t: 0, hold: 0, done };
  return { ...s, t: fightSeconds(fights[s.idx]), hold: 0, done, playing: false };
}

/** «Saltar al final»: every fight finished, the last one on screen at its end. */
export function skipToEnd(s: ReviveState, fights: readonly ReviveFight[]): ReviveState {
  if (fights.length === 0) return s;
  const idx = fights.length - 1;
  return { idx, t: fightSeconds(fights[idx]), done: fights.map(() => true), playing: false, hold: 0 };
}

export type ReviveTally = {
  /** Hits among the finished fights with a verdict. */
  ok: number;
  /** Finished fights with a verdict («a la par» included, never a hit). */
  n: number;
  /** Fights with a verdict, in card order: the verdict once finished, null before. */
  pips: (ReviveVerdict | null)[];
  /** Every fight with a verdict is finished. */
  final: boolean;
};

/** The model so far: only the fights already finished count. */
export function tallyAt(fights: readonly ReviveFight[], done: readonly boolean[]): ReviveTally {
  let ok = 0;
  let n = 0;
  const pips: (ReviveVerdict | null)[] = [];
  fights.forEach((f, i) => {
    const verdict = f.model?.verdict ?? null;
    if (verdict == null) return;
    if (done[i]) {
      n++;
      if (verdict === "hit") ok++;
      pips.push(verdict);
    } else {
      pips.push(null);
    }
  });
  return { ok, n, pips, final: pips.every((p) => p != null) };
}
