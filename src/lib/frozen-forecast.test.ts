import { describe, expect, it } from "vitest";

import {
  forecastHit,
  formatFrozenAt,
  frozenForecastFor,
  frozenModelForClient,
  type ForecastRow,
} from "@/lib/frozen-forecast";

// [prox-1] The forecast frozen before the night (fight_forecasts, migration
// 035) for ONE fight, read by /fights/[id]. Rows modelled on the real 22315
// (Adesanya vs Kopylov, 1105): model 0,4287 for Adesanya, odds 0,6048.

const MODEL_DETAIL = {
  topFeatures: [{ name: "age_diff", value: 4.5, direction: "blue", contribution: -0.3 }],
  methodPrediction: {
    predicted: "decision",
    trainedAt: "2026-07-20",
    probabilities: { ko: 0.39, decision: 0.52, submission: 0.09 },
  },
  lowConfidence: false,
  modelTrainedAt: "2026-06-27",
  context: { anchor: "fight" },
};

const rows: ForecastRow[] = [
  {
    source: "model",
    red_fighter_id: 7090,
    blue_fighter_id: 6271,
    p_red: "0.42870896281683946",
    detail: MODEL_DETAIL,
    frozen_at: "2026-12-04T16:47:50.050866+00:00",
  },
  {
    source: "casas",
    red_fighter_id: 7090,
    blue_fighter_id: 6271,
    p_red: "0.60475",
    detail: { cuotas: { red: 1.63, blue: 2.339 }, fuente: "x", margen: 0.04 },
    frozen_at: "2026-12-04T16:47:51.538689+00:00",
  },
];

describe("frozenForecastFor", () => {
  it("same corners: the model's and the odds' figures as frozen, with the model's detail", () => {
    const f = frozenForecastFor(rows, 7090, 6271)!;
    expect(f.model!.redProbability).toBeCloseTo(0.4287, 4);
    expect(f.model!.blueProbability).toBeCloseTo(0.5713, 4);
    expect(f.model!.lowConfidence).toBe(false);
    expect(f.model!.topFeatures).toEqual(MODEL_DETAIL.topFeatures);
    expect(f.model!.methodPrediction?.predicted).toBe("decision");
    expect(f.model!.frozenAt).toBe("2026-12-04T16:47:50.050866+00:00");
    expect(f.casas!.redImplied).toBeCloseTo(0.60475, 5);
    expect(f.casas!.oddsRed).toBe(1.63);
    expect(f.casas!.oddsBlue).toBe(2.339);
  });

  it("corners swapped since the freeze: 1 - p, and each factor points to the other corner", () => {
    const f = frozenForecastFor(rows, 6271, 7090)!;
    expect(f.model!.redProbability).toBeCloseTo(0.5713, 4);
    expect(f.model!.topFeatures[0]).toEqual({ name: "age_diff", value: -4.5, direction: "red", contribution: 0.3 });
    expect(f.casas!.redImplied).toBeCloseTo(0.39525, 5);
    expect(f.casas!.oddsRed).toBe(2.339);
  });

  it("another pair under the same fight id: nothing (it is not this fight's forecast)", () => {
    expect(frozenForecastFor(rows, 7090, 6914)).toBeNull();
  });

  it("no rows, or a corner still to be named: nothing", () => {
    expect(frozenForecastFor([], 7090, 6271)).toBeNull();
    expect(frozenForecastFor(rows, null, 6271)).toBeNull();
  });

  it("a p out of range or a broken detail: the row is dropped or keeps only what is sound", () => {
    const bad = frozenForecastFor([{ ...rows[0], p_red: "1.4" }, rows[1]], 7090, 6271)!;
    expect(bad.model).toBeNull();
    expect(bad.casas).not.toBeNull();
    const broken = frozenForecastFor([{ ...rows[0], detail: { topFeatures: "x", methodPrediction: 3 } }], 7090, 6271)!;
    expect(broken.model!.topFeatures).toEqual([]);
    expect(broken.model!.methodPrediction).toBeNull();
    expect(broken.model!.lowConfidence).toBe(false);
  });

  it("the frozen time also arrives as a Date (pg's TIMESTAMPTZ)", () => {
    const f = frozenForecastFor([{ ...rows[0], frozen_at: new Date("2026-12-04T16:47:50Z") }], 7090, 6271)!;
    expect(f.model!.frozenAt).toBe("2026-12-04T16:47:50.000Z");
  });
});

describe("forecastHit", () => {
  it("the pick is the corner over 50 %; «a la par» or no winner is no verdict", () => {
    expect(forecastHit(0.43, "blue")).toBe(true);
    expect(forecastHit(0.43, "red")).toBe(false);
    expect(forecastHit(0.5, "red")).toBeNull();
    expect(forecastHit(0.7, null)).toBeNull();
  });
});

describe("formatFrozenAt", () => {
  it("in Spain's time, short: «vie 4 dic, 17:47»", () => {
    expect(formatFrozenAt("2026-12-04T16:47:50.050866+00:00")).toBe("vie 4 dic, 17:47");
  });
  it("an unreadable date is null", () => {
    expect(formatFrozenAt("no")).toBeNull();
  });
});

// Review of 7-dic (Codex): with the Pro switch ON the page hid the exact
// figure in the HTML, but the whole frozen model still travelled to the
// browser as a client component's props (RSC payload). What crosses to the
// client with the switch on: who the favourite is (for «Acertó/Falló»), the
// confidence tier and when it was stored; never the figure or the factors.
describe("frozenModelForClient", () => {
  const model = frozenForecastFor(rows, 7090, 6271)!.model!;

  it("switch off: the model as it is", () => {
    expect(frozenModelForClient(model, false)).toBe(model);
  });

  it("switch on: no exact figure, no factors, no method; the favourite, the tier and the time stay", () => {
    const gated = frozenModelForClient(model, true);
    expect(JSON.stringify(gated)).not.toMatch(/0\.4287|0\.5712|age_diff|decision/);
    expect(gated.topFeatures).toEqual([]);
    expect(gated.methodPrediction).toBeNull();
    expect(gated.modelTrainedAt).toBeNull();
    expect(gated.lowConfidence).toBe(false);
    expect(gated.frozenAt).toBe(model.frozenAt);
    // Blue was the pick (42,9 % red): the hit or miss reads the same.
    expect(forecastHit(gated.redProbability, "blue")).toBe(forecastHit(model.redProbability, "blue"));
    expect(forecastHit(gated.redProbability, "red")).toBe(forecastHit(model.redProbability, "red"));
  });

  it("switch on, «a la par» stays «a la par»", () => {
    const even = frozenModelForClient({ ...model, redProbability: 0.5, blueProbability: 0.5 }, true);
    expect(forecastHit(even.redProbability, "red")).toBeNull();
  });
});
