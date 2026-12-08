import { beforeEach, describe, expect, it, vi } from "vitest";

// [d-20] «Revive la última»: the record per round of the WHOLE last card in one trip, cached
// as the room's other reads (5 min, «events» tag), apart from getEventDetail's 60 s. `sql()`
// mocked; `unstable_cache` records its options and passes through.

const cacheCalls = vi.hoisted(() => [] as { keys: string[]; options: { revalidate?: number; tags?: string[] } }[]);

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown, keys: string[], options: { revalidate?: number; tags?: string[] }) => {
    cacheCalls.push({ keys, options });
    return fn;
  },
}));

import { sql } from "@/lib/db";
import { CARD_ROUND_STATS_SQL, getCardRoundStats } from "@/lib/queries/card-round-stats";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
});

describe("getCardRoundStats", () => {
  it("its own cache: 5 minutes, revalidated with the events (never getEventDetail's)", () => {
    const entry = cacheCalls.find((c) => c.keys.includes("card-round-stats"));
    expect(entry?.options.revalidate).toBe(300);
    expect(entry?.options.tags).toContain("events");
  });

  it("ONE read for the whole card, by event, from the official record per round", async () => {
    sqlMock.mockResolvedValue([] as never);
    await getCardRoundStats(1105);
    expect(sqlMock).toHaveBeenCalledTimes(1);
    expect(sqlMock.mock.calls[0][1]).toEqual([1105]);
    expect(CARD_ROUND_STATS_SQL).toMatch(/from fight_stats_rounds r\s+join fights f on f\.id = r\.fight_id\s+where f\.event_id = \$1/);
    expect(CARD_ROUND_STATS_SQL).not.toMatch(/insert|update|delete/i);
  });

  it("maps the rows; a NULL count is 0 (a landed count the record did not write)", async () => {
    sqlMock.mockResolvedValue([
      { fight_id: 7, fighter_id: 71, round: 1, sig_strikes_landed: 12, takedowns_landed: null },
      { fight_id: 7, fighter_id: 72, round: 1, sig_strikes_landed: null, takedowns_landed: 2 },
    ] as never);
    await expect(getCardRoundStats(1105)).resolves.toEqual([
      { fightId: 7, fighterId: 71, round: 1, sigStrikesLanded: 12, takedownsLanded: 0 },
      { fightId: 7, fighterId: 72, round: 1, sigStrikesLanded: 0, takedownsLanded: 2 },
    ]);
  });

  it("a failing read THROWS (loadLiveExtras turns it into «no player»; the cache keeps no failure)", async () => {
    sqlMock.mockRejectedValue(new Error("timeout"));
    await expect(getCardRoundStats(1105)).rejects.toThrow("timeout");
  });
});
