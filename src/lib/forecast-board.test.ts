import { describe, expect, it } from "vitest";

import {
  boardHeadline,
  boardTier,
  factorSentence,
  howItEnds,
  needleX,
  plainFactors,
} from "@/lib/forecast-board";
import type { PredictionFeature } from "@/lib/prediction";

// [pc-pronostico] The forecast «tablero» of maqueta A (hueco 3): pure helpers.

describe("needleX (where a needle stands on the red|blue bar)", () => {
  it("red on the left: 57 % for red puts the needle at 43 % from the left", () => {
    expect(needleX(0.57)).toBeCloseTo(43, 5);
  });
  it("47 % for red (53 % blue) is right of the middle", () => {
    expect(needleX(0.47)).toBeCloseTo(53, 5);
  });
  it("clamped to the bar", () => {
    expect(needleX(1.4)).toBe(0);
    expect(needleX(-1)).toBe(100);
  });
});

describe("boardTier (Alta / Media / Pareja, the one of forecasts-block)", () => {
  it("70 % → alta; 60 % → media; 53 % → pareja (from the favourite's side)", () => {
    expect(boardTier({ redProbability: 0.3, blueProbability: 0.7, lowConfidence: false }, false)).toBe("alta");
    expect(boardTier({ redProbability: 0.6, blueProbability: 0.4, lowConfidence: false }, false)).toBe("media");
    expect(boardTier({ redProbability: 0.47, blueProbability: 0.53, lowConfidence: false }, false)).toBe("pareja");
  });
  it("low confidence never goes over media", () => {
    expect(boardTier({ redProbability: 0.8, blueProbability: 0.2, lowConfidence: true }, false)).toBe("media");
  });
  it("with the Pro switch on the figure was trimmed to 1/0 (frozenModelForClient): no tier from it", () => {
    expect(boardTier({ redProbability: 1, blueProbability: 0, lowConfidence: false }, true)).toBeNull();
  });
});

const f = (name: string, value: number | null, contribution: number): PredictionFeature => ({
  name,
  value,
  contribution,
  direction: contribution >= 0 ? "red" : "blue",
});

describe("factorSentence (plain words from the red-minus-blue value)", () => {
  const names = { red: "Oliveira", blue: "Lopes" };
  it("age: red older by 5.6 → «Lopes es unos 6 años más joven»", () => {
    expect(factorSentence("age_diff", 5.6, names.red, names.blue)).toBe("Lopes es unos 6 años más joven.");
  });
  it("reach: blue longer → «Lopes le saca 8 cm de alcance»", () => {
    expect(factorSentence("reach_cm_diff", -8.2, names.red, names.blue)).toBe("Lopes le saca 8 cm de alcance.");
  });
  it("strikes landed: red more", () => {
    expect(factorSentence("sig_strikes_landed_per_fight_diff", 20.4, names.red, names.blue)).toBe(
      "Oliveira conecta unos 20 golpes más por pelea.",
    );
  });
  it("strikes absorbed: the one who takes fewer is named", () => {
    expect(factorSentence("sig_strikes_absorbed_per_fight_diff", -31, names.red, names.blue)).toBe(
      "Oliveira recibe unos 31 golpes menos por pelea.",
    );
  });
  it("takedowns: one decimal, Spanish comma", () => {
    expect(factorSentence("takedowns_landed_per_fight_diff", -1.26, names.red, names.blue)).toBe(
      "Lopes mete 1,3 derribos más por pelea.",
    );
  });
  it("one: singular, without «unos»", () => {
    expect(factorSentence("age_diff", 1.2, names.red, names.blue)).toBe("Lopes es 1 año más joven.");
    expect(factorSentence("sig_strikes_landed_per_fight_diff", 1.2, names.red, names.blue)).toBe(
      "Oliveira conecta 1 golpe más por pelea.",
    );
    expect(factorSentence("sig_strikes_absorbed_per_fight_diff", 0.9, names.red, names.blue)).toBe(
      "Lopes recibe 1 golpe menos por pelea.",
    );
  });
  it("a difference that rounds to nothing, an unknown feature or no value: no sentence", () => {
    expect(factorSentence("age_diff", 0.3, names.red, names.blue)).toBeNull();
    expect(factorSentence("ranking_position_diff", 4, names.red, names.blue)).toBeNull();
    expect(factorSentence("age_diff", null, names.red, names.blue)).toBeNull();
  });
});

describe("plainFactors («Lo que más pesó»)", () => {
  const features = [f("age_diff", 6, -0.4), f("sig_strikes_absorbed_per_fight_diff", -31, 0.2), f("height_cm_diff", 1, 0.1), f("x_diff", 1, 0.05)];
  it("the first three, each with its label, who it favours and its pull against the biggest one (half bar = 100 %)", () => {
    const rows = plainFactors(features, "Charles Oliveira", "Mauricio Lopes");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ label: "Edad", side: "blue", who: "Lopes", pull: 100 });
    expect(rows[1]).toMatchObject({ label: "Golpes recibidos por pelea", side: "red", who: "Oliveira", pull: 50 });
    expect(rows[0].sentence).toBe("Lopes es unos 6 años más joven.");
  });
  it("nothing in, nothing out", () => {
    expect(plainFactors([], "A", "B")).toEqual([]);
  });
});

describe("howItEnds («Cómo acaba», three plates)", () => {
  it("sorted by probability, the top one marked, whole percentages, «KO» short", () => {
    const plates = howItEnds({ probabilities: { decision: 0.44, ko: 0.32, submission: 0.24 }, predicted: "decision" });
    expect(plates).toEqual([
      { method: "decision", label: "Decisión", pct: 44, top: true },
      { method: "ko", label: "KO", pct: 32, top: false },
      { method: "submission", label: "Sumisión", pct: 24, top: false },
    ]);
  });
  it("no method: null", () => {
    expect(howItEnds(null)).toBeNull();
  });
});

describe("boardHeadline (the titular-frase)", () => {
  const base = { redName: "Charles Oliveira", blueName: "Mauricio Lopes", proEnabled: false };
  it("upcoming, model and odds apart", () => {
    const h = boardHeadline({ ...base, modelRed: 0.47, casasRed: 0.57, winner: null, past: false, lowConfidence: false });
    expect(h.text).toBe("El modelo y las casas no se ponen de acuerdo");
    expect(h.mark).toBe("no");
  });
  it("upcoming, model and odds together", () => {
    const h = boardHeadline({ ...base, modelRed: 0.6, casasRed: 0.57, winner: null, past: false, lowConfidence: false });
    expect(h.text).toBe("El modelo y las casas van con Oliveira");
    expect(h.mark).toBe("Oliveira");
  });
  it("upcoming without a model figure: what the odds say", () => {
    const h = boardHeadline({ ...base, modelRed: null, casasRed: 0.4, winner: null, past: false, lowConfidence: false });
    expect(h.text).toBe("Las casas ven favorito a Lopes");
  });
  it("past: the model called it / missed it", () => {
    expect(
      boardHeadline({ ...base, modelRed: 0.43, casasRed: 0.6, winner: "blue", past: true, lowConfidence: false }).text,
    ).toBe("El modelo lo vio venir: ganó Lopes");
    expect(
      boardHeadline({ ...base, modelRed: 0.43, casasRed: 0.6, winner: "red", past: true, lowConfidence: false }).text,
    ).toBe("El modelo no lo vio venir: ganó Oliveira");
  });
  it("with the Pro switch on the model against the odds is not said, only its pick", () => {
    const h = boardHeadline({ ...base, proEnabled: true, modelRed: 0, casasRed: 0.57, winner: null, past: false, lowConfidence: false });
    expect(h.text).toBe("El modelo elige a Lopes");
  });
  it("low confidence: said, no verdict", () => {
    const h = boardHeadline({ ...base, modelRed: 0.6, casasRed: 0.4, winner: null, past: false, lowConfidence: true });
    expect(h.text).toBe("El modelo tiene pocos datos para este combate");
  });
});
