import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import velada1100 from "@/lib/__fixtures__/velada-1100.json";
import { mapFightTimelineSample } from "@/lib/fight-timeline";
import { computeBoutStates, liveSignals } from "@/lib/live-event";
import {
  isFreshLiveRow,
  LIVE_ROW_FRESH_MS,
  replayVelada,
  RESULT_REVEAL_MS,
  veladaFightMarks,
  type VeladaGuardada,
  type VeladaSampleRow,
} from "@/lib/replay-velada";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// The 1100 (UFC Fight Night: Prochazka vs. Stirling, 21-nov-2026), frozen by
// scripts/export-velada.mjs. Counts checked against the base on 1-dic-2026
// (read-only SELECT): 12 fights, all with samples, 2 `post` rows each, no
// STATUS_END_OF_FIGHT; 363 samples, 361 after the tail cut (the second `post`
// of 18719 and 18718 arrive at 00:13Z, past «last `in` + 2.5 h»).
const V = velada1100 as unknown as VeladaGuardada;

const FIXTURE_PATH = fileURLToPath(new URL("./__fixtures__/velada-1100.json", import.meta.url));

function at(pgText: string, deltaMs = 0): Date {
  const iso = pgText.trim().replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
  return new Date(Date.parse(iso) + deltaMs);
}

function rowsOf(fightId: number): VeladaSampleRow[] {
  return V.samples.filter((row) => row.fight_id === fightId);
}

function firstPost(fightId: number): VeladaSampleRow {
  const row = rowsOf(fightId).find((sample) => sample.state === "post");
  if (!row) {
    throw new Error(`no post row for ${fightId}`);
  }
  return row;
}

function boutOf(snapshotBouts: EventBout[], fightId: number): EventBout {
  const bout = snapshotBouts.find((one) => one.fightId === fightId);
  if (!bout) {
    throw new Error(`no bout ${fightId}`);
  }
  return bout;
}

function statesAt(t: Date) {
  const snap = replayVelada(V, t);
  if (!snap.event) {
    throw new Error("no event");
  }
  const signals = liveSignals(snap.liveStats.values(), snap.sampleSeries, t);
  const states = computeBoutStates(
    snap.event.bouts,
    snap.phase,
    snap.event,
    t,
    signals.closedIds,
    signals.inProgressIds,
    signals.endedAt,
  );
  return { snap, signals, states };
}

// Every key of the types the page reads. `satisfies Record<keyof T, true>`
// makes tsc fail if EventBout / EventBoutFighter / EventDetail gain or lose a
// key and this list is not updated, so the shape test below follows the type.
const EVENT_BOUT_KEYS = {
  fightId: true, weightClass: true, method: true, endRound: true, endTime: true,
  scheduledRounds: true, winnerId: true, boutOrder: true, cardSegment: true,
  status: true, isTitleFight: true, isTournamentFinal: true, isFotn: true, oddsRed: true, oddsBlue: true,
  red: true, blue: true,
} satisfies Record<keyof EventBout, true>;
const FIGHTER_KEYS = {
  id: true, name: true, nickname: true, headshotUrl: true, nationality: true,
  wins: true, losses: true, draws: true, rank: true, heightCm: true,
  reachCm: true, stance: true, birthDate: true, isPotn: true,
} satisfies Record<keyof EventBoutFighter, true>;
const EVENT_DETAIL_KEYS = {
  id: true, name: true, eventDate: true, location: true, status: true,
  startTime: true, imageUrl: true, faceoffVideoId: true, faceoffVideoTitle: true,
  weighinVideoId: true, weighinVideoTitle: true, pressVideoId: true,
  pressVideoTitle: true, countdownVideoId: true, countdownVideoTitle: true, liveVideoId: true, liveVideoTitle: true, broadcast: true,
  ticketUrl: true, tagline: true, headliner: true, source: true, sourceId: true,
  earlyPrelimsTime: true, prelimsTime: true, bouts: true, cancelledBouts: true,
} satisfies Record<keyof EventDetail, true>;

describe("velada-1100.json (the frozen event)", () => {
  it("forma: event, bouts and fighters carry exactly the keys of EventDetail / EventBout / EventBoutFighter", () => {
    expect(Object.keys(V.event).sort()).toEqual(Object.keys(EVENT_DETAIL_KEYS).sort());
    expect(V.event.bouts).toHaveLength(12);
    for (const bout of V.event.bouts) {
      // isTournamentFinal ([b-pre2001], 7-dic) is optional and postdates the
      // frozen card: a 2026 event has no pre-2001 tournament final.
      expect(Object.keys(bout).filter((key) => key !== "isTournamentFinal").sort()).toEqual(
        Object.keys(EVENT_BOUT_KEYS).filter((key) => key !== "isTournamentFinal").sort(),
      );
      for (const side of [bout.red, bout.blue]) {
        const required = Object.keys(FIGHTER_KEYS).filter((key) => key !== "isPotn");
        // isPotn only travels when true (getEventDetail decorates it).
        expect(Object.keys(side).filter((key) => key !== "isPotn").sort()).toEqual(required.sort());
      }
    }
  });

  it("muestras: the 12 fights have samples, 2 `post` each except the cut main card, all inside the cut", () => {
    const fights = new Set(V.samples.map((row) => row.fight_id));
    expect(fights).toEqual(new Set(V.event.bouts.map((bout) => bout.fightId)));
    expect(V.samples).toHaveLength(361);
    const cut = at(V.cutAt as string).getTime();
    for (const row of V.samples) {
      expect(at(row.sampled_at).getTime()).toBeLessThanOrEqual(cut);
    }
    for (const bout of V.event.bouts) {
      const posts = rowsOf(bout.fightId).filter((row) => row.state === "post").length;
      expect(posts).toBe(bout.fightId === 18718 || bout.fightId === 18719 ? 1 : 2);
    }
  });

  it("el vídeo: liveVideoId is the fixed one every canned state shares (amendment 1)", () => {
    expect(V.event.liveVideoId).toBe("4jCfhpKS4Wg");
    expect(V.event.liveVideoTitle).toBeTruthy();
  });

  it("tamaño: the file weighs < 600 KB (amendment 7)", () => {
    expect(statSync(FIXTURE_PATH).size).toBeLessThan(600 * 1024);
    // And it is plain JSON, not something only the bundler understands.
    expect(() => JSON.parse(readFileSync(FIXTURE_PATH, "utf8"))).not.toThrow();
  });
});

describe("replayVelada (1100)", () => {
  it("antes de la 1.ª muestra: live phase, 0 samples, no live row and nobody with a winner", () => {
    const first = V.samples.map((row) => at(row.sampled_at).getTime()).sort((a, b) => a - b)[0];
    const snap = replayVelada(V, new Date(first - 60_000));
    expect(snap.phase).toBe("live");
    expect(snap.candidate?.id).toBe(1100);
    expect(snap.sampleSeries.size).toBe(0);
    expect(snap.liveStats.size).toBe(0);
    expect(snap.event?.bouts.every((bout) => bout.winnerId == null && bout.method == null)).toBe(true);
    // During the event the row is not 'completed' yet (the live candidate
    // query filters 'completed' out).
    expect(snap.event?.status).toBe("upcoming");
    expect(snap.candidate?.mainEventFinished).toBe(false);
  });

  it("primer post + 30 s: no winner yet, so 18726 is «sellando»", () => {
    const { snap, states } = statesAt(at(firstPost(18726).sampled_at, 30_000));
    const bout = boutOf(snap.event!.bouts, 18726);
    expect(bout.winnerId).toBeNull();
    expect(bout.method).toBeNull();
    expect(bout.endRound).toBeNull();
    expect(bout.endTime).toBeNull();
    expect(snap.liveStats.get(18726)?.state).toBe("post");
    expect(states.get(18726)).toBe("sealing");
  });

  it("primer post + 91 s: winner and method revealed, 18726 «terminado»", () => {
    const original = boutOf(V.event.bouts, 18726);
    const { snap, states } = statesAt(at(firstPost(18726).sampled_at, RESULT_REVEAL_MS + 1_000));
    const bout = boutOf(snap.event!.bouts, 18726);
    expect(bout.winnerId).toBe(original.winnerId);
    expect(bout.method).toBe("SUB - Rear Naked Choke");
    expect(bout.endRound).toBe(original.endRound);
    expect(states.get(18726)).toBe("finished");
  });

  it("revelado a +90 s exactos, ni un milisegundo antes", () => {
    const post = firstPost(21570).sampled_at;
    expect(boutOf(replayVelada(V, at(post, RESULT_REVEAL_MS - 1)).event!.bouts, 21570).winnerId).toBeNull();
    expect(boutOf(replayVelada(V, at(post, RESULT_REVEAL_MS)).event!.bouts, 21570).winnerId).not.toBeNull();
  });

  it("segunda post (+2,3 h): the figures change but the state does not", () => {
    const posts = rowsOf(21570).filter((row) => row.state === "post");
    expect(posts).toHaveLength(2);
    const before = statesAt(at(posts[1].sampled_at, -1_000));
    const after = statesAt(at(posts[1].sampled_at, 1_000));
    const rowBefore = before.snap.liveStats.get(21570)!;
    const rowAfter = after.snap.liveStats.get(21570)!;
    expect(rowAfter.byFighter).not.toEqual(rowBefore.byFighter);
    expect(rowAfter.state).toBe(rowBefore.state);
    expect(rowAfter.statusName).toBe(rowBefore.statusName);
    expect(rowAfter.period).toBe(rowBefore.period);
    expect(after.states.get(21570)).toBe(before.states.get(21570));
    expect(after.states.get(21570)).toBe("finished");
    expect(after.snap.sampleSeries.get(21570)).toHaveLength(rowsOf(21570).length);
    expect(before.snap.sampleSeries.get(21570)).toHaveLength(rowsOf(21570).length - 1);
  });

  it("mapeo: at the cut the series are the raw rows mapped by mapFightTimelineSample, row by row, none lost", () => {
    const snap = replayVelada(V, at(V.cutAt as string));
    let total = 0;
    for (const bout of V.event.bouts) {
      const expected = rowsOf(bout.fightId).map((row) => mapFightTimelineSample(row));
      expect(expected.every((sample) => sample != null)).toBe(true);
      expect(snap.sampleSeries.get(bout.fightId)).toEqual(expected);
      total += snap.sampleSeries.get(bout.fightId)?.length ?? 0;
      // Independent oracle: every sample speaks of the two fighters of its bout.
      for (const sample of snap.sampleSeries.get(bout.fightId) ?? []) {
        expect(Object.keys(sample.byFighter).sort()).toEqual(
          [String(bout.red.id), String(bout.blue.id)].sort(),
        );
      }
    }
    expect(total).toBe(361);
  });

  it("la fila viva es la última muestra ≤ t (updatedAt = su sampledAt)", () => {
    const rows = rowsOf(18723);
    const t = at(rows[10].sampled_at, 5_000);
    const live = replayVelada(V, t).liveStats.get(18723);
    expect(live).toMatchObject({
      fightId: 18723,
      state: rows[10].state,
      statusName: rows[10].status_name,
      statusDetail: rows[10].status_detail,
      period: rows[10].period,
      updatedAt: rows[10].sampled_at,
    });
    expect(replayVelada(V, t).sampleSeries.get(18723)).toHaveLength(11);
  });

  it("el estelar cerrado + 91 s: mainEventFinished and every bout with its result", () => {
    const t = at(firstPost(18718).sampled_at, RESULT_REVEAL_MS + 1_000);
    const snap = replayVelada(V, t);
    expect(snap.candidate?.mainEventFinished).toBe(true);
    for (const bout of snap.event!.bouts) {
      expect(bout).toEqual({ ...boutOf(V.event.bouts, bout.fightId) });
    }
    expect(snap.event?.liveVideoId).toBe("4jCfhpKS4Wg");
  });

  // The UFC announces the bonuses when the event is over, and production
  // never shows them during a live event: in the replay they wait for the
  // main event's reveal, not for their own bout's.
  it("los bonos: a +91 s del primer post de 21570 ningún combate lleva bono; tras el revelado del estelar, sí", () => {
    const withBonus = (bouts: EventBout[]) =>
      bouts.filter((bout) => bout.isFotn === true || bout.red.isPotn === true || bout.blue.isPotn === true);
    // The 1100 has four «Actuación de la noche», three of them in the prelims.
    expect(withBonus(V.event.bouts).map((bout) => bout.fightId).sort()).toEqual([18718, 18726, 21483, 21570]);

    const early = replayVelada(V, at(firstPost(21570).sampled_at, RESULT_REVEAL_MS + 1_000));
    expect(boutOf(early.event!.bouts, 21570).winnerId).not.toBeNull();
    expect(withBonus(early.event!.bouts)).toEqual([]);
    for (const bout of early.event!.bouts) {
      expect("isPotn" in bout.red || "isPotn" in bout.blue).toBe(false);
    }

    // One millisecond before the main event's reveal: still none.
    const mainReveal = at(firstPost(18718).sampled_at, RESULT_REVEAL_MS);
    expect(withBonus(replayVelada(V, new Date(mainReveal.getTime() - 1)).event!.bouts)).toEqual([]);
    const late = replayVelada(V, mainReveal);
    expect(withBonus(late.event!.bouts).map((bout) => bout.fightId).sort()).toEqual([18718, 18726, 21483, 21570]);
  });

  // The fixture's records (and ranks) are the export's (1-dic), so they
  // already count this event. Until a bout's result shows up, its two
  // fighters carry the record they had walking in.
  it("récords: a +30 s del primer post de 18718, Stirling sale 11-0 y Prochazka 32-6-1; a +91 s, 12-0 y 32-7-1", () => {
    const sealing = boutOf(replayVelada(V, at(firstPost(18718).sampled_at, 30_000)).event!.bouts, 18718);
    expect(sealing.blue).toMatchObject({ id: 6667, wins: 11, losses: 0, draws: 0 });
    expect(sealing.red).toMatchObject({ id: 6611, wins: 32, losses: 6, draws: 1 });

    const revealed = boutOf(
      replayVelada(V, at(firstPost(18718).sampled_at, RESULT_REVEAL_MS + 1_000)).event!.bouts,
      18718,
    );
    expect(revealed.blue).toMatchObject({ wins: 12, losses: 0, draws: 0 });
    expect(revealed.red).toMatchObject({ wins: 32, losses: 7, draws: 1 });
  });

  it("récords: before the first sample every bout is pre-fight (winner −1 win, loser −1 loss), red or blue corner", () => {
    const first = Math.min(...V.samples.map((row) => at(row.sampled_at).getTime()));
    const snap = replayVelada(V, new Date(first - 60_000));
    for (const original of V.event.bouts) {
      const bout = boutOf(snap.event!.bouts, original.fightId);
      for (const corner of ["red", "blue"] as const) {
        const won = original[corner].id === original.winnerId;
        expect(bout[corner].wins).toBe(original[corner].wins - (won ? 1 : 0));
        expect(bout[corner].losses).toBe(original[corner].losses - (won ? 0 : 1));
        expect(bout[corner].draws).toBe(original[corner].draws);
      }
    }
    // Albazi (red, 18726) won: 17-3 walking in; Costa 17-5.
    expect(boutOf(snap.event!.bouts, 18726).red).toMatchObject({ wins: 17, losses: 3 });
    expect(boutOf(snap.event!.bouts, 18726).blue).toMatchObject({ wins: 17, losses: 5 });
  });

  it("récords: a draw takes one draw off each corner; a no contest touches nothing", () => {
    const base = V.event.bouts[0];
    const template: EventBout = { ...base, red: { ...base.red, draws: 1 }, blue: { ...base.blue, draws: 3 } };
    const draw: EventBout = { ...template, winnerId: null, method: "Draw - Majority" };
    const noContest: EventBout = { ...template, winnerId: null, method: "Overturned" };
    for (const [bout, drawsOff] of [[draw, 1], [noContest, 0]] as const) {
      const v: VeladaGuardada = { ...V, event: { ...V.event, bouts: [bout] }, samples: rowsOf(template.fightId) };
      const hidden = replayVelada(v, at(firstPost(template.fightId).sampled_at, 30_000)).event!.bouts[0];
      expect(hidden.red).toMatchObject({ wins: template.red.wins, losses: template.red.losses, draws: template.red.draws - drawsOff });
      expect(hidden.blue).toMatchObject({ wins: template.blue.wins, losses: template.blue.losses, draws: template.blue.draws - drawsOff });
    }
  });

  it("el fixture avisa de que el ranking es el del día de la exportación (no se puede rehacer)", () => {
    expect(V.dataNote).toMatch(/ranking/i);
    expect(V.dataNote).toMatch(/récord/i);
  });

  it("nunca hay 2 filas vivas en curso, a pasos de 20 s de la 1.ª muestra al corte", () => {
    const start = Math.min(...V.samples.map((row) => at(row.sampled_at).getTime()));
    const end = at(V.cutAt as string).getTime();
    let steps = 0;
    for (let ms = start; ms <= end; ms += 20_000) {
      const t = new Date(ms);
      const snap = replayVelada(V, t);
      const signals = liveSignals(snap.liveStats.values(), snap.sampleSeries, t);
      expect(signals.inProgressIds.size).toBeLessThanOrEqual(1);
      steps += 1;
    }
    expect(steps).toBeGreaterThan(1000);
  });

  it("fuera de ventana: 11 h after the main card start there is no candidate (as getLiveEventCandidate)", () => {
    const snap = replayVelada(V, at(V.event.startTime as string, 11 * 3_600_000));
    expect(snap.candidate).toBeNull();
    expect(snap.event).toBeNull();
    expect(snap.phase).toBe("none");
  });

  it("is pure: replaying does not touch the frozen data", () => {
    const before = JSON.stringify(V);
    replayVelada(V, at(firstPost(18726).sampled_at, 30_000));
    expect(JSON.stringify(V)).toBe(before);
  });
});

describe("veladaFightMarks", () => {
  it("first sample, first post and the reveal instant of each fight", () => {
    const marks = veladaFightMarks(V);
    expect(marks.size).toBe(12);
    const mark = marks.get(18726)!;
    expect(mark.firstPostAt).toEqual(at(firstPost(18726).sampled_at));
    expect(mark.revealAt).toEqual(at(firstPost(18726).sampled_at, RESULT_REVEAL_MS));
    expect(mark.firstSampleAt).toEqual(at(rowsOf(18726)[0].sampled_at));
  });
});

// ── Guarda de frescura (amendment 8) ────────────────────────────────────────
// Production only reads live_fight_stats rows with
//   state = 'post' OR updated_at > now() - interval '30 minutes'
// (lib/queries/live.ts and its strict copy in lib/live-snapshot.ts).

describe("isFreshLiveRow", () => {
  const now = new Date("2026-11-21T18:00:00Z");
  it("post is always fresh; in only under 30 min; no timestamp is not fresh", () => {
    expect(LIVE_ROW_FRESH_MS).toBe(30 * 60_000);
    expect(isFreshLiveRow("post", new Date(now.getTime() - 5 * 3_600_000), now)).toBe(true);
    expect(isFreshLiveRow("in", new Date(now.getTime() - 29 * 60_000), now)).toBe(true);
    expect(isFreshLiveRow("in", new Date(now.getTime() - 30 * 60_000), now)).toBe(false);
    expect(isFreshLiveRow("in", new Date(now.getTime() - 31 * 60_000), now)).toBe(false);
    expect(isFreshLiveRow("in", null, now)).toBe(false);
  });

  it("replay: an `in` from 31 min ago → no live row (29 min → still there)", () => {
    const firstIn = rowsOf(21482)[0];
    expect(firstIn.state).toBe("in");
    const stale: VeladaGuardada = {
      ...V,
      samples: V.samples.filter((row) => row.fight_id !== 21482 || row === firstIn),
    };
    expect(replayVelada(stale, at(firstIn.sampled_at, 29 * 60_000)).liveStats.has(21482)).toBe(true);
    const snap = replayVelada(stale, at(firstIn.sampled_at, 31 * 60_000));
    expect(snap.liveStats.has(21482)).toBe(false);
    // The film keeps its samples: the guard is only for the live row.
    expect(snap.sampleSeries.get(21482)).toHaveLength(1);
  });
});

// ── Caso suelto: STATUS_END_OF_FIGHT (pelea 18695 de la 1095) ───────────────
// The 1100 has no END_OF_FIGHT. These are the two last real samples of 18695
// (KO in R1 at 1:00): END_OF_FIGHT arrives with state 'in', the `post` 39 s
// later. The event around it is the 1100's, re-dated: only the bout matters.

const EOF_STATS_6426 = { ba: 0, bl: 0, ha: 3, hl: 2, kd: 0, la: 7, ll: 6, ssa: 10, ssl: 8, sub: 0, tda: 0, tdl: 0, tsa: 10, tsl: 8, ctrl: 0 };
const EOF_STATS_6887 = { ba: 3, bl: 1, ha: 15, hl: 10, kd: 1, la: 0, ll: 0, ssa: 18, ssl: 11, sub: 0, tda: 0, tdl: 0, tsa: 18, tsl: 11, ctrl: 3 };
const EOF_ROWS: VeladaSampleRow[] = [
  { fight_id: 18695, state: "in", status_name: "STATUS_END_OF_FIGHT", status_detail: "Final", period: 1, display_clock: "3:48", stats: { "6426": EOF_STATS_6426, "6887": EOF_STATS_6887 }, sampled_at: "2026-11-08 02:55:56.909308+00" },
  { fight_id: 18695, state: "post", status_name: "STATUS_FINAL", status_detail: "Final", period: 1, display_clock: "1:00", stats: { "6426": EOF_STATS_6426, "6887": EOF_STATS_6887 }, sampled_at: "2026-11-08 02:56:35.734279+00" },
];

function eofVelada(): VeladaGuardada {
  const template = V.event.bouts[0];
  const bout: EventBout = {
    ...template,
    fightId: 18695,
    boutOrder: 3,
    cardSegment: "main",
    scheduledRounds: 3,
    winnerId: 6887,
    method: "KO/TKO - Punches",
    endRound: 1,
    endTime: "1:00",
    isFotn: false,
    red: { ...template.red, id: 6426, isPotn: undefined },
    blue: { ...template.blue, id: 6887, isPotn: undefined },
  };
  return {
    ...V,
    eventId: 1095,
    cutAt: null,
    event: {
      ...V.event,
      id: 1095,
      eventDate: "2026-11-07",
      startTime: "2026-11-08 02:00:00+00",
      prelimsTime: null,
      earlyPrelimsTime: null,
      bouts: [bout],
    },
    weighIns: [],
    samples: EOF_ROWS,
  };
}

describe("replayVelada · END_OF_FIGHT (18695)", () => {
  it("END_OF_FIGHT + 10 s: the live row says so, it is not «in progress» and it seals from that sample", () => {
    const t = at(EOF_ROWS[0].sampled_at, 10_000);
    const snap = replayVelada(eofVelada(), t);
    expect(snap.phase).toBe("live");
    expect(snap.liveStats.get(18695)).toMatchObject({ state: "in", statusName: "STATUS_END_OF_FIGHT" });
    const signals = liveSignals(snap.liveStats.values(), snap.sampleSeries, t);
    expect(signals.inProgressIds.has(18695)).toBe(false);
    expect(signals.endedAt.get(18695)).toEqual(at(EOF_ROWS[0].sampled_at));
    expect(snap.event!.bouts[0].winnerId).toBeNull();
  });

  it("the winner waits for the first `post` + 90 s, not for END_OF_FIGHT", () => {
    const v = eofVelada();
    expect(replayVelada(v, at(EOF_ROWS[0].sampled_at, RESULT_REVEAL_MS + 1_000)).event!.bouts[0].winnerId).toBeNull();
    expect(replayVelada(v, at(EOF_ROWS[1].sampled_at, RESULT_REVEAL_MS)).event!.bouts[0].winnerId).toBe(6887);
  });
});
