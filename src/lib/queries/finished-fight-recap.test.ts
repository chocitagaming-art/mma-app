import { beforeEach, describe, expect, it, vi } from "vitest";

// Review of 8-dic-2026, finding 3: «La sala»'s summary of a FINISHED main event
// (Sunday to Wednesday) read the whole sample series and the record per round
// on every visit and every auto-refresh. Now both go through one cache of their
// own. `sql()` mocked; `unstable_cache` records its options and passes through.

const cacheCalls = vi.hoisted(() => [] as { keys: string[]; options: { revalidate?: number; tags?: string[] } }[]);

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown, keys: string[], options: { revalidate?: number; tags?: string[] }) => {
    cacheCalls.push({ keys, options });
    return fn;
  },
}));

import { sql } from "@/lib/db";
import { getFinishedFightRecap } from "@/lib/queries/finished-fight-recap";

const sqlMock = vi.mocked(sql);

// In braces: a returned function would run as a cleanup hook (sql() with no args).
beforeEach(() => {
  sqlMock.mockReset();
});

const SAMPLE_ROW = {
  fight_id: 30001,
  state: "post",
  status_name: "STATUS_FINAL",
  period: 3,
  display_clock: "0:00",
  stats: { "7090": { ssl: 10 } },
  sampled_at: "2026-12-06T04:00:00+00:00",
};

const ACTA_ROW = {
  fighter_id: 7090,
  round: 1,
  sig_strikes_landed: 10,
  sig_strikes_attempted: 20,
  takedowns_landed: 0,
  takedowns_attempted: 1,
};

describe("getFinishedFightRecap", () => {
  it("each read has a cache of its own: 5 minutes, revalidated with the events", () => {
    for (const key of ["finished-fight-recap-samples", "finished-fight-recap-acta"]) {
      const entry = cacheCalls.find((c) => c.keys.includes(key));
      expect(entry?.options.revalidate, key).toBe(300);
      expect(entry?.options.tags, key).toContain("events");
    }
  });

  it("returns the samples as an ARRAY (a Map would not survive the cache's JSON) and the record per round", async () => {
    sqlMock.mockImplementation((async (text: string) => {
      if (text.includes("live_fight_stat_samples")) return [SAMPLE_ROW];
      return [];
    }) as never);
    const recap = await getFinishedFightRecap(30001);
    expect(Array.isArray(recap?.samples)).toBe(true);
    expect(recap?.samples).toHaveLength(1);
    expect(recap?.samples[0]).toMatchObject({ state: "post", period: 3 });
    expect(recap?.acta).toEqual([]);
  });

  it("a failure is null and is NOT kept: the next call reads again", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValue(new Error("pool exhausted"));
    await expect(getFinishedFightRecap(30001)).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
    sqlMock.mockReset();
    sqlMock.mockResolvedValue([] as never);
    await expect(getFinishedFightRecap(30001)).resolves.toEqual({ samples: [], acta: [] });
    error.mockRestore();
  });

  // Codex, review 2 of 8-dic-2026, finding 1: one Promise.all lost BOTH reads
  // when ONE failed. Each one now stands on its own.
  it("a failing sample read keeps the record per round (and it is not kept: the next call reads again)", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockImplementation((async (text: string) => {
      if (text.includes("live_fight_stat_samples")) throw new Error("timeout");
      return [ACTA_ROW];
    }) as never);
    const recap = await getFinishedFightRecap(30001);
    expect(recap?.samples).toEqual([]);
    expect(recap?.acta).toHaveLength(1);
    expect(error).toHaveBeenCalled();
    sqlMock.mockImplementation((async (text: string) => {
      if (text.includes("live_fight_stat_samples")) return [SAMPLE_ROW];
      return [ACTA_ROW];
    }) as never);
    expect((await getFinishedFightRecap(30001))?.samples).toHaveLength(1);
    error.mockRestore();
  });

  it("a failing record read keeps the film's samples", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockImplementation((async (text: string) => {
      if (text.includes("live_fight_stat_samples")) return [SAMPLE_ROW];
      throw new Error("timeout");
    }) as never);
    const recap = await getFinishedFightRecap(30001);
    expect(recap?.samples).toHaveLength(1);
    expect(recap?.acta).toEqual([]);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("only when BOTH fail is it null", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValue(new Error("pool exhausted"));
    await expect(getFinishedFightRecap(30001)).resolves.toBeNull();
    error.mockRestore();
  });
});
