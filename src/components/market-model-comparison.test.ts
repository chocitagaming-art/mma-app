import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  FightPredictionProvider,
  MarketModelComparison,
  ModelPanel,
  PredictionBreakdown,
  PredictionOutcome,
} from "@/components/market-model-comparison";
import { marketFavorite } from "@/lib/odds";
import type { PredictionResponse } from "@/lib/prediction";

// s22, tanda 4 · «rotulo-casas» (DESIGN.md decision 3, final/pelea.html
// «futura»): the bar that comes from the odds says «Favorito de las casas»;
// «Predicción del modelo» only for the figure that comes from /api/predict.
// Until 29-nov the block was «Mercado vs Modelo», two tiles with «Mercado» /
// «Modelo» mini-bars, and its button read «Comparar con el modelo» while its
// accessible name was «Comparar las cuotas del mercado con el modelo de IA»
// (WCAG 2.5.3: the name did not contain the visible label).
//
// Review of 29-nov: the odds and the button go in the face-off's centre panel
// (ModelPanel), as the mock-up puts them; the band #prediccion keeps the long
// reading. Both share one state (FightPredictionProvider).

const market = marketFavorite(1.608, 2.357)!;
const ids = { fightId: 21245, redFighterId: 7090, blueFighterId: 6914 };
const names = { redName: "Israel Adesanya", blueName: "Shara Magomedov" };

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const conEstado = (child: ReactElement) =>
  renderToStaticMarkup(createElement(FightPredictionProvider, ids, child));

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

describe("ModelPanel (the face-off's centre, before predicting)", () => {
  const panel = () => conEstado(createElement(ModelPanel, { ...names, market }));

  it("the odds bar says «Favorito de las casas» (59/41) and the model's block waits for its button", () => {
    const html = panel();
    const t = texto(html);
    expect(t).toContain("Favorito de las casas");
    expect(html).toMatch(/class="pred__r"[^>]*--w:59%/);
    expect(t).toContain("Predicción del modelo");
    expect(t).not.toContain("Mercado vs Modelo");
    // No model bar until /api/predict answers: only the odds bar is drawn.
    expect(html.match(/class="pred__bar"/g) ?? []).toHaveLength(1);
  });

  it("«Predecir con el modelo» is the red button and its name is its visible text", () => {
    const boton = /<button[^>]*class="btn btn--go[^"]*"[^>]*>(.*?)<\/button>/.exec(panel());
    expect(boton).not.toBeNull();
    expect(texto(boton![1])).toBe("Predecir con el modelo");
    expect(boton![0]).not.toContain("aria-label");
  });

  // Review of 29-nov: with the keyboard the focus fell to <body> (the button
  // went `disabled`, then away), and aria-live wrapped the whole block, which
  // has role=status and role=alert inside: the notice was read twice.
  it("never `disabled` (it would drop the focus) and no aria-live around the block", () => {
    const html = panel();
    expect(/<button[^>]*>/.exec(html)![0]).not.toMatch(/\sdisabled/);
    expect(html).not.toContain("aria-live");
  });
});

describe("MarketModelComparison (the band under the face-off)", () => {
  const banda = () => conEstado(createElement(MarketModelComparison, { ...names, redFighterId: 7090, blueFighterId: 6914, market }));

  it("draws no bar of its own (the odds are in the face-off) and points to the button", () => {
    const html = banda();
    expect(html).not.toContain('class="pred__bar"');
    expect(texto(html)).toContain("Pulsa Predecir con el modelo en el cara a cara");
  });

  it("keeps «Ver desglose completo» towards /enfrentamiento (function 6.5)", () => {
    expect(banda()).toMatch(/href="\/enfrentamiento\?red=7090&amp;blue=6914"[^>]*>[^<]*Ver desglose completo/);
  });

  it("outside its provider it says so instead of drawing a button that does nothing", () => {
    expect(() =>
      renderToStaticMarkup(createElement(MarketModelComparison, { ...names, redFighterId: 1, blueFighterId: 2, market })),
    ).toThrow(/FightPredictionProvider/);
  });
});

describe("PredictionOutcome (in the face-off, after /api/predict)", () => {
  const outcome = (p: PredictionResponse) =>
    renderToStaticMarkup(createElement(PredictionOutcome, { prediction: p, market, ...names }));

  it("the model's bar has its own figures (42/58) and the odds' label is not on it", () => {
    const html = outcome(prediction());
    expect(texto(html)).not.toContain("Favorito de las casas");
    expect(html).toMatch(/class="pred__r"[^>]*--w:42%/);
    expect(html).toContain("El modelo da a Israel Adesanya un 42 % y a Shara Magomedov un 58 %");
  });

  it("says whether model and odds agree (6.4); low confidence gives no verdict (6.6)", () => {
    expect(texto(outcome(prediction()))).toMatch(/El modelo discrepa de las casas|Modelo y casas coinciden/);
    const baja = texto(outcome(prediction({ lowConfidence: true })));
    expect(baja).toContain("Baja confianza");
    expect(baja).not.toMatch(/coinciden|discrepa/);
  });
});

describe("PredictionBreakdown (in the band, after /api/predict)", () => {
  const breakdown = (p: PredictionResponse) =>
    renderToStaticMarkup(createElement(PredictionBreakdown, { prediction: p, market, ...names }));

  it("the points against the odds (6.4) and the model's factors (6.5)", () => {
    const t = texto(breakdown(prediction()));
    expect(t).toMatch(/El modelo da \+\d+ puntos a (Israel Adesanya|Shara Magomedov) frente a las casas|menos de 1 punto/);
    expect(t).toContain("Factores del modelo");
  });

  it("low confidence: the debutant notice (6.6) and no verdict against the odds", () => {
    const t = texto(breakdown(prediction({ lowConfidence: true })));
    expect(t).toContain("Uno de los peleadores tiene poco historial en la UFC");
    expect(t).not.toMatch(/coinciden|discrepa/);
  });
});
