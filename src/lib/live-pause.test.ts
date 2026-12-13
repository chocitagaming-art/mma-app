import { describe, expect, it } from "vitest";

import { fightLivePhase } from "@/lib/fight-live";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import { pauseLine, pauseReason } from "@/lib/live-clock";
import { liveSignals } from "@/lib/live-event";
import { liveStatusLabel, mapLiveFightStatsRow } from "@/lib/live-stats";

// [n-20] A stopped fight (a low blow, an eye poke) as the ingest writes it:
// UFC 335, fight 401937587, 01:27:21Z: R2, 3:31, `STATUS_END_OF_ROUND` with the
// fight stopped for five minutes. It is neither a break nor a fight over.
const NOW = new Date("2026-12-13T01:27:21Z");
const CORNER = { ssl: 20, tsl: 22 };

function raw(stats: unknown, over: Record<string, unknown> = {}) {
  return mapLiveFightStatsRow({
    fight_id: 7,
    state: "in",
    status_name: "STATUS_END_OF_ROUND",
    status_detail: "End R2",
    period: 2,
    display_clock: "3:31",
    stats,
    updated_at: "2026-12-13 01:27:15+00",
    ...over,
  })!;
}
const PAUSE = { reason: "low_blow", round: 2, clock: "3:31" };

describe("mapLiveFightStatsRow: `pause` and `judges`, next to the corners' figures", () => {
  it("reads the pause, and never as a fighter", () => {
    const row = raw({ "1": CORNER, "2": CORNER, pause: PAUSE });
    expect(row.pause).toEqual(PAUSE);
    expect(Object.keys(row.byFighter)).toEqual(["1", "2"]);
  });

  it("no reason yet (it comes after the pause), or no round or clock → a pause all the same", () => {
    expect(raw({ pause: { reason: null, round: 2, clock: "3:31" } }).pause).toEqual({ ...PAUSE, reason: null });
    expect(raw({ pause: {} }).pause).toEqual({ reason: null, round: 2, clock: "3:31" });
    expect(raw({ pause: {} }, { display_clock: "-" }).pause).toEqual({ reason: null, round: 2, clock: null });
  });

  it("null, missing or rubbish → no pause", () => {
    for (const stats of [null, {}, { pause: null }, { pause: "low_blow" }, { pause: [PAUSE] }, { pause: true }]) {
      expect(raw(stats).pause, JSON.stringify(stats)).toBeUndefined();
    }
  });

  it("ESPN forgot its «Round Unpause»: the clock or the round moved on → no pause", () => {
    expect(raw({ pause: PAUSE }, { display_clock: "2:28" }).pause).toBeUndefined();
    expect(raw({ pause: PAUSE }, { period: 3, display_clock: "5:00" }).pause).toBeUndefined();
  });

  it("a fight ESPN closed is not stopped", () => {
    expect(raw({ pause: PAUSE }, { state: "post", status_name: "STATUS_FINAL" }).pause).toBeUndefined();
  });

  it("judges: both fighters with three whole numbers each, or nothing", () => {
    const good = { "1": [29, 28, 28], "2": [28, 29, 29] };
    expect(raw({ judges: good }).judges).toEqual(good);
    for (const judges of [
      null,
      [],
      { "1": [29, 28, 28] },
      { "1": [29, 28, 28], "2": [28, 29] },
      { "1": [29, 28, 28], "2": [28, 29, "29"] },
      { "1": [29, 28, 28], "2": [28, 29, 28.5] },
      { "1": [29, 28, 28], "2": [0, 0, 0] },
      { "1": [29, 28, 28], x: [28, 29, 29] },
      { "1": [29, 28, 28], "2": [28, 29, 29], "3": [28, 29, 29] },
    ]) {
      expect(raw({ judges }).judges, JSON.stringify(judges)).toBeUndefined();
    }
  });
});

describe("a stopped fight is still on", () => {
  const sample = (at: string, statusName: string): FightTimelineSample => ({
    state: "in", statusName, period: 2, displayClock: "3:31", byFighter: {}, sampledAt: at,
  });
  // ESPN has held «End R2 · 3:31» for five minutes: without the pause, a stoppage.
  const series = [sample("2026-12-13 01:22:21+00", "STATUS_END_OF_ROUND")];

  it("five minutes of «End R2 · 3:31» in the LAST round: in progress, not «esperando al ganador»", () => {
    const rounds = new Map([[7, 2]]);
    const samples = new Map([[7, series]]);
    const stopped = liveSignals([raw({ pause: PAUSE })], samples, NOW, rounds);
    expect([...stopped.inProgressIds]).toEqual([7]);
    expect(stopped.lastRoundWait.size + stopped.endedAt.size + stopped.closedIds.size).toBe(0);
    // the control: the same row with no pause is the wait for the winner
    expect(liveSignals([raw({})], samples, NOW, rounds).lastRoundWait.has(7)).toBe(true);
  });

  it("END_OF_FIGHT rules over a pause left behind", () => {
    const s = liveSignals([raw({ pause: PAUSE }, { status_name: "STATUS_END_OF_FIGHT" })], new Map(), NOW);
    expect(s.inProgressIds.size).toBe(0);
    expect(s.endedAt.has(7)).toBe(true);
  });

  it("the fight's own page: stopped in the last round is «on», not the cards", () => {
    expect(fightLivePhase(raw({ pause: PAUSE }), 2, NOW)).toBe("on");
    expect(fightLivePhase(raw({}), 2, NOW)).toBe("awaiting-decision");
    expect(liveStatusLabel(raw({ pause: PAUSE }))).toBe("Parado · asalto 2 · 3:31");
    expect(liveStatusLabel(raw({}))).toBe("Descanso · fin del asalto 2");
  });
});

describe("the words of a pause", () => {
  it("only the two reasons we know; any other is not said", () => {
    expect(pauseReason("low_blow")).toBe("golpe bajo");
    expect(pauseReason("eye_poke")).toBe("piquete de ojos");
    expect(pauseReason("equipment")).toBeNull();
    expect(pauseReason("constructor")).toBeNull();
    expect(pauseReason(null)).toBeNull();
  });

  it("the row: the reason if there is one, else the round; and the clock it waits at", () => {
    expect(pauseLine(PAUSE)).toBe("Golpe bajo · quedan 3:31");
    expect(pauseLine({ ...PAUSE, reason: null })).toBe("Asalto 2 · quedan 3:31");
    expect(pauseLine({ ...PAUSE, clock: null })).toBe("Golpe bajo");
    expect(pauseLine({ reason: null, round: null, clock: null })).toBeNull();
  });
});
