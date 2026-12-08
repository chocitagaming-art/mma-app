import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PredictionSection } from "@/components/matchup/prediction-section";
import type { PredictionResponse } from "@/lib/prediction";

// [pc-pronostico] /enfrentamiento's prediction uses the same pieces as the
// fight page's board: «Lo que más pesó» in plain words (no ShapBarsChart) and
// «Cómo acaba» in three plates (no MethodBars).

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const perfil = (id: number, name: string) => ({ id, name });
const prediction = {
  redProbability: 0.65,
  blueProbability: 0.35,
  lowConfidence: false,
  topFeatures: [
    { name: "sig_strikes_landed_per_fight_diff", value: 12.2, contribution: 0.08, direction: "red" },
    { name: "takedown_defense", value: null, contribution: -0.03, direction: "blue" },
  ],
  methodPrediction: { probabilities: { decision: 0.5, ko: 0.31, submission: 0.19 }, predicted: "decision" },
  featureValues: {},
  context: { matchupDate: "2026-08-02", weightClass: "Lightweight" },
  fighters: { red: perfil(1, "Charles Oliveira"), blue: perfil(2, "Mateusz Gamrot") },
  modelTrainedAt: null,
  explanation: "Explicación.",
  explanationSource: "fallback",
} as unknown as PredictionResponse;

const render = () =>
  renderToStaticMarkup(
    createElement(PredictionSection, {
      loading: false,
      unavailable: false,
      error: null,
      prediction,
      favorite: "red",
      showPrediction: true,
      handlePredict: () => {},
    }),
  );

describe("PredictionSection (/enfrentamiento)", () => {
  it("«Lo que más pesó» in plain words, not the old contribution bars", () => {
    const html = render();
    const t = texto(html);
    expect(t).toContain("Lo que más pesó");
    expect(t).toMatch(/Golpes significativos por pelea A favor de Oliveira/);
    expect(t).toContain("Oliveira conecta unos 12 golpes más por pelea.");
    expect(t).toMatch(/Defensa de derribo A favor de Gamrot/);
    expect(t).not.toMatch(/null|NaN/);
    expect(html).not.toContain("Barras de contribución");
  });
  it("«Cómo acaba» in three plates, not the method bars", () => {
    const html = render();
    expect(texto(html)).toMatch(/50 % Decisión 31 % KO 19 % Sumisión/);
    expect(html).not.toContain("Probabilidad por método de victoria");
  });
});
