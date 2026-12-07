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

type Fight = { id: number; fighter_red_id: number | null; fighter_blue_id: number | null };
type Frozen = {
  fight_id: number;
  source: string;
  red_fighter_id: number;
  blue_fighter_id: number;
  p_red: string;
  detail: unknown;
  frozen_at: Date | string;
};

/** Answers the two reads: the event's live fights and the event's frozen rows. */
function base(fights: Fight[], frozen: Frozen[]) {
  sqlMock.mockImplementation((async (query: string) => {
    if (/FROM fight_forecasts/.test(query)) return frozen;
    if (/FROM fights/.test(query)) return fights;
    throw new Error(`unexpected query: ${query}`);
  }) as never);
}

const row = (fight_id: number, source: string, red: number, blue: number, p: string): Frozen => ({
  fight_id,
  source,
  red_fighter_id: red,
  blue_fighter_id: blue,
  p_red: p,
  detail: { lowConfidence: false },
  frozen_at: new Date("2026-12-04T16:47:50Z"),
});

beforeEach(() => {
  sqlMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getFightForecastRows", () => {
  it("reads the model's and the odds' rows of the fight, the freeze time as an ISO string", async () => {
    base([{ id: 22315, fighter_red_id: 7090, fighter_blue_id: 6271 }], [row(22315, "model", 7090, 6271, "0.4287")]);
    const rows = await getFightForecastRows(22315);
    expect(rows).toEqual([
      {
        fight_id: 22315,
        source: "model",
        red_fighter_id: 7090,
        blue_fighter_id: 6271,
        p_red: "0.4287",
        detail: { lowConfidence: false },
        frozen_at: "2026-12-04T16:47:50.000Z",
      },
    ]);
    const frozenQuery = sqlMock.mock.calls.map(([q]) => q).find((q) => /FROM fight_forecasts/.test(q))!;
    expect(frozenQuery).toMatch(/source IN \('model', 'casas'\)/);
    // The whole event is read, not only this fight id (the event realigns by pair).
    expect(frozenQuery).toMatch(/event_id/);
  });

  // Review of 7-dic (Codex): A-B frozen under fight 1, then the bout moved to
  // fight 2 inside the night. The event and the history find it by pair
  // (model-tally.ts alignForecasts); the fight page lost it.
  it("a bout moved to another fight id inside the night keeps its frozen forecast (same rule as the event)", async () => {
    base(
      [
        { id: 2, fighter_red_id: 10, fighter_blue_id: 20 },
        { id: 1, fighter_red_id: 30, fighter_blue_id: 40 },
      ],
      [row(1, "model", 10, 20, "0.6"), row(1, "casas", 10, 20, "0.55"), row(1, "model", 30, 40, "0.3")],
    );
    const rows = await getFightForecastRows(2);
    expect(rows?.map((r) => [r.fight_id, r.source, r.red_fighter_id])).toEqual([
      [1, "model", 10],
      [1, "casas", 10],
    ]);
  });

  it("its own forecast wins over one moved onto it, and another fight's never lands here", async () => {
    base(
      [
        { id: 5, fighter_red_id: 10, fighter_blue_id: 20 },
        { id: 3, fighter_red_id: 50, fighter_blue_id: 60 },
      ],
      [row(9, "model", 10, 20, "0.9"), row(5, "model", 20, 10, "0.4"), row(3, "model", 50, 60, "0.7")],
    );
    const rows = await getFightForecastRows(5);
    expect(rows?.map((r) => [r.fight_id, r.p_red])).toEqual([[5, "0.4"]]);
  });

  it("a failure (the table missing, the base down) is null, and it is asked again next time", async () => {
    sqlMock.mockRejectedValueOnce(new Error('relation "fight_forecasts" does not exist'));
    expect(await getFightForecastRows(21248)).toBeNull();
    base([], []);
    expect(await getFightForecastRows(21248)).toEqual([]);
  });
});
