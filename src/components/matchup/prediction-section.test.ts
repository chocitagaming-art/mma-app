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

describe("PredictionSection: «¿Cómo lo calculamos?» [p-5]", () => {
  it("one link to the page, beside the button", () => {
    expect(render().match(/href="\/como-predecimos"/g)).toHaveLength(1);
  });
});

// [pred-1] (diagnosis of 20-dic-2026) Two tries of 15 s still gave up before
// the model woke (~50 s). Now one try of PREDICT_TIMEOUT_MS (~65 s), and the
// note says «hasta un minuto», the same words as the fight page. It comes
// after a few seconds (`waking`, the page's timer): a warm answer does not
// flash it. The three bars are there from the first instant, as before.
describe("PredictionSection: the wait says what the client really waits", () => {
  const renderWait = (loading: boolean, waking: boolean) =>
    renderToStaticMarkup(
      createElement(PredictionSection, {
        loading,
        waking,
        unavailable: false,
        error: null,
        prediction: null,
        favorite: null,
        showPrediction: false,
        handlePredict: () => {},
      }),
    );

  it("after a few seconds: «Despertando el modelo… hasta un minuto», never «medio minuto»", async () => {
    const { PREDICT_TIMEOUT_MS, PREDICT_WAKING_NOTE } = await import("@/components/market-model-comparison");
    const html = renderWait(true, true);
    expect(texto(html)).toContain("Despertando el modelo… la primera vez puede tardar hasta un minuto.");
    expect(texto(html)).toContain(PREDICT_WAKING_NOTE);
    expect(texto(html)).not.toContain("medio minuto");
    expect(html).toMatch(/<p class="pr__wait" role="status">/);
    // One try of PREDICT_TIMEOUT_MS: a little over a minute is «hasta un minuto».
    expect(PREDICT_TIMEOUT_MS).toBeGreaterThan(60_000);
    expect(PREDICT_TIMEOUT_MS).toBeLessThanOrEqual(70_000);
  });

  it("the first seconds: the bars, without the note", () => {
    const html = renderWait(true, false);
    expect(html).toContain('class="bars3"');
    expect(texto(html)).not.toContain("Despertando");
  });

  it("not loading: no wait at all, even if `waking` stayed on", () => {
    const html = renderWait(false, true);
    expect(html).not.toContain("pr__wait");
    expect(texto(html)).not.toContain("Despertando");
  });

  it("/enfrentamiento feeds `waking` from the same timer as the fight page", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/matchup-client.tsx", "utf8");
    expect(src).toMatch(/useWaitedLong\(loading\)/);
    expect(src).toMatch(/waking=\{/);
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
