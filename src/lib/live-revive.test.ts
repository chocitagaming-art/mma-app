import { describe, expect, it } from "vitest";

import {
  REVIVE_HOLD_MS,
  REVIVE_HOLD_REDUCED_MS,
  REVIVE_SECONDS_NO_FILM,
  REVIVE_SECONDS_PER_FIGHT,
  allDone,
  atEnd,
  clockAt,
  fightSeconds,
  initialState,
  next,
  pause,
  play,
  roundFrac,
  roundLength,
  roundsFought,
  skipToEnd,
  tallyAt,
  tick,
  totalsAt,
  type ReviveFight,
  type ReviveState,
} from "@/lib/live-revive";

// [d-20] «Revive la última» (maqueta-envivo, Sunday-Wednesday): the pure rules of the replay.
// The record has round TOTALS only, so inside a round the bars grow at a steady pace; each fight
// lasts ~10 s of screen whatever its real length; «Siguiente» marks the skipped fight finished.

function fight(over: Partial<ReviveFight> = {}): ReviveFight {
  return {
    fightId: 1,
    segment: "Preliminares",
    weightClass: "Peso Medio",
    division: "Middleweight",
    red: { name: "Rojo", fullName: "Ana Rojo", headshotUrl: null, meta: "10-1-0" },
    blue: { name: "Azul", fullName: "Eva Azul", headshotUrl: null, meta: "9-2-0" },
    scheduledRounds: 3,
    outcome: "red",
    method: "Decisión unánime",
    endRound: 3,
    endSeconds: 300,
    rounds: [
      { red: 30, blue: 6, redTd: 0, blueTd: 0 },
      { red: 20, blue: 10, redTd: 1, blueTd: 0 },
      { red: 10, blue: 14, redTd: 0, blueTd: 2 },
    ],
    model: { corner: "red", pct: 60, verdict: "hit" },
    ...over,
  };
}

/** A KO at 0:44 of the 2nd round. */
const KO = fight({
  fightId: 2,
  outcome: "blue",
  method: "KO/TKO (patada)",
  endRound: 2,
  endSeconds: 44,
  rounds: [
    { red: 11, blue: 39, redTd: 0, blueTd: 0 },
    { red: 1, blue: 4, redTd: 0, blueTd: 0 },
  ],
  model: { corner: "red", pct: 57, verdict: "miss" },
});

/** No record per round: result only. */
const NO_FILM = fight({ fightId: 3, rounds: [], model: null });

describe("the fight's clock and its rounds", () => {
  it("a decision lasts its scheduled rounds; a KO, up to its official time", () => {
    expect(fightSeconds(fight())).toBe(900);
    expect(fightSeconds(KO)).toBe(344);
    expect(roundsFought(KO)).toBe(2);
    expect(roundLength(KO, 0)).toBe(300);
    expect(roundLength(KO, 1)).toBe(44);
  });

  it("no official end: the record's rounds, else the scheduled ones", () => {
    expect(roundsFought(fight({ endRound: null, endSeconds: null }))).toBe(3);
    expect(roundsFought(fight({ endRound: null, endSeconds: null, rounds: [] }))).toBe(3);
    expect(fightSeconds(fight({ endRound: null, endSeconds: null, rounds: [], scheduledRounds: 5 }))).toBe(1500);
  });

  it("round fractions: steady inside the round, 1 once over, 0 before and for a round never fought", () => {
    const f = fight();
    expect(roundFrac(f, 0, 0)).toBe(0);
    expect(roundFrac(f, 0, 150)).toBe(0.5);
    expect(roundFrac(f, 0, 300)).toBe(1);
    expect(roundFrac(f, 1, 150)).toBe(0);
    expect(roundFrac(KO, 1, 322)).toBe(0.5);
    expect(roundFrac(KO, 2, 999)).toBe(0);
  });

  it("totals at a time: the finished rounds whole and the current one in proportion; null with no record", () => {
    expect(totalsAt(fight(), 0)).toEqual({ red: 0, blue: 0 });
    expect(totalsAt(fight(), 450)).toEqual({ red: 40, blue: 11 });
    expect(totalsAt(fight(), 900)).toEqual({ red: 60, blue: 30 });
    expect(totalsAt(KO, 344)).toEqual({ red: 12, blue: 43 });
    expect(totalsAt(NO_FILM, 100)).toBeNull();
  });

  it("the clock: time LEFT while it runs, the official round and time at the end", () => {
    expect(clockAt(fight(), 0)).toEqual({ round: 1, time: "5:00", final: false });
    expect(clockAt(fight(), 312)).toEqual({ round: 2, time: "4:48", final: false });
    expect(clockAt(KO, 344)).toEqual({ round: 2, time: "0:44", final: true });
    expect(clockAt(fight(), 900)).toEqual({ round: 3, time: "5:00", final: true });
  });

  it("[review] no official end: the clock never makes one up (no «R3 final 5:00» for a KO with no time)", () => {
    // A KO with no official round, time or record: no clock while it runs, a bare «final» at the end.
    const bare = fight({ method: "KO/TKO (golpes)", endRound: null, endSeconds: null, rounds: [] });
    expect(clockAt(bare, 0)).toEqual({ round: null, time: null, final: false });
    expect(clockAt(bare, fightSeconds(bare))).toEqual({ round: null, time: null, final: true });
    // A partial record (two rounds, no official end): the rounds tick, but no final round or time.
    const partial = fight({ endRound: null, endSeconds: null, rounds: KO.rounds });
    expect(clockAt(partial, 10)).toEqual({ round: 1, time: "4:50", final: false });
    expect(clockAt(partial, fightSeconds(partial))).toEqual({ round: null, time: null, final: true });
    // The round known, the time not: «R1 final», never «R1 final 5:00».
    const noTime = fight({ endRound: 1, endSeconds: null, rounds: [] });
    expect(clockAt(noTime, fightSeconds(noTime))).toEqual({ round: 1, time: null, final: true });
  });
});

describe("the replay's state", () => {
  const card = [fight(), KO, NO_FILM];

  it("starts on the first fight, stopped, nothing done", () => {
    const s = initialState(card);
    expect(s).toEqual({ idx: 0, t: 0, done: [false, false, false], playing: false, hold: 0 });
    expect(tick(s, card, 50)).toBe(s);
  });

  it("each fight lasts ~10 s of screen whatever its length (a film), ~4 s with no film", () => {
    let s: ReviveState = play(initialState(card), card);
    for (let i = 0; i < (REVIVE_SECONDS_PER_FIGHT * 1000) / 50 - 1; i++) s = tick(s, card, 50);
    expect(s.t).toBeLessThan(900);
    expect(s.done[0]).toBe(false);
    s = tick(s, card, 50);
    expect(s.t).toBe(900);
    expect(s.done[0]).toBe(true);
    expect(s.hold).toBe(REVIVE_HOLD_MS);
    // the result holds, then the next fight
    for (let i = 0; i < REVIVE_HOLD_MS / 100 - 1; i++) s = tick(s, card, 100);
    expect(s.idx).toBe(0);
    s = tick(s, card, 100);
    expect(s).toMatchObject({ idx: 1, t: 0 });
    // the fight with no film runs shorter
    s = { ...s, idx: 2, t: 0 };
    for (let i = 0; i < (REVIVE_SECONDS_NO_FILM * 1000) / 100; i++) s = tick(s, card, 100);
    expect(s.t).toBe(fightSeconds(NO_FILM));
  });

  it("a long frame (a background tab) never jumps a whole fight", () => {
    const s = tick(play(initialState(card), card), card, 60_000);
    expect(s.t).toBeCloseTo(9, 5);
  });

  it("reduced motion: each fight jumps to its end, and holds longer", () => {
    const s = tick(play(initialState(card), card), card, 16, true);
    expect(s.t).toBe(900);
    expect(s.done[0]).toBe(true);
    expect(s.hold).toBe(REVIVE_HOLD_REDUCED_MS);
  });

  it("after the last fight the replay stops; «Reproducir» then starts over", () => {
    let s: ReviveState = { idx: 2, t: fightSeconds(NO_FILM), done: [true, true, true], playing: true, hold: 10 };
    s = tick(s, card, 50);
    expect(s.playing).toBe(false);
    expect(atEnd(s, card)).toBe(true);
    expect(play(s, card)).toEqual({ ...initialState(card), playing: true });
    expect(pause(play(s, card)).playing).toBe(false);
  });

  it("«Siguiente combate» marks the skipped fight finished and starts the next one", () => {
    const s = next({ ...initialState(card), t: 120, playing: true }, card);
    expect(s).toMatchObject({ idx: 1, t: 0, done: [true, false, false], playing: true });
    const last = next({ ...initialState(card), idx: 2, t: 10, playing: true }, card);
    expect(last).toMatchObject({ idx: 2, t: fightSeconds(NO_FILM), playing: false });
    expect(last.done[2]).toBe(true);
    expect(next(last, card)).toBe(last);
  });

  it("«Saltar al final»: everything finished, the last fight at its end, stopped", () => {
    const s = skipToEnd(play(initialState(card), card), card);
    expect(s).toEqual({ idx: 2, t: fightSeconds(NO_FILM), done: [true, true, true], playing: false, hold: 0 });
    expect(atEnd(s, card)).toBe(true);
    expect(allDone(s)).toBe(true);
    expect(allDone(initialState(card))).toBe(false);
  });
});

describe("the model's tally so far", () => {
  const card = [fight(), KO, NO_FILM, fight({ fightId: 4, model: { corner: null, pct: 50, verdict: "even" } })];

  it("only the finished fights count; a fight with no forecast has no pip", () => {
    expect(tallyAt(card, [false, false, false, false])).toEqual({ ok: 0, n: 0, pips: [null, null, null], final: false });
    expect(tallyAt(card, [true, true, false, false])).toEqual({ ok: 1, n: 2, pips: ["hit", "miss", null], final: false });
  });

  it("«a la par» counts and is never a hit", () => {
    expect(tallyAt(card, [true, true, true, true])).toEqual({ ok: 1, n: 3, pips: ["hit", "miss", "even"], final: true });
  });

  it("a forecast on a draw or a no contest (verdict null) is not counted", () => {
    const draw = fight({ outcome: "draw", model: { corner: "red", pct: 60, verdict: null } });
    expect(tallyAt([draw], [true])).toEqual({ ok: 0, n: 0, pips: [], final: true });
  });
});
