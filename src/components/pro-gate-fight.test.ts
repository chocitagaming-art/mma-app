import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// [pro] The fight page with the switch ON: the exact model figure, the model
// against the odds and the «why» go; the confidence tier stays (lib/pro.ts).
vi.mock("@/lib/pro", () => ({ PRO_GATE_ENABLED: true, PRO_NOTICE: "Disponible en MMA Status Pro" }));

const { PredictionBreakdown, PredictionOutcome } = await import("./market-model-comparison");
const { marketFavorite } = await import("@/lib/odds");

const market = marketFavorite(1.608, 2.357)!;
const names = { redName: "Israel Adesanya", blueName: "Shara Magomedov" };
const prediction = (lowConfidence = false) =>
  ({
    redProbability: 0.42,
    blueProbability: 0.58,
    lowConfidence,
    topFeatures: [{ name: "age_diff", value: 5, contribution: -0.2, direction: "blue" }],
    methodPrediction: null,
    featureContributions: null,
    featureValues: {},
    context: { matchupDate: "2026-12-05", weightClass: "Middleweight" },
  }) as never;

describe("[pro] switch on, fight page", () => {
  it("PredictionOutcome: no exact figure nor verdict, the notice instead", () => {
    const html = renderToStaticMarkup(createElement(PredictionOutcome, { prediction: prediction(), market, ...names }));
    expect(html).not.toContain("un 42 %");
    expect(html).not.toMatch(/coinciden|discrepa/);
    expect(html).toContain("Disponible en MMA Status Pro");
  });
  it("PredictionOutcome: «Baja confianza» is free", () => {
    const html = renderToStaticMarkup(createElement(PredictionOutcome, { prediction: prediction(true), market, ...names }));
    expect(html).toContain("Baja confianza");
  });
  it("PredictionBreakdown: the points against the odds and the factors go", () => {
    const html = renderToStaticMarkup(createElement(PredictionBreakdown, { prediction: prediction(), market, ...names }));
    expect(html).not.toContain("puntos");
    expect(html).not.toContain("Factores del modelo");
    expect(html).toContain("Disponible en MMA Status Pro");
  });
});
