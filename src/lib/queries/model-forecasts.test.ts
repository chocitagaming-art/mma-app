import { beforeEach, describe, expect, it, vi } from "vitest";

// [la-noche] The model's forecasts frozen before the night (fight_forecasts,
// source = 'model'), for «La noche» on /en-vivo. It never throws: a failure
// (or the table missing) is null, NOT [] — [] means «read fine, nothing frozen»,
// the one case where the band may say the model's pick is not stored yet.
// And a failure is never cached (event-form.cache.test.ts): next/cache is a
// cache that keeps what the function returns and nothing when it throws.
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
import { getModelForecasts } from "@/lib/queries/model-forecasts";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getModelForecasts", () => {
  it("reads the model's rows of the event, with p_red (a pg NUMERIC, so a string) as a number", async () => {
    sqlMock.mockResolvedValueOnce([
      { fight_id: 22315, red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.4287" },
      { fight_id: 21246, red_fighter_id: 6232, blue_fighter_id: 6191, p_red: "0.6040" },
    ] as never);
    expect(await getModelForecasts(1105)).toEqual([
      { fightId: 22315, redId: 7090, blueId: 6271, pRed: 0.4287 },
      { fightId: 21246, redId: 6232, blueId: 6191, pRed: 0.604 },
    ]);
    const [query, values] = sqlMock.mock.calls[0];
    expect(query).toMatch(/FROM fight_forecasts/);
    expect(query).toMatch(/source = 'model'/);
    expect(query).toMatch(/event_id = \$1/);
    expect(values).toEqual([1105]);
  });

  it("drops a row whose p_red is not a number in [0, 1]", async () => {
    sqlMock.mockResolvedValueOnce([
      { fight_id: 1, red_fighter_id: 10, blue_fighter_id: 11, p_red: "abc" },
      { fight_id: 2, red_fighter_id: 20, blue_fighter_id: 21, p_red: "0.55" },
    ] as never);
    expect(await getModelForecasts(7)).toEqual([{ fightId: 2, redId: 20, blueId: 21, pRed: 0.55 }]);
  });

  it("read fine but nothing frozen for the event → [] (not null)", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    expect(await getModelForecasts(1107)).toEqual([]);
  });

  it("the query fails (table missing, timeout) → null (never [], it is not «nothing frozen»), and the failure is not cached", async () => {
    sqlMock.mockRejectedValueOnce(new Error('relation "fight_forecasts" does not exist'));
    sqlMock.mockResolvedValueOnce([{ fight_id: 3, red_fighter_id: 30, blue_fighter_id: 31, p_red: "0.7" }] as never);
    expect(await getModelForecasts(1106)).toBeNull();
    expect(await getModelForecasts(1106)).toEqual([{ fightId: 3, redId: 30, blueId: 31, pRed: 0.7 }]);
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });
});
