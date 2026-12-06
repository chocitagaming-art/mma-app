import { describe, expect, it } from "vitest";

import { isFightOnNow } from "@/lib/fight-live";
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
