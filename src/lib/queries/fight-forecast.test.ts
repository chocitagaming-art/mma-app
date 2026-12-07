import { beforeEach, describe, expect, it, vi } from "vitest";

// [prox-1] The frozen forecast of ONE fight (fight_forecasts, model + casas)
// for /fights/[id]. Never throws: a failure is null, and a failure is never
// cached (next/cache keeps what the function returns, nothing when it throws).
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
import { getFightForecastRows } from "@/lib/queries/fight-forecast";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getFightForecastRows", () => {
  it("reads the model's and the odds' rows of the fight, the freeze time as an ISO string", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        source: "model",
        red_fighter_id: 7090,
        blue_fighter_id: 6271,
        p_red: "0.4287",
        detail: { lowConfidence: false },
        frozen_at: new Date("2026-12-04T16:47:50Z"),
      },
    ] as never);
    const rows = await getFightForecastRows(22315);
    expect(rows).toEqual([
      {
        source: "model",
        red_fighter_id: 7090,
        blue_fighter_id: 6271,
        p_red: "0.4287",
        detail: { lowConfidence: false },
        frozen_at: "2026-12-04T16:47:50.000Z",
      },
    ]);
    const [query, params] = sqlMock.mock.calls[0];
    expect(query).toMatch(/FROM fight_forecasts/);
    expect(query).toMatch(/source IN \('model', 'casas'\)/);
    expect(params).toEqual([22315]);
  });

  it("a failure (the table missing, the base down) is null, and it is asked again next time", async () => {
    sqlMock.mockRejectedValueOnce(new Error('relation "fight_forecasts" does not exist'));
    expect(await getFightForecastRows(21248)).toBeNull();
    sqlMock.mockResolvedValueOnce([] as never);
    expect(await getFightForecastRows(21248)).toEqual([]);
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });
});
