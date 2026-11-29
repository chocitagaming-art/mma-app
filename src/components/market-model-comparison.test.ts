import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MarketModelComparison, PredictionOutcome } from "@/components/market-model-comparison";
import { marketFavorite } from "@/lib/odds";
import type { PredictionResponse } from "@/lib/prediction";

// s22, tanda 4 · «rotulo-casas» (DESIGN.md decision 3, final/pelea.html
// «futura»): the bar that comes from the odds says «Favorito de las casas»;
// «Predicción del modelo» only for the figure that comes from /api/predict.
// Until 29-nov the block was «Mercado vs Modelo», two tiles with «Mercado» /
// «Modelo» mini-bars, and its button read «Comparar con el modelo» while its
// accessible name was «Comparar las cuotas del mercado con el modelo de IA»
// (WCAG 2.5.3: the name did not contain the visible label).

const market = marketFavorite(1.608, 2.357)!;
const props = {
  fightId: 21245,
  redFighterId: 7090,
  blueFighterId: 6914,
  redName: "Israel Adesanya",
  blueName: "Shara Magomedov",
  oddsRed: 1.608,
  oddsBlue: 2.357,
  market,
};

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function prediction(extra: Partial<PredictionResponse> = {}): PredictionResponse {
  return {
    redProbability: 0.42,
    blueProbability: 0.58,
    lowConfidence: false,
    topFeatures: [{ name: "age_diff", value: 5, contribution: -0.2, direction: "blue" }],
    methodPrediction: null,
    featureContributions: null,
    featureValues: {},
    context: { matchupDate: "2026-12-05", weightClass: "Middleweight" },
    ...extra,
  } as PredictionResponse;
}

describe("MarketModelComparison (before predicting)", () => {
  it("the odds bar says «Favorito de las casas» (59/41) and the model's block waits for its button", () => {
    const html = renderToStaticMarkup(createElement(MarketModelComparison, props));
    const t = texto(html);
    expect(t).toContain("Favorito de las casas");
    expect(html).toMatch(/class="pred__r"[^>]*--w:59%/);
    expect(t).toContain("Predicción del modelo");
    expect(t).not.toContain("Mercado vs Modelo");
    // No model bar until /api/predict answers: only the odds bar is drawn.
    expect(html.match(/class="pred__bar"/g) ?? []).toHaveLength(1);
  });

  it("«Predecir con el modelo» is the page's red button and its name is its visible text", () => {
    const html = renderToStaticMarkup(createElement(MarketModelComparison, props));
    const boton = /<button[^>]*class="btn btn--go[^"]*"[^>]*>(.*?)<\/button>/.exec(html);
    expect(boton).not.toBeNull();
    expect(texto(boton![1])).toBe("Predecir con el modelo");
    expect(boton![0]).not.toContain("aria-label");
  });

  it("keeps «Ver desglose completo» towards /enfrentamiento (function 6.5)", () => {
    const html = renderToStaticMarkup(createElement(MarketModelComparison, props));
    expect(html).toMatch(/href="\/enfrentamiento\?red=7090&amp;blue=6914"[^>]*>[^<]*Ver desglose completo/);
  });
});

describe("PredictionOutcome (after /api/predict)", () => {
  const outcome = (p: PredictionResponse) =>
    renderToStaticMarkup(
      createElement(PredictionOutcome, { prediction: p, market, redName: props.redName, blueName: props.blueName }),
    );

  it("the model's bar is labelled «Predicción del modelo», with its own figures (42/58)", () => {
    const html = outcome(prediction());
    expect(texto(html)).toContain("Predicción del modelo");
    expect(texto(html)).not.toContain("Favorito de las casas");
    expect(html).toMatch(/class="pred__r"[^>]*--w:42%/);
    expect(html).toContain("El modelo da a Israel Adesanya un 42 % y a Shara Magomedov un 58 %");
  });

  it("says whether model and odds agree (6.4) and lists the model's factors (6.5)", () => {
    const html = outcome(prediction());
    expect(texto(html)).toMatch(/El modelo discrepa de las casas|Modelo y casas coinciden/);
    expect(texto(html)).toContain("Factores del modelo");
  });

  it("low confidence: the debutant notice (6.6) and no verdict against the odds", () => {
    const html = outcome(prediction({ lowConfidence: true }));
    expect(texto(html)).toContain("Uno de los peleadores tiene poco historial en la UFC");
    expect(texto(html)).not.toMatch(/coinciden|discrepa/);
  });
});
