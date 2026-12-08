import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BoardLede, ForecastBoard, HowItEnds, WhatWeighed } from "@/components/forecast/forecast-board";

// [pc-pronostico] The forecast board of maqueta A (opcion-a.html, «HUECO 3 ·
// PRONÓSTICO (tablero)»): bar split red|blue, the model's white needle and
// the odds' grey one, the verdict plate, and the three readings.

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const names = { redName: "Charles Oliveira", blueName: "Mauricio Lopes" };
const board = (extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(ForecastBoard, {
      ...names,
      model: { redProbability: 0.47, blueProbability: 0.53, lowConfidence: false },
      casasRed: 0.57,
      casasAside: "sin margen",
      verdict: "pending",
      proEnabled: false,
      ...extra,
    }),
  );

describe("ForecastBoard", () => {
  it("two needles on the bar: the odds' (57 % Oliveira, at 43 %) and the model's (53 % Lopes, at 53 %)", () => {
    const html = board();
    expect(html).toMatch(/class="fb-needle fb-needle--casas[^"]*"[^>]*--x:43%/);
    expect(html).toMatch(/class="fb-needle fb-needle--modelo[^"]*"[^>]*--x:53%/);
    const t = texto(html);
    expect(t).toContain("Casas · Oliveira");
    expect(t).toContain("57 %");
    expect(t).toContain("Modelo · Lopes");
    expect(t).toContain("53 %");
  });

  it("the bar's name says both figures, with the sentences of the old bars", () => {
    const html = board();
    expect(html).toContain(
      'aria-label="El modelo da a Charles Oliveira un 47 % y a Mauricio Lopes un 53 %. Las casas de apuestas dan a Charles Oliveira un 57 % y a Mauricio Lopes un 43 %"',
    );
    expect(html).toContain("data-forecast-meter");
  });

  // Review of 8-dic-2026, finding 7: not «el domingo» (a Saturday-afternoon card
  // is settled that same day): when it is settled is «tras el combate».
  it("upcoming: «Se sabrá tras el combate»; the pick, the tier (Pareja) and the odds in words", () => {
    const t = texto(board());
    expect(t).toContain("Se sabrá tras el combate");
    expect(t).not.toContain("domingo");
    expect(t).toContain("A quién elige el modelo");
    expect(t).toMatch(/Lopes , por un pelo/);
    expect(t).toContain("Pareja");
    expect(t).toMatch(/Favorito Oliveira : 57 % contra 43 %/);
  });

  it("past: the verdict plate «Acertó» or «Falló»", () => {
    expect(texto(board({ verdict: "hit" }))).toContain("Acertó");
    const miss = texto(board({ verdict: "miss" }));
    expect(miss).toContain("Falló");
    expect(miss).not.toContain("domingo");
  });

  it("no model figure yet: only the odds' needle, and the model column says it is not there", () => {
    const html = board({ model: null });
    expect(html).not.toContain("fb-needle--modelo");
    expect(html).toContain("fb-needle--casas");
    expect(texto(html)).not.toContain("Confianza");
  });

  it("no odds: only the model's needle and no odds column", () => {
    const html = board({ casasRed: null });
    expect(html).not.toContain("fb-needle--casas");
    expect(texto(html)).not.toContain("Las casas");
  });

  it("Pro switch on: the model's needle has no figure nor position (the trimmed 1/0 says nothing), no tier", () => {
    const html = board({ model: { redProbability: 0, blueProbability: 1, lowConfidence: false }, proEnabled: true });
    expect(html).toMatch(/fb-needle--modelo fb-needle--free[^"]*"[^>]*--x:50%/);
    expect(texto(html)).toContain("Modelo · Lopes");
    expect(texto(html)).not.toMatch(/100 %|Pareja|Confianza/);
    expect(html).toContain("El modelo elige a Mauricio Lopes");
  });

  it("low confidence: said in the model column, the tier never over «Media»", () => {
    const t = texto(board({ model: { redProbability: 0.8, blueProbability: 0.2, lowConfidence: true } }));
    expect(t).toContain("con pocos datos");
    expect(t).not.toContain("Confianza alta");
  });
});

describe("WhatWeighed («Lo que más pesó», instead of ShapBarsChart)", () => {
  it("each factor in plain words, who it favours and its tug bar", () => {
    const html = renderToStaticMarkup(
      createElement(WhatWeighed, {
        ...names,
        features: [
          { name: "age_diff", value: 6, contribution: -0.4, direction: "blue" },
          { name: "sig_strikes_absorbed_per_fight_diff", value: -31, contribution: 0.2, direction: "red" },
        ],
      }),
    );
    const t = texto(html);
    expect(t).toContain("Lo que más pesó");
    expect(t).toMatch(/Edad A favor de Lopes/);
    expect(t).toContain("Lopes es unos 6 años más joven.");
    expect(t).toMatch(/Golpes recibidos por pelea A favor de Oliveira/);
    expect(html).toMatch(/class="fb-tug__b"[^>]*width:50%/);
    expect(html).toMatch(/class="fb-tug__r"[^>]*width:25%/);
  });
  it("no factors: nothing", () => {
    expect(renderToStaticMarkup(createElement(WhatWeighed, { ...names, features: [] }))).toBe("");
  });
});

describe("HowItEnds («Cómo acaba», instead of MethodBars)", () => {
  it("three big plates, the most likely first and marked", () => {
    const html = renderToStaticMarkup(
      createElement(HowItEnds, {
        method: { probabilities: { decision: 0.44, ko: 0.32, submission: 0.24 }, predicted: "decision" },
      }),
    );
    const t = texto(html);
    expect(t).toContain("Cómo acaba");
    expect(t).toMatch(/44 % Decisión 32 % KO 24 % Sumisión/);
    expect(html).toMatch(/class="fb-how__p fb-how__p--top"/);
  });
  it("no method: nothing", () => {
    expect(renderToStaticMarkup(createElement(HowItEnds, { method: null }))).toBe("");
  });
});

describe("BoardLede (the small line under the titular-frase)", () => {
  const lede = (extra: Record<string, unknown>) =>
    texto(
      renderToStaticMarkup(
        createElement(BoardLede, {
          ...names,
          model: { redProbability: 0.47, blueProbability: 0.53, lowConfidence: false },
          casasRed: 0.57,
          winner: null,
          proEnabled: false,
          ...extra,
        }),
      ),
    ).replace(/ ([.,])/g, "$1");
  it("upcoming: the odds' favourite with its %, then the model's pick and how sure", () => {
    expect(lede({})).toBe(
      "Las casas ven favorito a Oliveira (57 %). El modelo se inclina por Lopes, pero por muy poco: para él es casi a cara o cruz.",
    );
  });
  it("past: who each had picked (the titular says who won)", () => {
    // The titular already says who won: the lede does not repeat it.
    expect(lede({ winner: "blue" })).toBe("Antes del combate, el modelo elegía a Lopes y las casas, a Oliveira.");
  });
  it("Pro on: the pick only, no tier words", () => {
    expect(lede({ proEnabled: true, model: { redProbability: 0, blueProbability: 1, lowConfidence: false } })).toBe(
      "Las casas ven favorito a Oliveira (57 %). El modelo elige a Lopes.",
    );
  });
  it("no model yet: only the odds", () => {
    expect(lede({ model: null })).toBe("Las casas ven favorito a Oliveira (57 %).");
  });
});

describe("MarketModelComparison: no verdict plate while there is no forecast to judge (finding 7)", () => {
  it("the upcoming board asks «pending» only with a prediction; else «none»", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/market-model-comparison.tsx", "utf8");
    expect(src).toContain('verdict={prediction ? "pending" : "none"}');
    expect(src).not.toContain('verdict="pending"');
  });
});
