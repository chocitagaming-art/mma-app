import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  FightPredictionProvider,
  MarketModelComparison,
  ModelPanel,
  PredictionBreakdown,
  PredictionOutcome,
  PREDICT_TIMEOUT_MS,
  requestPrediction,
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

  // Review of 29-nov: the verdict («El modelo discrepa de las casas.») and
  // «Baja confianza · datos insuficientes.» were said twice in a row, in the
  // face-off (PredictionOutcome) and again at the start of this band: a screen
  // reader read them twice. Until then this test only asked for the points;
  // now it also asks that the band starts with them, without the verdict.
  it("the points against the odds (6.4), without repeating the face-off's verdict, and the model's factors (6.5)", () => {
    const t = texto(breakdown(prediction()));
    expect(t).toMatch(/^El modelo da \+\d+ puntos a (Israel Adesanya|Shara Magomedov) frente a las casas|^La diferencia con las casas es de menos de 1 punto/);
    expect(t).not.toMatch(/coinciden|discrepa/);
    expect(t).toContain("Factores del modelo");
  });

  it("low confidence: the debutant notice (6.6), no verdict against the odds and no second «Baja confianza»", () => {
    const t = texto(breakdown(prediction({ lowConfidence: true })));
    expect(t).toContain("Uno de los peleadores tiene poco historial en la UFC");
    expect(t).not.toMatch(/coinciden|discrepa/);
    expect(t).not.toContain("Baja confianza");
  });
});

// Review of 29-nov: /api/predict had no time limit. Against the real service
// the button stayed in «Calculando…» for more than 8 s with no notice and no
// way to retry. Now, after PREDICT_TIMEOUT_MS, it is «unavailable» (the calm
// note with role=status and «Reintentar»), the same as a 503.
describe("requestPrediction (the call behind «Predecir con el modelo»)", () => {
  const body = { red: 1 };
  // A fetch that never answers unless it is aborted, like a hung service.
  const colgado = ((_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;

  it("waits about 15 s, no more", () => {
    expect(PREDICT_TIMEOUT_MS).toBe(15_000);
  });

  it("a service that does not answer in time is «unavailable», not an endless «Calculando…»", async () => {
    await expect(requestPrediction(body, { fetchImpl: colgado, timeoutMs: 20 })).resolves.toEqual({ kind: "unavailable" });
  });

  it("503 is «unavailable»", async () => {
    const f = (async () => new Response(JSON.stringify({ error: "x" }), { status: 503 })) as typeof fetch;
    await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({ kind: "unavailable" });
  });

  it("an answer in time is the prediction", async () => {
    const p = prediction();
    const f = (async () => new Response(JSON.stringify(p), { status: 200 })) as typeof fetch;
    await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({ kind: "ok", prediction: p });
  });

  it("an error with a message keeps its message", async () => {
    const f = (async () => new Response(JSON.stringify({ error: "Peleador no encontrado" }), { status: 400 })) as typeof fetch;
    await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({
      kind: "error",
      message: "Peleador no encontrado",
    });
  });

  // Review of 29-nov: a 500 that is an HTML page made `response.json()` throw,
  // and the parser's message reached the notice as it was: «Unexpected token
  // '<', "<!DOCTYPE "... is not valid JSON», in English and technical.
  it("a 500 with an HTML page is a notice in Spanish, never the parser's message", async () => {
    const f = (async () =>
      new Response("<!DOCTYPE html><html><body>Internal Server Error</body></html>", {
        status: 500,
        headers: { "Content-Type": "text/html" },
      })) as typeof fetch;
    await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({
      kind: "error",
      message: "No se pudo calcular la predicción. Inténtalo de nuevo.",
    });
  });

  it("a network failure is the same notice, not the browser's «Failed to fetch»", async () => {
    const f = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({
      kind: "error",
      message: "No se pudo calcular la predicción. Inténtalo de nuevo.",
    });
  });

  it("a JSON error without `error` is the same notice", async () => {
    const f = (async () => new Response(JSON.stringify({ detail: "boom" }), { status: 500 })) as typeof fetch;
    await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({
      kind: "error",
      message: "No se pudo calcular la predicción. Inténtalo de nuevo.",
    });
  });
});
