import { beforeEach, describe, expect, it, vi } from "vitest";

// A FAILURE IS NEVER CACHED (owner's review, 2-dic 03:45): the home's
// «Resultados» drew Navajo Stirling's face instead of his body. The base has
// the photos; getFighterBody had caught a passing failure INSIDE
// unstable_cache and returned null, and Next kept that null for an hour.
//
// next/cache is replaced by a cache that behaves like Next's: it keeps what
// the function RETURNS and keeps nothing when it THROWS. So the second call
// after a failure must go to the base again.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => {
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
import { getEventForm, getFighterBody } from "@/lib/queries/event-form";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getFighterBody: a failure is not cached", () => {
  it("fails once → null; the next call reads the base and brings the photos", async () => {
    sqlMock.mockRejectedValueOnce(new Error("connection reset"));
    sqlMock.mockResolvedValueOnce([
      {
        full_body_url: "https://www.ufc.com/full.png",
        standing_body_url: "https://www.ufc.com/standing.png",
        standing_body_url_l: null,
        standing_body_url_r: null,
      },
    ] as never);

    expect(await getFighterBody(6667)).toBeNull();
    expect(await getFighterBody(6667)).toEqual({
      fullBodyUrl: "https://www.ufc.com/full.png",
      standingBodyUrl: "https://www.ufc.com/standing.png",
      standingBodyUrlL: null,
      standingBodyUrlR: null,
    });
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });

  it("a good answer IS cached: the third call does not touch the base", async () => {
    sqlMock.mockResolvedValueOnce([
      { full_body_url: "a", standing_body_url: null, standing_body_url_l: null, standing_body_url_r: null },
    ] as never);
    await getFighterBody(42);
    await getFighterBody(42);
    expect(sqlMock).toHaveBeenCalledTimes(1);
  });
});

describe("getEventForm: a failure is not cached either", () => {
  it("fails once → null; the next call reads the base again", async () => {
    sqlMock.mockRejectedValueOnce(new Error("connection reset"));
    sqlMock.mockResolvedValueOnce([] as never);

    expect(await getEventForm(1105, [1, 2])).toBeNull();
    expect(await getEventForm(1105, [1, 2])).not.toBeNull();
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });
});
