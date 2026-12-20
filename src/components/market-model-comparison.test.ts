import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FightPredictionProvider,
  FrozenForecastBand,
  MarketModelComparison,
  ModelPanel,
  PredictionBreakdown,
  PredictionOutcome,
  PREDICT_TIMEOUT_MS,
  requestPrediction,
  shouldFocusAnswer,
} from "@/components/market-model-comparison";
import type { FrozenModel } from "@/lib/frozen-forecast";
import { marketFavorite } from "@/lib/odds";
import type { PredictionResponse } from "@/lib/prediction";
import type { ClientPreview } from "@/lib/previews";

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
  const banda = () => conEstado(createElement(MarketModelComparison, { ...names, market }));

  // [prox-1] (owner, 4-dic): the band was empty («Pulsa Predecir…») until a
  // button was pressed. Without a frozen forecast it now says what there is
  // today (the odds, in words: their bar is in the face-off) and, honestly,
  // that the model's is not stored yet.
  it("without a frozen forecast nor a preview: today's odds in words, no bar of its own, and when the model's is stored", () => {
    const html = banda();
    expect(html).not.toContain('class="pred__bar"');
    const t = texto(html);
    expect(t).toContain("Las casas ven favorito a Adesanya");
    expect(t).toMatch(/Favorito Adesanya ?: 59 % contra 41 %/);
    // Owner, 8-dic-2026: it says WHEN it is stored, not «aún no se ha guardado».
    expect(t).toContain("La predicción del modelo se guarda tras el pesaje del viernes");
    expect(t).not.toContain("aún no se ha guardado");
    expect(t).toContain("Predecir con el modelo");
    expect(html).not.toContain("<button");
  });

  // Review of 7-dic (2): a failed read of fight_forecasts (null) is not «not
  // stored». The band must not state as a fact what it could not check.
  it("if the stored forecast could not be read, it does not say it is not stored", () => {
    const t = texto(
      conEstado(
        createElement(MarketModelComparison, {
          ...names,
          market,
          forecastUnreadable: true,
        }),
      ),
    );
    expect(t).not.toContain("aún no se ha guardado");
    expect(t).toContain("La predicción guardada no se puede leer ahora");
    expect(t).toContain("Predecir con el modelo");
  });

  // Review of 7-dic (3): even odds are no favourite (marketFavorite gives «red» on a tie).
  it("even odds (50/50): «Las casas los dan a la par», no favourite named", () => {
    const par = marketFavorite(1.91, 1.91)!;
    const t = texto(
      conEstado(createElement(MarketModelComparison, { ...names, market: par })),
    );
    expect(t).toContain("Las casas los dan a la par");
    expect(t).not.toContain("de favorito a");
  });

  // Owner, 8-dic-2026: «Ver desglose completo» is gone from «Casas y modelo».
  it("no «Ver desglose completo» link any more", () => {
    const html = banda();
    expect(texto(html)).not.toContain("Ver desglose completo");
    expect(html).not.toContain("/enfrentamiento");
  });

  it("outside its provider it says so instead of drawing a button that does nothing", () => {
    expect(() =>
      renderToStaticMarkup(createElement(MarketModelComparison, { ...names, market })),
    ).toThrow(/FightPredictionProvider/);
  });
});

// [prox-1] The forecast frozen before the night (fight_forecasts), as the
// real 22315 (Adesanya vs Kopylov): it is drawn by itself, says it was stored
// and when, and the button goes (a figure computed later is not a forecast).
const frozen: FrozenModel = {
  redProbability: 0.4287,
  blueProbability: 0.5713,
  lowConfidence: false,
  topFeatures: [{ name: "age_diff", value: 4.5, contribution: -0.3, direction: "blue" }],
  methodPrediction: null,
  featureContributions: null,
  modelTrainedAt: "2026-06-27",
  frozenAt: "2026-12-04T16:47:50.050866+00:00",
};
const conCongelada = (child: ReactElement) =>
  renderToStaticMarkup(createElement(FightPredictionProvider, { ...ids, frozen }, child));

describe("with the forecast frozen before the night", () => {
  it("ModelPanel: the frozen bar (43/57), with when it was stored, and no button", () => {
    const html = conCongelada(createElement(ModelPanel, { ...names, market }));
    const t = texto(html);
    expect(html.match(/class="pred__bar"/g) ?? []).toHaveLength(2);
    expect(html).toContain("El modelo da a Israel Adesanya un 43 % y a Shara Magomedov un 57 %");
    expect(t).toContain("guardada el vie 4 dic, 17:47");
    expect(html).not.toContain("<button");
  });

  it("the band: the reading is there without pressing anything, and says it is the stored one", () => {
    const t = texto(
      conCongelada(createElement(MarketModelComparison, { ...names, market })),
    );
    expect(t).toContain("Guardada antes del combate");
    expect(t).toContain("vie 4 dic, 17:47");
    expect(t).toContain("Lo que más pesó");
    expect(t).not.toContain("Pulsa");
  });
});

// Review of 7-dic (1): with a frozen forecast the answer is there on the first
// render; moving the focus to it then scrolled the page by itself on load (and a
// screen reader read it unasked). The focus moves only when /api/predict answers.
describe("«¿Cómo lo calculamos?» next to the model's figure [p-5]", () => {
  const LINK = /<a class="como" href="\/como-predecimos"/g;
  const links = (html: string) => (html.match(LINK) ?? []).length;
  it("once in the face-off's panel and once in the band, frozen or with the morning preview", () => {
    for (const wrap of [conCongelada, conPrevia]) {
      expect(links(wrap(createElement(ModelPanel, { ...names, market })))).toBe(1);
      expect(links(wrap(createElement(MarketModelComparison, { ...names, market })))).toBe(1);
    }
  });
});

describe("shouldFocusAnswer (the focus after «Predecir con el modelo»)", () => {
  const live = prediction();
  it("a frozen forecast on the first render does not move the focus", () => {
    expect(shouldFocusAnswer({ hadLive: false, live: null, frozen })).toBe(false);
  });
  it("the answer of /api/predict, when it arrives, takes the focus (the button goes away)", () => {
    expect(shouldFocusAnswer({ hadLive: false, live, frozen: null })).toBe(true);
  });
  it("only once: a re-render with the same answer does not move it again", () => {
    expect(shouldFocusAnswer({ hadLive: true, live, frozen: null })).toBe(false);
  });
  it("nothing yet: no focus", () => {
    expect(shouldFocusAnswer({ hadLive: false, live: null, frozen: null })).toBe(false);
  });
  // [prox-1] The morning preview is initial data, like the frozen one: drawn on
  // the first render, it must not take the focus (that scrolled the page).
  // With a preview the button is not drawn, so `live` cannot arrive on the
  // page: the second case pins the defensive guard, not a reachable state.
  it("the morning preview on the first render does not move the focus", () => {
    expect(shouldFocusAnswer({ hadLive: false, live: null, frozen: null, preview: preview.model })).toBe(false);
  });
  it("with a preview on screen nothing live can take the focus either (it is not a fresh answer to a press)", () => {
    expect(shouldFocusAnswer({ hadLive: false, live, frozen: null, preview: preview.model })).toBe(false);
  });
});

// [prox-1] The model's PROVISIONAL forecast of an upcoming fight, recomputed
// every morning (fight_previews). Priority: frozen > preview > the button.
const preview: ClientPreview = {
  model: {
    ...frozen,
    redProbability: 0.62,
    blueProbability: 0.38,
    methodPrediction: { probabilities: { decision: 0.6, ko: 0.3, submission: 0.1 }, predicted: "decision", trainedAt: null },
    frozenAt: "2026-12-08T06:00:00.000Z",
  },
  label: "Calculada hoy · 07:00",
};
const conPrevia = (child: ReactElement, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(FightPredictionProvider, { ...ids, preview, ...extra }, child));

describe("with the morning preview (and nothing frozen)", () => {
  it("ModelPanel: the model's bar (62/38) without pressing anything, «Calculada hoy · 07:00», no button", () => {
    const html = conPrevia(createElement(ModelPanel, { ...names, market }));
    const t = texto(html);
    expect(html.match(/class="pred__bar"/g) ?? []).toHaveLength(2);
    expect(html).toContain("El modelo da a Israel Adesanya un 62 % y a Shara Magomedov un 38 %");
    expect(t).toContain("Calculada hoy · 07:00");
    expect(t).not.toContain("guardada");
    expect(html).not.toContain("<button");
    // Against today's odds (59 % red): they agree, said in the present.
    expect(t).toContain("Modelo y casas coinciden.");
  });

  it("the band: label with Spain's time, factors and how it ends, and that it is provisional until the weigh-in", () => {
    const t = texto(conPrevia(createElement(MarketModelComparison, { ...names, market })));
    expect(t).toContain("Calculada hoy · 07:00");
    expect(t).toContain("hora de España");
    expect(t).toContain("Lo que más pesó");
    expect(t).toContain("Cómo acaba");
    expect(t).toContain("tras el pesaje del viernes");
    expect(t).not.toContain("Guardada antes del combate");
    expect(t).not.toContain("Pulsa");
    expect(t).not.toContain("Ver desglose completo");
  });

  it("the stored forecast could not be read: never claims the definitive one is not stored yet (review of 8-dic)", () => {
    // The page no longer asks for the preview then (shouldAskPreview); if it
    // ever reaches the band, it must not pass for the forecast in force.
    const t = texto(conPrevia(createElement(MarketModelComparison, { ...names, market, forecastUnreadable: true })));
    expect(t).not.toContain("tras el pesaje del viernes");
    expect(t).not.toContain("sustituye a esta");
    expect(t).toContain("La predicción guardada no se puede leer ahora");
  });

  it("another day: the label it is given («Calculada el lun 7 · 07:00»)", () => {
    const t = texto(
      conPrevia(createElement(ModelPanel, { ...names, market }), { preview: { ...preview, label: "Calculada el lun 7 · 07:00" } }),
    );
    expect(t).toContain("Calculada el lun 7 · 07:00");
  });

  it("low confidence: said beside the label, and no verdict against the odds", () => {
    const t = texto(
      conPrevia(createElement(ModelPanel, { ...names, market }), {
        preview: { ...preview, model: { ...preview.model, lowConfidence: true } },
      }),
    );
    expect(t).toContain("Calculada hoy · 07:00 · baja confianza");
    expect(t).not.toMatch(/coinciden|discrepa/);
  });

  it("priority: a frozen forecast wins over the preview, in the face-off and in the band", () => {
    const panel = texto(conPrevia(createElement(ModelPanel, { ...names, market }), { frozen }));
    expect(panel).toContain("guardada el vie 4 dic, 17:47");
    expect(panel).not.toContain("Calculada hoy");
    const band = texto(conPrevia(createElement(MarketModelComparison, { ...names, market }), { frozen }));
    expect(band).toContain("Guardada antes del combate");
    expect(band).not.toContain("Calculada hoy");
  });

  it("priority: with neither, the button is back", () => {
    const html = conEstado(createElement(ModelPanel, { ...names, market }));
    expect(html).toContain("<button");
    expect(texto(html)).not.toContain("Calculada");
  });
});

describe("FrozenForecastBand (a finished fight with its frozen forecast)", () => {
  const casas = { redImplied: 0.60475, blueImplied: 0.39525, oddsRed: 1.63, oddsBlue: 2.339, frozenAt: frozen.frozenAt };
  const band = (extra: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      createElement(FrozenForecastBand, {
        redName: "Israel Adesanya",
        blueName: "Roman Kopylov",
        model: frozen,
        casas,
        winner: "blue",
        ...extra,
      }),
    );

  it("«Casas y modelo», both bars with their own label, when it was stored, and who called it", () => {
    const html = band();
    const t = texto(html);
    expect(html).toContain('id="prediccion"');
    expect(t).toContain("¿Lo vimos venir?");
    expect(t).toContain("Guardada antes del combate");
    expect(t).toContain("vie 4 dic, 17:47");
    expect(html).toContain("El modelo da a Israel Adesanya un 43 % y a Roman Kopylov un 57 %");
    expect(html).toContain("Las casas de apuestas dan a Israel Adesanya un 60 % y a Roman Kopylov un 40 %");
    expect(t).toContain("El modelo discrepaba de las casas");
    expect(t).toMatch(/Modelo\s*Acertó/);
    expect(t).toMatch(/Casas\s*Falló/);
    expect(t).toContain("Lo que más pesó");
    // Owner, 8-dic-2026: «Ver desglose completo» is gone from «Casas y modelo».
    expect(t).not.toContain("Ver desglose completo");
    expect(html).not.toContain("/enfrentamiento");
  });

  it("without frozen odds it uses the closing ones and says so", () => {
    const t = texto(band({ casas: null, closing: market }));
    expect(t).toContain("cuotas de cierre");
  });

  // Review of 7-dic (Codex): the closing odds were not stored with the
  // forecast, so they get no «Acertó/Falló» beside the stored model's: the
  // history has no measure of the odds for that fight either.
  it("the closing odds get no hit or miss of their own (only the stored odds do)", () => {
    const t = texto(band({ casas: null, closing: market, winner: "red" }));
    expect(t).toContain("cuotas de cierre");
    expect(t).toMatch(/Modelo\s*Falló/);
    expect(t).not.toMatch(/Casas\s*(Acertó|Falló)/);
  });

  // Review of 7-dic (Codex): with no odds at all (neither stored nor today's)
  // the stored factors and method went with the comparison.
  it("without any odds the stored factors and method are still there (no points against the odds)", () => {
    const method = { probabilities: { decision: 0.52, ko: 0.39, submission: 0.09 }, predicted: "decision" as const, trainedAt: null };
    const t = texto(band({ casas: null, closing: null, model: { ...frozen, methodPrediction: method } }));
    expect(t).toContain("Lo que más pesó");
    expect(t).toContain("Cómo acaba");
    expect(t).not.toMatch(/puntos|frente a las casas|coincidían|discrepaba/);
  });

  it("low confidence: said, and no verdict against the odds", () => {
    const t = texto(band({ model: { ...frozen, lowConfidence: true } }));
    expect(t).toContain("Baja confianza");
    expect(t).not.toMatch(/coincidían|discrepaba/);
  });

  it("a draw or no contest: no hit or miss", () => {
    const t = texto(band({ winner: null }));
    expect(t).not.toMatch(/Acertó|Falló/);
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
    expect(t).toContain("Lo que más pesó");
  });

  it("low confidence: the debutant notice (6.6), no verdict against the odds and no second «Baja confianza»", () => {
    const t = texto(breakdown(prediction({ lowConfidence: true })));
    expect(t).toContain("Uno de los luchadores tiene poco historial en la UFC");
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

  // [pred-1] (diagnosis of 20-dic-2026) The model sleeps on Render's free plan
  // and takes ~50 s to wake. The browser gave up at 15 s while /api/predict
  // keeps going and always answers before its maxDuration (route.ts limits
  // itself: 25+1+30 s against Render, the explanation with what is left). So
  // the browser must wait LONGER than the server, never cut it short: the two
  // figures are tied here. Read from the file's text: importing route.ts would
  // pull the server (rate limit, Anthropic) into this test.
  it("waits longer than the server's maxDuration, and not much more (~65 s)", () => {
    const route = readFileSync("src/app/api/predict/route.ts", "utf8");
    const match = route.match(/export const maxDuration = (\d+);/);
    expect(match, "route.ts no exporta maxDuration como número").not.toBeNull();
    const maxDurationMs = Number(match![1]) * 1000;
    expect(PREDICT_TIMEOUT_MS).toBeGreaterThan(maxDurationMs);
    expect(PREDICT_TIMEOUT_MS).toBeLessThanOrEqual(maxDurationMs + 10_000);
  });

  describe("with the clock under control", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    // [pred-1] The cold start: the answer arrives at ~50 s. Until 21-dic the
    // browser had aborted at 15 s and said «no disponible».
    it("an answer at 50 s (the model waking up) is the prediction, not «unavailable»", async () => {
      vi.useFakeTimers();
      const p = prediction();
      const tarda = ((_url: string, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          const t = setTimeout(() => resolve(new Response(JSON.stringify(p), { status: 200 })), 50_000);
          init?.signal?.addEventListener("abort", () => {
            clearTimeout(t);
            reject(new DOMException("aborted", "AbortError"));
          });
        })) as typeof fetch;
      const result = requestPrediction(body, { fetchImpl: tarda });
      await vi.advanceTimersByTimeAsync(50_000);
      await expect(result).resolves.toEqual({ kind: "ok", prediction: p });
    });

    it("a service that never answers gives up at PREDICT_TIMEOUT_MS, as «unavailable»", async () => {
      vi.useFakeTimers();
      let settled = false;
      const result = requestPrediction(body, { fetchImpl: colgado }).finally(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(PREDICT_TIMEOUT_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({ kind: "unavailable" });
    });
  });

  // [pred-1] Vercel's own 504 (the function ran out of time) or a 502 from
  // the proxy are an HTML page, not our API: the service is not there right
  // now, so the calm note and «Reintentar», not «No se pudo calcular…».
  for (const status of [502, 504]) {
    it(`${status} with an HTML page is «unavailable», not an error`, async () => {
      const f = (async () =>
        new Response("<!DOCTYPE html><html><body>Gateway Timeout</body></html>", {
          status,
          headers: { "Content-Type": "text/html" },
        })) as typeof fetch;
      await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({ kind: "unavailable" });
    });

    it(`${status} with a JSON body is «unavailable» too`, async () => {
      const f = (async () => new Response(JSON.stringify({ error: "x" }), { status })) as typeof fetch;
      await expect(requestPrediction(body, { fetchImpl: f, timeoutMs: 1000 })).resolves.toEqual({ kind: "unavailable" });
    });
  }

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

// [pro] Integration of 7-dic: with the switch ON (mocked in its own file,
// pro-gate-fight.test.ts) the exact figures go; here, OFF, nothing changes.
describe("[pro] switch off: the fight page is as without it", () => {
  it("no Pro notice anywhere in the fight's model pieces", () => {
    const html = [
      renderToStaticMarkup(createElement(PredictionOutcome, { prediction: prediction(), market, ...names })),
      renderToStaticMarkup(createElement(PredictionBreakdown, { prediction: prediction(), market, ...names })),
    ].join("");
    expect(html).not.toContain("pro-lock");
    expect(html).toContain("El modelo da a Israel Adesanya un 42 %");
  });
});

// Review of 7-dic (Codex): before the fight the stored model was compared with
// TODAY's odds, while the event page and the band after the result compare it
// with the odds stored with it. Model 60 % red and odds 60 % red when stored;
// today the odds turned to 60 % blue.
describe("a stored forecast is compared with the odds stored with it", () => {
  const stored: FrozenModel = { ...frozen, redProbability: 0.6, blueProbability: 0.4, topFeatures: [] };
  const storedCasas = { redImplied: 0.6, blueImplied: 0.4, oddsRed: 1.6, oddsBlue: 2.4, frozenAt: frozen.frozenAt };
  const today = { favorite: "blue" as const, redImplied: 0.4, blueImplied: 0.6 };
  const withStored = (child: ReactElement, frozenCasas: typeof storedCasas | null) =>
    texto(renderToStaticMarkup(createElement(FightPredictionProvider, { ...ids, frozen: stored, frozenCasas }, child)));

  it("ModelPanel: the verdict is against the stored odds (they agreed), not today's", () => {
    const t = withStored(createElement(ModelPanel, { ...names, market: today }), storedCasas);
    expect(t).toContain("Modelo y casas coincidían al guardarla");
    expect(t).not.toContain("discrepa");
  });

  it("the band: no points against today's odds, and it says the odds are the stored ones", () => {
    const t = withStored(
      createElement(MarketModelComparison, { ...names, market: today }),
      storedCasas,
    );
    expect(t).toContain("frente a las casas al guardarla");
    expect(t).toContain("La diferencia con las casas es de menos de 1 punto");
  });

  it("without stored odds it compares with today's and says so", () => {
    const panel = withStored(createElement(ModelPanel, { ...names, market: today }), null);
    expect(panel).toContain("El modelo discrepa de las casas");
    expect(panel).toContain("con las cuotas de hoy: las de entonces no se guardaron");
    const band = withStored(
      createElement(MarketModelComparison, { ...names, market: today }),
      null,
    );
    expect(band).toContain("frente a las cuotas de hoy (las de entonces no se guardaron)");
  });
});

// [pc-pronostico] Maqueta A (opcion-a.html, hueco 3): the band's inside is the
// board (one bar, two needles), «Lo que más pesó» in plain words and «Cómo
// acaba» in three plates. The data and its priority do not change.
describe("[pc-pronostico] the board of maqueta A", () => {
  const method = { probabilities: { decision: 0.44, ko: 0.32, submission: 0.24 }, predicted: "decision" as const, trainedAt: null };

  it("upcoming with nothing stored: «Quién gana», the odds' needle alone and NO verdict plate (finding 7)", () => {
    const html = conEstado(createElement(MarketModelComparison, { ...names, market }));
    const t = texto(html);
    expect(html).toContain("data-forecast-board");
    expect(t).toContain("Quién gana");
    expect(t).not.toContain("Casas y modelo");
    expect(html).toContain("fb-needle--casas");
    expect(html).not.toContain("fb-needle--modelo");
    // Nothing to judge yet: no «Se sabrá…» (review of 8-dic-2026, finding 7).
    expect(t).not.toContain("Se sabrá");
    expect(t).not.toContain("domingo");
  });

  it("upcoming with the frozen forecast: both needles, the tier and the titular-frase", () => {
    const html = conCongelada(createElement(MarketModelComparison, { ...names, market }));
    const t = texto(html);
    expect(html).toContain("fb-needle--modelo");
    expect(html).toContain("El modelo da a Israel Adesanya un 43 % y a Shara Magomedov un 57 %");
    // 57 % → Media (56-64), the cut of «Pronósticos de la velada».
    expect(t).toContain("Confianza");
    expect(t).toContain("Media");
    // Frozen odds absent: compared with today's (59 % Adesanya) → apart.
    expect(t).toContain("El modelo y las casas no se ponen de acuerdo");
    // A forecast to judge: when, without promising a day (finding 7).
    expect(t).toContain("Se sabrá tras el combate");
    // Never the old bars.
    expect(html).not.toContain("Barras de contribución");
    expect(html).not.toContain('class="pred__bar"');
  });

  it("the preview: «Cómo acaba» in three plates, the most likely first", () => {
    const html = conPrevia(createElement(MarketModelComparison, { ...names, market }));
    expect(texto(html)).toMatch(/60 % Decisión 30 % KO 10 % Sumisión/);
    expect(html).toContain("fb-how__p--top");
    expect(html).not.toContain("Probabilidad por método de victoria");
  });

  it("past: «¿Lo vimos venir?», the plate «Acertó» and the headline with the winner", () => {
    const html = renderToStaticMarkup(
      createElement(FrozenForecastBand, {
        redName: "Israel Adesanya",
        blueName: "Roman Kopylov",
        model: { ...frozen, methodPrediction: method },
        casas: { redImplied: 0.60475, blueImplied: 0.39525, oddsRed: 1.63, oddsBlue: 2.339, frozenAt: frozen.frozenAt },
        winner: "blue",
      }),
    );
    const t = texto(html);
    expect(t).toContain("¿Lo vimos venir?");
    expect(html).toContain("fb-verdict--ok");
    expect(t).toContain("El modelo lo vio venir: ganó Kopylov");
    expect(t).not.toContain("domingo");
    expect(t).toContain("Lo que más pesó");
    expect(t).toMatch(/Edad A favor de Kopylov/);
    expect(t).toContain("Cómo acaba");
  });

  it("past, missed: the plate «Falló»", () => {
    const html = renderToStaticMarkup(
      createElement(FrozenForecastBand, { redName: "Israel Adesanya", blueName: "Roman Kopylov", model: frozen, casas: null, winner: "red" }),
    );
    expect(html).toContain("fb-verdict--ko");
    expect(texto(html)).toContain("El modelo no lo vio venir: ganó Adesanya");
  });
});
