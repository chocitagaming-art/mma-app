import { beforeEach, describe, expect, it, vi } from "vitest";

// [d-19] «Últimas 5» of the fight template (mock-up A): one query for both
// corners, UFC + ESPN (the ficha's merged career), strictly BEFORE the fight's
// date, cached like getFightDetail (60 s, "fights") and failing soft.
//
// next/cache is replaced by a cache that behaves like Next's: it keeps what
// the function RETURNS and keeps nothing when it THROWS.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
const { cacheOptions } = vi.hoisted(() => ({ cacheOptions: [] as unknown[] }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, _keys: unknown, options: unknown) => {
    cacheOptions.push(options);
    const kept = new Map<string, unknown>();
    return async (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (kept.has(key)) return kept.get(key);
      const value = await fn(...args);
      kept.set(key, value);
      return value;
    };
  },
}));

import { sql } from "@/lib/db";
import { getFightLastFive, getLastFive, LAST_FIVE_SQL } from "@/lib/queries/fight-last-five";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
});

const row = (over: Record<string, unknown>) => ({
  fighter_id: 1,
  fight_id: 100,
  event_date: "2025-06-28",
  opponent: "Dustin Poirier",
  opponent_id: 50,
  method: "KO/TKO",
  result: "win",
  promotion: "UFC",
  ...over,
});

describe("getLastFive · mapping", () => {
  it("splits the rows by corner, newest first as the SQL orders them, with every field", async () => {
    sqlMock.mockResolvedValueOnce([
      row({ fighter_id: 1, fight_id: 101, event_date: "2025-06-28", result: "win" }),
      row({ fighter_id: 1, fight_id: null, event_date: "2019-03-02", result: "loss", promotion: "Contender Series", opponent_id: null, method: "U-DEC" }),
      row({ fighter_id: 2, fight_id: 202, event_date: "2025-01-18", result: "nc", opponent: "Brian Ortega", method: "Overturned" }),
      row({ fighter_id: 2, fight_id: 203, event_date: "2024-09-14", result: "draw", method: "M-DEC" }),
    ] as never);
    const out = await getLastFive({ redId: 1, blueId: 2, before: "2025-12-13", excludeFightId: 999 });
    expect(out?.red).toEqual([
      { result: "win", date: "2025-06-28", opponent: "Dustin Poirier", opponentId: 50, method: "KO/TKO", promotion: "UFC", fightId: 101 },
      { result: "loss", date: "2019-03-02", opponent: "Dustin Poirier", opponentId: null, method: "U-DEC", promotion: "Contender Series", fightId: null },
    ]);
    expect(out?.blue.map((f) => f.result)).toEqual(["nc", "draw"]);
  });

  it("never more than five a corner, and no «scheduled» or undated row", async () => {
    sqlMock.mockResolvedValueOnce([
      ...Array.from({ length: 6 }, (_, i) => row({ fight_id: 300 + i })),
      row({ fighter_id: 2, result: "scheduled" }),
      row({ fighter_id: 2, event_date: null }),
    ] as never);
    const out = await getLastFive({ redId: 1, blueId: 2, before: null, excludeFightId: null });
    expect(out?.red).toHaveLength(5);
    expect(out?.blue).toEqual([]);
  });

  it("no corner at all → no query, two empty lists", async () => {
    const out = await getLastFive({ redId: null, blueId: null, before: "2025-01-01", excludeFightId: 1 });
    expect(out).toEqual({ red: [], blue: [] });
    expect(sqlMock).not.toHaveBeenCalled();
  });
});

describe("getFightLastFive · the strict date cut", () => {
  it("passes the fight's own civil date as the cut and its id to leave out", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    await getFightLastFive({ id: 21245, eventDate: "2026-12-12", red: { id: 1 }, blue: { id: 2 } });
    expect(sqlMock).toHaveBeenCalledWith(LAST_FIVE_SQL, [1, 2, "2026-12-12", 21245]);
  });

  it("a timestamp date is cut to its day", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    await getFightLastFive({ id: 7, eventDate: "2019-10-05T00:00:00.000Z", red: { id: 1 }, blue: { id: null } });
    expect(sqlMock.mock.calls[0][1]).toEqual([1, null, "2019-10-05", 7]);
  });

  it("without a date there is no safe cut: nothing is asked and nothing drawn", async () => {
    expect(await getFightLastFive({ id: 7, eventDate: null, red: { id: 1 }, blue: { id: 2 } })).toBeNull();
    expect(await getFightLastFive({ id: 7, eventDate: "Por definir", red: { id: 1 }, blue: { id: 2 } })).toBeNull();
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("the SQL cuts with a STRICT < on both sources, never <=, and leaves this fight out", () => {
    const cuts = LAST_FIVE_SQL.match(/event_date\s*<=?\s*\$3::date/g) ?? [];
    expect(cuts).toEqual(["event_date < $3::date", "event_date < $3::date"]);
    expect(LAST_FIVE_SQL).toContain("fi.id <> $4::int");
  });

  it("only fights fought: not cancelled, not still to be fought, no ESPN draw without a method", () => {
    expect(LAST_FIVE_SQL).toContain("fi.status IS DISTINCT FROM 'cancelled'");
    expect(LAST_FIVE_SQL).toContain("NOT (fi.winner_id IS NULL AND fi.method IS NULL)");
    expect(LAST_FIVE_SQL).toContain("NOT (h.result = 'draw' AND h.method IS NULL)");
  });

  it("an ESPN row the UFC already has (±1 day) is left out, as in the ficha", () => {
    expect(LAST_FIVE_SQL).toMatch(/NOT EXISTS \([\s\S]*BETWEEN h\.event_date - 1 AND h\.event_date \+ 1/);
  });

  it("five per corner, newest first", () => {
    expect(LAST_FIVE_SQL).toContain("PARTITION BY fighter_id ORDER BY d DESC");
    expect(LAST_FIVE_SQL).toContain("WHERE rn <= 5");
  });
});

describe("getLastFive · cache and failures", () => {
  it("cached 60 s with the «fights» tag, never longer than getFightDetail", () => {
    expect(cacheOptions).toContainEqual({ revalidate: 60, tags: ["fights"] });
  });

  it("a failure is logged and is null (no row), and it is NOT cached: the next call reads again", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValueOnce(new Error("statement timeout"));
    sqlMock.mockResolvedValueOnce([row({})] as never);
    const args = { redId: 1, blueId: 2, before: "2024-01-01", excludeFightId: 5 };
    expect(await getLastFive(args)).toBeNull();
    expect(error).toHaveBeenCalled();
    expect((await getLastFive(args))?.red).toHaveLength(1);
    expect(sqlMock).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
