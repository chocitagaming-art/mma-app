import { describe, expect, it } from "vitest";

import { fightLivePhase, isFightOnNow } from "@/lib/fight-live";
import type { LiveFightStats } from "@/lib/live-stats";

// [fights] 5-dic-2026, fight 22143 (velada 1105): /fights/<id> said «PREVIA ·
// Aún no se ha disputado» WHILE the fight was being fought; the film under it
// already drew three rounds. The page now asks live_fight_stats, and «on now»
// is the very rule /en-vivo uses (liveSignals' inProgressIds).

function row(extra: Partial<LiveFightStats> = {}): LiveFightStats {
  return {
    fightId: 22143,
    state: "in",
    statusName: "STATUS_IN_PROGRESS",
    statusDetail: "R2 3:12",
    period: 2,
    displayClock: "3:12",
    updatedAt: "2026-12-05T15:10:00Z",
    byFighter: {},
    ...extra,
  };
}

describe("isFightOnNow: the live page's «en curso», for one fight", () => {
  it("ESPN says 'in' and a round is under way → on now", () => {
    expect(isFightOnNow(row())).toBe(true);
  });

  it("between rounds it is still on («Descanso · fin del asalto 1»)", () => {
    expect(isFightOnNow(row({ statusName: "STATUS_END_OF_ROUND", period: 1 }))).toBe(true);
  });

  it("walkouts or pre-fight (round 0) are not «en curso» yet: /en-vivo calls them «A continuación»", () => {
    expect(isFightOnNow(row({ statusName: "STATUS_FIGHTERS_WALKING", period: 0 }))).toBe(false);
    expect(isFightOnNow(row({ statusName: "STATUS_PRE_FIGHT", period: null }))).toBe(false);
  });

  it("the end of the fight is not «en curso»: still 'in' with END_OF_FIGHT, or 'post'", () => {
    expect(isFightOnNow(row({ statusName: "STATUS_END_OF_FIGHT", period: 3 }))).toBe(false);
    expect(isFightOnNow(row({ state: "post", statusName: "STATUS_FINAL", period: 3 }))).toBe(false);
  });

  it("a cancelled status from ESPN is never «en curso»", () => {
    expect(isFightOnNow(row({ statusName: "STATUS_CANCELED" }))).toBe(false);
  });

  it("no live row → not on now", () => {
    expect(isFightOnNow(null)).toBe(false);
    expect(isFightOnNow(undefined)).toBe(false);
  });
});

// Review of [fights] (6-dic-2026), measured in live_fight_stat_samples: ESPN
// sends the introductions and the walkouts with state 'in' and ROUND 1, not 0
// (STATUS_FIGHTERS_INTRODUCTION 'Intros' x10, STATUS_FIGHTERS_WALKING
// 'Walkouts' x1; velada 1105 had one at 15:52:15Z). The fight has not started.
describe("fightLivePhase: where the fight is, for its page", () => {
  it("introductions and walkouts come with round 1: still not «en curso»", () => {
    for (const statusName of ["STATUS_FIGHTERS_INTRODUCTION", "STATUS_FIGHTERS_WALKING", "STATUS_PRE_FIGHT"]) {
      const r = row({ statusName, statusDetail: "Intros", period: 1, displayClock: "5:00" });
      expect(isFightOnNow(r)).toBe(false);
      expect(fightLivePhase(r, 3)).toBeNull();
    }
  });

  it("a round under way, or the rest between two rounds → «on»", () => {
    expect(fightLivePhase(row(), 3)).toBe("on");
    expect(fightLivePhase(row({ statusName: "STATUS_END_OF_ROUND", period: 2 }), 3)).toBe("on");
  });

  // 21254, 5-dic: END_OF_ROUND with round 3 of 3 from 16:05:13Z to 16:17:21Z
  // (192 such samples in 116 fights). There is no rest: the cards are missing.
  it("the end of the LAST scheduled round → «awaiting-decision», not a rest", () => {
    const r = row({ statusName: "STATUS_END_OF_ROUND", period: 3 });
    expect(fightLivePhase(r, 3)).toBe("awaiting-decision");
    expect(fightLivePhase({ ...r, period: 5 }, 5)).toBe("awaiting-decision");
    expect(fightLivePhase(r, 5)).toBe("on");
    // Without the scheduled rounds it cannot tell: a rest, as /en-vivo says.
    expect(fightLivePhase(r, null)).toBe("on");
  });

  // 22143, 5-dic: End R3 at 15:12:57Z and 'post' at 15:13:21Z; the result
  // reached the base ~76 s later. In that gap the page went back to «Previa».
  it("ESPN closed it (END_OF_FIGHT or 'post') and the result is not in yet → «sealing»", () => {
    expect(fightLivePhase(row({ statusName: "STATUS_END_OF_FIGHT", period: 3 }), 3)).toBe("sealing");
    expect(fightLivePhase(row({ state: "post", statusName: "STATUS_FINAL", period: 3 }), 3)).toBe("sealing");
  });

  it("cancelled by ESPN or no row → nothing", () => {
    expect(fightLivePhase(row({ statusName: "STATUS_CANCELED" }), 3)).toBeNull();
    expect(fightLivePhase(row({ state: "post", statusName: "STATUS_CANCELED" }), 3)).toBeNull();
    expect(fightLivePhase(null, 3)).toBeNull();
  });
});
