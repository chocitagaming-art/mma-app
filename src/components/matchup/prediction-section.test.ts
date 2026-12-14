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

// [d-19] Inventory of 8-dic-2026, finding 1: the waiting note promised «hasta
// un minuto» while the client gave up at 15 s. Now it retries once by itself
// after a timeout (two tries of PREDICT_TIMEOUT_MS), and the note says so.
describe("PredictionSection: «¿Cómo lo calculamos?» [p-5]", () => {
  it("one link to the page, beside the button", () => {
    expect(render().match(/href="\/como-predecimos"/g)).toHaveLength(1);
  });
});

describe("PredictionSection: the wait says what the client really waits", () => {
  it("«hasta medio minuto», never «un minuto»", async () => {
    const { PREDICT_TIMEOUT_MS } = await import("@/components/market-model-comparison");
    const html = renderToStaticMarkup(
      createElement(PredictionSection, {
        loading: true,
        unavailable: false,
        error: null,
        prediction: null,
        favorite: null,
        showPrediction: false,
        handlePredict: () => {},
      }),
    );
    expect(texto(html)).toContain("la primera vez puede tardar hasta medio minuto");
    expect(texto(html)).not.toContain("un minuto");
    // two tries of 15 s = 30 s: «medio minuto» is the truth
    expect(2 * PREDICT_TIMEOUT_MS).toBe(30_000);
  });
});

// [d-19] Finding 2: /enfrentamiento gave the whole prediction away, with no
// <ProOnly>. The same trim as the fight page (pro-gate-fight.test.ts): the
// exact figure and the «why» (factors, method, explanation) are Pro; who the
// model picks and the confidence stay free. With the switch off, nothing changes.
describe("PredictionSection with the Pro switch", () => {
  const renderPro = (proEnabled: boolean, p = prediction) =>
    renderToStaticMarkup(
      createElement(PredictionSection, {
        loading: false,
        unavailable: false,
        error: null,
        prediction: p,
        favorite: "red",
        showPrediction: true,
        handlePredict: () => {},
        proEnabled,
      }),
    );

  it("on: no exact figure, no factors, no method, no explanation; the notice instead", () => {
    const t = texto(renderPro(true));
    expect(t).not.toMatch(/65 %|35 %/);
    expect(t).not.toContain("Lo que más pesó");
    expect(t).not.toMatch(/50 % Decisión/);
    expect(t).not.toContain("Explicación.");
    expect(t).toContain("Disponible en MMA Status Pro");
  });

  it("on: who the model picks stays free", () => {
    const t = texto(renderPro(true));
    expect(t).toContain("Favorito del modelo Charles Oliveira");
  });

  it("on: «Baja confianza» stays free", () => {
    const t = texto(renderPro(true, { ...prediction, lowConfidence: true } as PredictionResponse));
    expect(t).toContain("Baja confianza");
  });

  it("off: byte for byte the same as before (no wrapper, no notice)", () => {
    const html = renderPro(false);
    expect(html).toBe(render());
    expect(texto(html)).toContain("Explicación.");
    expect(texto(html)).not.toContain("Disponible en MMA Status Pro");
  });
});
