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
import { getEventForecasts, getForecastHistory, getModelForecasts } from "@/lib/queries/model-forecasts";

const sqlMock = vi.mocked(sql);

beforeEach(() => {
  sqlMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getModelForecasts", () => {
  it("reads the model's rows of the event, with p_red (a pg NUMERIC, so a string) as a number", async () => {
    sqlMock.mockResolvedValueOnce([
      { fight_id: 22315, source: "model", red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.4287" },
      { fight_id: 21246, source: "model", red_fighter_id: 6232, blue_fighter_id: 6191, p_red: "0.6040" },
      // [p-2] One read of the table for the event's page and /en-vivo: the
      // other sources come with it and are not the model's.
      { fight_id: 22315, source: "casas", red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.605" },
      { fight_id: 22315, source: "ours", red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.55" },
    ] as never);
    expect(await getModelForecasts(1105)).toEqual([
      // [t6-4] with its frozen factors (none in these rows): the «why» of /en-vivo
      { fightId: 22315, redId: 7090, blueId: 6271, pRed: 0.4287, why: [] },
      { fightId: 21246, redId: 6232, blueId: 6191, pRed: 0.604, why: [] },
    ]);
    const [query, values] = sqlMock.mock.calls[0];
    expect(query).toMatch(/FROM fight_forecasts/);
    expect(query).toMatch(/event_id = \$1/);
    expect(values).toEqual([1105]);
  });

  it("drops a row whose p_red is not a number in [0, 1]", async () => {
    sqlMock.mockResolvedValueOnce([
      { fight_id: 1, source: "model", red_fighter_id: 10, blue_fighter_id: 11, p_red: "abc" },
      { fight_id: 2, source: "model", red_fighter_id: 20, blue_fighter_id: 21, p_red: "0.55" },
    ] as never);
    expect(await getModelForecasts(7)).toEqual([{ fightId: 2, redId: 20, blueId: 21, pRed: 0.55, why: [] }]);
  });

  it("[t6-4] trae TODOS los factores congelados, por peso, con el valor que vio el modelo (null si falta)", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        fight_id: 22315,
        source: "model",
        red_fighter_id: 7090,
        blue_fighter_id: 6271,
        p_red: "0.4287",
        top_features: [
          { name: "wins_last_5_diff", value: -2, direction: "blue", contribution: -0.15 },
          { name: "age_diff", value: 2.78, direction: "blue", contribution: -0.31 },
          { name: "sig_strikes_landed_per_fight_diff", value: 16.26, direction: "red", contribution: 0.22 },
          { name: "sig_strike_defense_diff", direction: "blue", contribution: -0.2 },
          { name: "takedowns_landed_per_fight_diff", value: -0.79, direction: "blue", contribution: -0.1 },
        ],
      },
    ] as never);
    const [f] = (await getModelForecasts(3105)) ?? [];
    expect(f.why.map((x) => [x.name, x.fighterId, x.value])).toEqual([
      ["age_diff", 6271, 2.78],
      ["sig_strikes_landed_per_fight_diff", 7090, 16.26],
      ["sig_strike_defense_diff", 6271, null],
      ["wins_last_5_diff", 6271, -2],
      ["takedowns_landed_per_fight_diff", 6271, -0.79],
    ]);
    // the event page's breakdown is still the three that weigh most, without the value
    const ev = await getEventForecasts(3105);
    expect(ev?.model[0].factors).toEqual([
      { name: "age_diff", fighterId: 6271, weight: 0.31 },
      { name: "sig_strikes_landed_per_fight_diff", fighterId: 7090, weight: 0.22 },
      { name: "sig_strike_defense_diff", fighterId: 6271, weight: 0.2 },
    ]);
  });

  it("read fine but nothing frozen for the event → [] (not null)", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    expect(await getModelForecasts(1107)).toEqual([]);
  });

  it("the query fails (table missing, timeout) → null (never [], it is not «nothing frozen»), and the failure is not cached", async () => {
    sqlMock.mockRejectedValueOnce(new Error('relation "fight_forecasts" does not exist'));
    sqlMock.mockResolvedValueOnce([
      { fight_id: 3, source: "model", red_fighter_id: 30, blue_fighter_id: 31, p_red: "0.7" },
    ] as never);
    expect(await getModelForecasts(1106)).toBeNull();
    expect(await getModelForecasts(1106)).toEqual([{ fightId: 3, redId: 30, blueId: 31, pRed: 0.7, why: [] }]);
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });
});

describe("getEventForecasts", () => {
  it("[p-2] splits the event's rows by source, with the reason, the model's few-data flag and its factors", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        fight_id: 21246,
        source: "model",
        red_fighter_id: 6232,
        blue_fighter_id: 6191,
        p_red: "0.6035916131436405",
        reason: null,
        low_confidence: true,
        top_features: [
          { name: "age_diff", value: -4.19, direction: "red", contribution: 0.2895 },
          { name: "sig_strikes_absorbed_per_fight_diff", value: 34, direction: "blue", contribution: -0.1713 },
          { name: "takedowns_landed_per_fight_diff", value: -2.67, direction: "blue", contribution: -0.1455 },
          { name: "sig_strikes_landed_per_fight_diff", value: 54.5, direction: "red", contribution: 0.1437 },
        ],
      },
      {
        fight_id: 21246,
        source: "casas",
        red_fighter_id: 6232,
        blue_fighter_id: 6191,
        p_red: "0.5959265778224793",
        reason: null,
        low_confidence: null,
        top_features: null,
      },
      {
        fight_id: 21246,
        source: "ours",
        red_fighter_id: 6232,
        blue_fighter_id: 6191,
        p_red: "0.64",
        reason: "  Número 1 del wélter frente al 12.  ",
        low_confidence: null,
        top_features: null,
      },
    ] as never);
    // Another id than the tests above: the fake cache keeps what each id read.
    const got = await getEventForecasts(2105);
    expect(got?.model).toEqual([
      {
        source: "model",
        fightId: 21246,
        redId: 6232,
        blueId: 6191,
        pRed: 0.6035916131436405,
        reason: null,
        lowConfidence: true,
        // The three that weigh most, each pointing at the fighter it favours
        // (direction «red» = the red corner AT THE FREEZE).
        factors: [
          { name: "age_diff", fighterId: 6232, weight: 0.2895 },
          { name: "sig_strikes_absorbed_per_fight_diff", fighterId: 6191, weight: 0.1713 },
          { name: "takedowns_landed_per_fight_diff", fighterId: 6191, weight: 0.1455 },
        ],
        // [d-20 retoques] the row brought no frozen_at: null, never a made-up time
        frozenAt: null,
        // [t6-4] and all of them, with the value the model saw, for /en-vivo's «why»
        why: [
          { name: "age_diff", fighterId: 6232, weight: 0.2895, value: -4.19 },
          { name: "sig_strikes_absorbed_per_fight_diff", fighterId: 6191, weight: 0.1713, value: 34 },
          { name: "takedowns_landed_per_fight_diff", fighterId: 6191, weight: 0.1455, value: -2.67 },
          { name: "sig_strikes_landed_per_fight_diff", fighterId: 6232, weight: 0.1437, value: 54.5 },
        ],
      },
    ]);
    expect(got?.casas).toEqual([
      expect.objectContaining({ source: "casas", pRed: 0.5959265778224793, lowConfidence: false, factors: [] }),
    ]);
    expect(got?.ours).toEqual([expect.objectContaining({ source: "ours", pRed: 0.64, reason: "Número 1 del wélter frente al 12." })]);
    const [query] = sqlMock.mock.calls[0];
    // Only the two keys of detail the block uses: not the whole context of each fight.
    expect(query).toMatch(/detail->'lowConfidence'/);
    expect(query).toMatch(/detail->'topFeatures'/);
    expect(query).not.toMatch(/ff\.detail\b(?!\s*->)/);
  });

  it("[d-20 retoques] frozen_at travels as an ISO instant (pg gives a Date, or a text); unreadable → null", async () => {
    sqlMock.mockResolvedValueOnce([
      { fight_id: 1, source: "model", red_fighter_id: 10, blue_fighter_id: 11, p_red: "0.6", frozen_at: new Date("2026-12-11T17:00:00.000Z") },
      { fight_id: 2, source: "model", red_fighter_id: 20, blue_fighter_id: 21, p_red: "0.6", frozen_at: "2026-12-11 17:05:00+00" },
      { fight_id: 3, source: "casas", red_fighter_id: 30, blue_fighter_id: 31, p_red: "0.6", frozen_at: "no es una fecha" },
    ] as never);
    const got = await getEventForecasts(6);
    expect(got?.model.map((f) => f.frozenAt)).toEqual(["2026-12-11T17:00:00.000Z", "2026-12-11T17:05:00.000Z"]);
    expect(got?.casas[0].frozenAt).toBeNull();
    const [query] = sqlMock.mock.calls[0];
    expect(query).toMatch(/ff\.frozen_at/);
  });

  it("a malformed factor or an unknown source is dropped, not drawn", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        fight_id: 1,
        source: "model",
        red_fighter_id: 10,
        blue_fighter_id: 11,
        p_red: "0.6",
        reason: null,
        low_confidence: false,
        top_features: [{ name: "age_diff", direction: "left", contribution: 0.2 }, { name: 7 }, "x"],
      },
      { fight_id: 1, source: "otra", red_fighter_id: 10, blue_fighter_id: 11, p_red: "0.6", reason: null },
    ] as never);
    const got = await getEventForecasts(5);
    expect(got?.model[0].factors).toEqual([]);
    expect([...(got?.model ?? []), ...(got?.casas ?? []), ...(got?.ours ?? [])]).toHaveLength(1);
  });

  it("read fine, nothing frozen → three empty lists; a failure → null (the page draws no block)", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    expect(await getEventForecasts(1097)).toEqual({ ours: [], model: [], casas: [] });
    sqlMock.mockRejectedValueOnce(new Error("permission denied for table fight_forecasts"));
    expect(await getEventForecasts(1098)).toBeNull();
  });
});

describe("getForecastHistory", () => {
  // [p-5] The history band: every event with forecasts frozen, with its
  // non-cancelled fights and their results. Two reads, answered by their text.
  // ONE test on purpose: the cached function takes no argument, so the fake
  // cache above keeps the first value it returns for the whole file.
  it("a failure is null and not kept; then it reads the frozen rows and the fights of their events, and measures them", async () => {
    sqlMock.mockRejectedValue(new Error("timeout"));
    expect(await getForecastHistory()).toBeNull();

    sqlMock.mockReset();
    sqlMock.mockImplementation(async (query: string) =>
      /FROM fight_forecasts/.test(query) && !/FROM events/.test(query)
        ? ([
            { event_id: 1105, fight_id: 22315, source: "model", red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.4287" },
            { event_id: 1105, fight_id: 22315, source: "casas", red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.605" },
            { event_id: 1105, fight_id: 22315, source: "otra", red_fighter_id: 7090, blue_fighter_id: 6271, p_red: "0.5" },
          ] as never)
        : ([
            {
              event_id: 1105,
              name: "UFC Fight Night: Adesanya vs. Kopylov",
              event_date: new Date("2026-12-04T23:00:00.000Z"),
              fight_id: 22315,
              fighter_red_id: 7090,
              fighter_blue_id: 6271,
              winner_id: 6271,
              method: "U-DEC",
            },
          ] as never),
    );
    const got = await getForecastHistory();
    expect(got?.measured).toBe(1);
    expect(got?.rows[0]).toMatchObject({
      eventId: 1105,
      name: "UFC Fight Night: Adesanya vs. Kopylov",
      date: "2026-12-04T23:00:00.000Z",
      scores: { model: { ok: 1, n: 1 }, casas: { ok: 0, n: 1 } },
    });
    expect(Object.keys(got!.rows[0].scores).sort()).toEqual(["casas", "model"]);
    const queries = sqlMock.mock.calls.map(([q]) => q as string);
    expect(queries).toHaveLength(2);
    // The cancelled fights are not on the card (as /en-vivo's view and «medir»).
    expect(queries.join(" ")).toMatch(/status IS DISTINCT FROM 'cancelled'/);
  });
});
