"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { CasasPred, SplitBar } from "@/components/broadcast/split-bar";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { BoardLede, BoardTitular, BoardWhy, ForecastBoard, HowItEnds, WhatWeighed } from "@/components/forecast/forecast-board";
import { ComoCalculamos } from "@/components/como-calculamos";
import { MODEL_ACCURACY_LABEL } from "@/components/matchup/helpers";
import { ProOnly } from "@/components/pro-only";
import { forecastHit, formatFrozenAt, type FrozenCasas, type FrozenModel } from "@/lib/frozen-forecast";
import { displayLastName } from "@/lib/fight-headline";
import { LOW_CONFIDENCE_NOTE } from "@/lib/low-confidence";
import { boardHeadline } from "@/lib/forecast-board";
import { compareModelVsMarket, type MarketFavorite } from "@/lib/odds";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import { buildPredictRequestBody } from "@/lib/predict-request";
import type { PredictionResponse } from "@/lib/prediction";
import type { ClientPreview } from "@/lib/previews";

// s22, tanda 4 (final/pelea.html, «futura»): an upcoming fight's odds against
// the model. Plan rule `rotulo-casas`: the bar from the odds says «Favorito de
// las casas»; «Predicción del modelo» only on the figure /api/predict returns.
//
// Two places, one state (review of 29-nov): the face-off's centre panel has
// the odds bar and the red «Predecir con el modelo» (ModelPanel), as the
// mock-up puts them, «en el centro del cara a cara»; the band #prediccion
// under it has the long reading (points against the odds, factors, method).
// Until then the whole block was the band, 1,5 screens below the top at 1440
// and 1,8 at 390. «Ver desglose completo» (to /enfrentamiento) was dropped on
// 8-dic-2026 by the owner.
//
// [prox-1] (owner, 4-dic-2026): the band was EMPTY until a button was pressed.
// Now the forecast frozen before the night (fight_forecasts, read by the page)
// is drawn by itself, in the face-off and in the band, saying it is the stored
// one and when; without one, the band says what there is today (the odds) and
// that the model's is not stored yet. A finished fight with its frozen
// forecast gets its own band (FrozenForecastBand), with who called it.
//
// [prox-1] (8-dic-2026) Between the two there is the model's PROVISIONAL
// forecast, recomputed every morning (fight_previews, lib/previews.ts): with
// nothing frozen it is drawn the same way, by itself, labelled «Calculada hoy
// · 07:00». It is initial data like the frozen one, never a live answer: it
// does not take the focus. Order: frozen > preview > the button.
//
// [pro] every exact model figure, the model against the odds and the
// «why» (factors, method) go inside <ProOnly> (src/lib/pro.ts); whether the
// model called it stays free.

/** What the model pieces draw: a live /api/predict answer or a frozen forecast. */
type ModelReading = Pick<
  PredictionResponse,
  "redProbability" | "blueProbability" | "lowConfidence" | "topFeatures" | "featureContributions" | "methodPrediction"
>;

type PredictionIds = {
  // The fight this card belongs to. The model is asked for THIS fight, so the
  // service anchors to its own date and conditions and its result can never
  // leak in, even if the page was opened before the fight and the button is
  // pressed after it.
  fightId: number;
  redFighterId: number;
  blueFighterId: number;
};

type PredictionState = {
  prediction: PredictionResponse | null;
  /** The forecast frozen before the night, when there is one: it wins over the button. */
  frozen: FrozenModel | null;
  /** The odds frozen with it: a frozen forecast is compared with these, not today's. */
  frozenCasas: FrozenCasas | null;
  /** This morning's provisional forecast (fight_previews): below the frozen one, over the button. */
  preview: ClientPreview | null;
  loading: boolean;
  /** [pred-1] «Calculando…» has lasted PREDICT_WAKING_AFTER_MS: the waiting note shows. */
  waking: boolean;
  error: string | null;
  /** 503 (service down): a calm «unavailable» note, the odds stay (6.7). */
  unavailable: boolean;
  predict: () => void;
};

const PredictionContext = createContext<PredictionState | null>(null);

function usePrediction(): PredictionState {
  const state = useContext(PredictionContext);
  if (!state) throw new Error("ModelPanel y MarketModelComparison van dentro de FightPredictionProvider.");
  return state;
}

/**
 * How long «Calculando…» may last before it is treated as the service down.
 * [pred-1] (diagnosis of 20-dic-2026) It was 15 s, while the model sleeps on
 * Render's free plan and takes ~50 s to wake: the first press in the cold
 * always said «no disponible». /api/predict limits itself and always answers
 * before its maxDuration (60 s, route.ts), so the browser waits a little
 * LONGER than that and never cuts a good answer short. The two figures are
 * tied by a test (market-model-comparison.test.ts).
 */
export const PREDICT_TIMEOUT_MS = 65_000;

/** [pred-1] After this long in «Calculando…», the waiting note comes (a warm answer does not flash it). */
export const PREDICT_WAKING_AFTER_MS = 4_000;

/** [pred-1] The waiting note, the same words on the fight page and /enfrentamiento. */
export const PREDICT_WAKING_NOTE = "Despertando el modelo… la primera vez puede tardar hasta un minuto.";

/**
 * [pred-1] Whether `active` has lasted at least `afterMs`: true from then on,
 * false again as soon as it stops (and the count starts over on the next one).
 */
export function useWaitedLong(active: boolean, afterMs: number = PREDICT_WAKING_AFTER_MS): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setLong(true), afterMs);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [active, afterMs]);
  return active && long;
}

/** The notice for any failure that does not bring our API's own message. */
export const PREDICT_FAILED = "No se pudo calcular la predicción. Inténtalo de nuevo.";

export type PredictionResult =
  | { kind: "ok"; prediction: PredictionResponse }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

/**
 * POST /api/predict with a time limit (review of 29-nov: without one, a hung
 * service left the button in «Calculando…» with no notice and no retry). A 503
 * or a timeout is «unavailable»: the calm note and «Reintentar». [pred-1] So
 * are a 502 and a 504 (Vercel's own page when the function runs out of time,
 * or a proxy's): the service is not there now, it is not our API's error.
 */
export async function requestPrediction(
  body: unknown,
  { fetchImpl = fetch, timeoutMs = PREDICT_TIMEOUT_MS }: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<PredictionResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    // 503 = service not deployed / unreachable; 502/504 = a gateway with no
    // answer behind it (HTML, not our API). The body is never read for them.
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      await response.body?.cancel().catch(() => {});
      return { kind: "unavailable" };
    }

    // Review of 29-nov: a 500 that is an HTML page made `response.json()`
    // throw and the parser's English message reached the notice. A body that
    // is not JSON counts as no body, and only its own `error` (our API's
    // Spanish message) is ever shown.
    let data: unknown = null;
    try {
      data = JSON.parse(await response.text());
    } catch {
      data = null;
    }
    // The time limit can also run out while the body is being read.
    if (controller.signal.aborted) return { kind: "unavailable" };
    const apiError =
      data && typeof data === "object" && "error" in data && typeof data.error === "string" && data.error.trim()
        ? data.error
        : null;
    if (!response.ok || apiError || !data) {
      return { kind: "error", message: apiError ?? PREDICT_FAILED };
    }
    return { kind: "ok", prediction: data as PredictionResponse };
  } catch {
    if (controller.signal.aborted) return { kind: "unavailable" };
    // Never the exception's own message («Failed to fetch», a parser's…).
    return { kind: "error", message: PREDICT_FAILED };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * /enfrentamiento's call. [d-19] (8-dic-2026) it tried twice, 15 s each, for
 * the model's cold start. [pred-1] (20-dic-2026) Two of 15 s still gave up
 * before the model woke (~50 s), and /api/predict already retries against
 * Render by itself: now ONE long try of PREDICT_TIMEOUT_MS (two would be more
 * than two minutes). Kept as its own function so the page says what it waits.
 */
export async function requestPredictionPatient(
  body: unknown,
  { request = (b: unknown) => requestPrediction(b) }: { request?: (body: unknown) => Promise<PredictionResult> } = {},
): Promise<PredictionResult> {
  return request(body);
}

/** Holds the one /api/predict call the face-off and the band share. */
export function FightPredictionProvider({
  fightId,
  redFighterId,
  blueFighterId,
  frozen = null,
  frozenCasas = null,
  preview = null,
  children,
}: PredictionIds & {
  frozen?: FrozenModel | null;
  frozenCasas?: FrozenCasas | null;
  preview?: ClientPreview | null;
  children?: ReactNode;
}) {
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const waking = useWaitedLong(loading);

  async function predict() {
    if (loading) return;
    setLoading(true);
    setError(null);
    setUnavailable(false);

    // Pure model: only ids (fighters and fight) are sent; the odds never
    // reach the model, only this visual comparison.
    const result = await requestPrediction(buildPredictRequestBody(redFighterId, blueFighterId, fightId));
    setPrediction(result.kind === "ok" ? result.prediction : null);
    setUnavailable(result.kind === "unavailable");
    setError(result.kind === "error" ? result.message : null);
    setLoading(false);
  }

  return (
    <PredictionContext.Provider
      value={{ prediction, frozen, frozenCasas, preview, loading, waking, error, unavailable, predict: () => void predict() }}
    >
      {children}
    </PredictionContext.Provider>
  );
}

function modelShare(prediction: ModelReading): number {
  const total = prediction.redProbability + prediction.blueProbability;
  return total > 0 ? prediction.redProbability / total : 0.5;
}

/** The odds frozen with a forecast, in the shape the comparison reads. */
function marketOf(casas: FrozenCasas): MarketFavorite {
  return {
    favorite: casas.redImplied >= casas.blueImplied ? "red" : "blue",
    redImplied: casas.redImplied,
    blueImplied: casas.blueImplied,
  };
}

/**
 * Which odds a reading is compared with. Review of 7-dic (Codex): a frozen
 * forecast was compared with TODAY's odds, while the event page and the band
 * after the result compare it with the odds frozen with it. «now»: an
 * /api/predict answer against today's odds; «stored»: a frozen forecast
 * against its frozen odds; «today»: a frozen forecast whose odds were not
 * frozen, against today's (and it says so).
 */
type Against = "now" | "stored" | "today";

function comparedWith(
  frozen: FrozenModel | null,
  frozenCasas: FrozenCasas | null,
  today: MarketFavorite,
): { market: MarketFavorite; against: Against } {
  if (!frozen) return { market: today, against: "now" };
  return frozenCasas ? { market: marketOf(frozenCasas), against: "stored" } : { market: today, against: "today" };
}

/** What the model said, in the face-off: its bar and the verdict (6.4, 6.6). */
export function PredictionOutcome({
  prediction,
  market,
  redName,
  blueName,
  against = "now",
}: {
  prediction: ModelReading;
  market: MarketFavorite;
  redName: string;
  blueName: string;
  against?: Against;
}) {
  const comparison = compareModelVsMarket(
    { redImplied: market.redImplied, blueImplied: market.blueImplied },
    { redProbability: prediction.redProbability, blueProbability: prediction.blueProbability },
  );
  return (
    <>
      {/* [pro] the model's exact figure and its verdict against the odds. */}
      <ProOnly>
        <SplitBar
          red={modelShare(prediction)}
          label={(r, b) => `El modelo da a ${redName} un ${r} % y a ${blueName} un ${b} %`}
        />
      </ProOnly>
      <p className="mm__p">
        {prediction.lowConfidence ? (
          // 6.6: a debutant. No verdict against the odds on a figure it does not trust.
          // The confidence tier is free (lib/pro.ts): only the verdict is extra.
          <b>Baja confianza · datos insuficientes.</b>
        ) : (
          <ProOnly>
            {against === "stored" ? (
              <b>
                {comparison.agree
                  ? "Modelo y casas coincidían al guardarla."
                  : "El modelo discrepaba de las casas al guardarla."}
              </b>
            ) : (
              <b>{comparison.agree ? "Modelo y casas coinciden." : "El modelo discrepa de las casas."}</b>
            )}
            {against === "today" ? " Comparado con las cuotas de hoy: las de entonces no se guardaron." : null}
          </ProOnly>
        )}
      </p>
    </>
  );
}

/**
 * The long reading, in the band under the face-off (6.4-6.6). Without odds
 * (`market` null: a stored forecast with no odds stored nor today's) the
 * points against them go, the factors and the method stay (review of 7-dic).
 */
export function PredictionBreakdown({
  prediction,
  market,
  redName,
  blueName,
}: {
  prediction: ModelReading;
  market: MarketFavorite | null;
  redName: string;
  blueName: string;
}) {
  const comparison = market
    ? compareModelVsMarket(
        { redImplied: market.redImplied, blueImplied: market.blueImplied },
        { redProbability: prediction.redProbability, blueProbability: prediction.blueProbability },
      )
    : null;
  const lowConfidence = prediction.lowConfidence;

  if (lowConfidence) {
    return (
      <p className="mm__note">
        {/* «Baja confianza» is already said in the face-off (PredictionOutcome). */}
        {LOW_CONFIDENCE_NOTE} Por eso no se compara con las casas.
      </p>
    );
  }
  // Nothing to read (no odds, no factors, no method): no block, nor a Pro notice for nothing.
  if (!comparison && prediction.topFeatures.length === 0 && !prediction.methodPrediction) return null;
  // [pro] the points against the odds and the «why» (factors, method).
  return (
    <ProOnly>
      {/* The verdict is already said in the face-off (PredictionOutcome): said
          again here, a screen reader read it twice (review of 29-nov). */}
      {comparison ? (
        <p className="mm__p">
          {Math.round(comparison.valueEdge * 100) >= 1 ? (
            <>
              El modelo da <b>+{Math.round(comparison.valueEdge * 100)} puntos</b> a{" "}
              <b>{comparison.valueCorner === "red" ? redName : blueName}</b> frente a las casas.
            </>
          ) : (
            "La diferencia con las casas es de menos de 1 punto."
          )}
        </p>
      ) : null}
      {prediction.topFeatures.length > 0 || prediction.methodPrediction ? (
        // [pc-pronostico] maqueta A: «Lo que más pesó» in plain words and
        // «Cómo acaba» in three plates, instead of ShapBarsChart / MethodBars.
        <BoardWhy>
          <WhatWeighed features={prediction.topFeatures} redName={redName} blueName={blueName} />
          <HowItEnds method={prediction.methodPrediction} />
        </BoardWhy>
      ) : null}
    </ProOnly>
  );
}

/**
 * Whether the model's answer takes the focus: only when /api/predict's answer
 * has just arrived (the button that had it goes away), never for a forecast
 * frozen before the night nor for this morning's preview, both drawn on the
 * first render (initial data, not an answer to a press).
 *
 * `preview` is DEFENSIVE (review of 8-dic): with a preview on screen the
 * button is not drawn, so no live answer can arrive and `live` stays null.
 * What really keeps the preview from scrolling the page is that structure
 * (tested: «no button» with a preview); this guard only holds if the button
 * ever comes back beside a preview.
 */
export function shouldFocusAnswer({
  hadLive,
  live,
  frozen,
  preview = null,
}: {
  hadLive: boolean;
  live: ModelReading | null;
  frozen: FrozenModel | null;
  preview?: FrozenModel | null;
}): boolean {
  return frozen == null && preview == null && live != null && !hadLive;
}

/**
 * What the model pieces draw, in order: the frozen forecast, a live answer
 * (only reachable with the button, so only without a preview) and this
 * morning's preview.
 */
function readingOf(
  frozen: FrozenModel | null,
  live: ModelReading | null,
  preview: ClientPreview | null,
): { reading: ModelReading | null; showingPreview: boolean } {
  if (frozen) return { reading: frozen, showingPreview: false };
  if (live) return { reading: live, showingPreview: false };
  if (preview) return { reading: preview.model, showingPreview: true };
  return { reading: null, showingPreview: false };
}

/**
 * The face-off's centre panel of an upcoming bout with a line (final/pelea.html
 * `.panel.mm[data-var=futura]`): «Favorito de las casas» and the red
 * «Predecir con el modelo»; once it answers, the model's own bar.
 */
export function ModelPanel({ redName, blueName, market }: { redName: string; blueName: string; market: MarketFavorite }) {
  const { prediction: live, frozen, frozenCasas, preview, loading, waking, error, unavailable, predict } = usePrediction();
  // [prox-1] The frozen forecast wins: it is THE forecast, said before the night;
  // this morning's preview only when nothing else is there.
  const { reading: prediction, showingPreview } = readingOf(frozen, live, preview);
  const frozenAt = frozen ? formatFrozenAt(frozen.frozenAt) : null;
  const { market: against, against: kind } = comparedWith(frozen, frozenCasas, market);
  const result = useRef<HTMLDivElement>(null);
  const hadLive = useRef(false);

  // Keyboard: the button goes away when the answer arrives, and the focus
  // would fall to <body> (review of 29-nov). It moves to the answer, which a
  // screen reader then reads; that is why there is no aria-live around it.
  // Only for /api/predict's answer: a frozen one is there on load, and taking
  // the focus then scrolled the page by itself (review of 7-dic).
  useEffect(() => {
    if (shouldFocusAnswer({ hadLive: hadLive.current, live, frozen, preview: preview?.model ?? null })) {
      result.current?.focus();
    }
    hadLive.current = live != null;
  }, [live, frozen, preview]);

  return (
    <div className="mm mm--panel" data-model-panel>
      <CasasPred redImplied={market.redImplied} redName={redName} blueName={blueName} aside="sin margen" />
      <div className="pred">
        <div className="pred__h">
          <span className="lbl">Predicción del modelo</span>
          {frozen ? (
            <span className="lbl">
              {frozenAt ? `guardada el ${frozenAt}` : "guardada antes del combate"}
              {frozen.lowConfidence ? " · baja confianza" : ""}
            </span>
          ) : showingPreview && preview ? (
            <span className="lbl">
              {preview.label}
              {preview.model.lowConfidence ? " · baja confianza" : ""}
            </span>
          ) : prediction ? (
            <span className="lbl">{prediction.lowConfidence ? "baja confianza" : "calculada ahora"}</span>
          ) : null}
        </div>
        {prediction ? (
          <div ref={result} tabIndex={-1} className="mm__res" data-model-result>
            <PredictionOutcome
              prediction={prediction}
              market={against}
              against={kind}
              redName={redName}
              blueName={blueName}
            />
            <ComoCalculamos />
          </div>
        ) : (
          <div className="mm__go">
            <button
              type="button"
              className="btn btn--go"
              onClick={predict}
              // aria-disabled, not disabled: a disabled button drops the focus.
              aria-disabled={loading || undefined}
              data-busy={loading ? "" : undefined}
            >
              {loading ? "Calculando…" : unavailable ? "Reintentar" : "Predecir con el modelo"}
              <ArrowIcon />
            </button>
          </div>
        )}
        {/* [pred-1] A long wait (the model waking on Render) says so, after a few seconds. */}
        {loading && waking ? (
          <p role="status" className="mm__note mm__p">
            {PREDICT_WAKING_NOTE}
          </p>
        ) : null}
        {unavailable ? (
          <p role="status" className="mm__note mm__p">
            <b>Modelo no disponible por ahora.</b> El servicio de predicción está fuera de línea temporalmente. El
            favorito de las casas sigue arriba; vuelve a intentarlo más tarde.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mm__note mm__p">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The board's small print: how far to trust the model (the same figure as /enfrentamiento). */
function BoardFoot({ children }: { children?: ReactNode }) {
  return (
    <p className="fb-foot">
      El modelo acierta en torno al {MODEL_ACCURACY_LABEL.replace("~", "")} de las peleas en sus pruebas: es una
      estimación, no una certeza.{children ? <> {children}</> : null} <ComoCalculamos />
    </p>
  );
}

/**
 * The band under the face-off (6.4-6.6). [pc-pronostico] Its inside is the
 * board of maqueta A (hueco 3, «Quién gana»); what it reads, and in which
 * order (frozen > preview > the button), is the same as before.
 */
export function MarketModelComparison({
  redName,
  blueName,
  market,
  forecastUnreadable = false,
}: {
  redName: string;
  blueName: string;
  market: MarketFavorite;
  /** The read of fight_forecasts failed: whether one is stored is unknown, so it is not stated. */
  forecastUnreadable?: boolean;
}) {
  const { prediction: live, frozen, frozenCasas, preview } = usePrediction();
  const { reading: prediction, showingPreview } = readingOf(frozen, live, preview);
  const frozenAt = frozen ? formatFrozenAt(frozen.frozenAt) : null;
  const { market: against, against: kind } = comparedWith(frozen, frozenCasas, market);
  const headline = boardHeadline({
    redName,
    blueName,
    modelRed: prediction ? modelShare(prediction) : null,
    casasRed: against.redImplied,
    winner: null,
    past: false,
    lowConfidence: prediction?.lowConfidence ?? false,
    proEnabled: PRO_GATE_ENABLED,
  });
  return (
    <JaulaBand id="prediccion" labelledBy="pr-t" className="fb-band">
      <Rotulo
        id="pr-t"
        title="Quién gana"
        meta={
          frozen ? (
            <>
              <b>Guardada antes del combate</b>
              {frozenAt ? ` · ${frozenAt} (hora de España)` : ""} ·{" "}
              {kind === "stored"
                ? "el modelo frente a las casas al guardarla"
                : "el modelo frente a las cuotas de hoy (las de entonces no se guardaron)"}
            </>
          ) : live ? (
            <>
              <b>Calculada ahora</b> · las cuotas frente a la estimación del modelo
            </>
          ) : showingPreview && preview ? (
            <>
              <b>{preview.label}</b> (hora de España) · el modelo frente a las cuotas de hoy
            </>
          ) : (
            <>
              <b>Antes del combate</b> · las cuotas de hoy, sin su margen
            </>
          )
        }
      />
      <BoardTitular
        headline={headline}
        lede={<BoardLede redName={redName} blueName={blueName} model={prediction} casasRed={against.redImplied} winner={null} />}
      />
      <ForecastBoard
        redName={redName}
        blueName={blueName}
        model={prediction}
        casasRed={against.redImplied}
        casasAside={kind === "stored" ? "al guardarla · sin margen" : "cuotas de hoy · sin margen"}
        // No plate while there is no forecast to judge (finding 7).
        verdict={prediction ? "pending" : "none"}
        modelNote={
          // [prox-1] Not empty: honestly, that the model's is not stored yet.
          forecastUnreadable ? (
            <>
              La predicción guardada no se puede leer ahora. Si quieres ver la del modelo, pulsa{" "}
              <b>Predecir con el modelo</b> en el cara a cara y aquí saldrá si coincide con las casas y por qué.
            </>
          ) : (
            <>
              La predicción del modelo se guarda tras el pesaje del viernes, antes de la velada. Si quieres verla ya,
              pulsa <b>Predecir con el modelo</b> en el cara a cara y aquí saldrá si coincide con las casas y por qué.
            </>
          )
        }
      >
        {prediction && showingPreview && forecastUnreadable ? (
          // Defensive (review of 8-dic): the page does not ask for the
          // preview when the frozen read failed, since a stored forecast
          // may exist; if it ever gets here, it says so honestly.
          <p className="mm__note">
            Es la previa del modelo, que se recalcula cada mañana. La predicción guardada no se puede leer ahora.
          </p>
        ) : prediction && showingPreview ? (
          <p className="mm__note">
            Es la previa del modelo, que se recalcula cada mañana. La predicción definitiva se guarda tras el pesaje
            del viernes y entonces sustituye a esta.
          </p>
        ) : null}
      </ForecastBoard>
      {prediction ? (
        <PredictionBreakdown prediction={prediction} market={against} redName={redName} blueName={blueName} />
      ) : null}
      <BoardFoot />
    </JaulaBand>
  );
}

function HitMark({ hit }: { hit: boolean }) {
  return hit ? (
    <span className="hit hit--ok">
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m4.5 12.5 5 5 10-11" />
      </svg>
      Acertó
    </span>
  ) : (
    <span className="hit hit--ko">
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
      Falló
    </span>
  );
}

/**
 * [prox-1] A fight that has been fought (or is being fought) and has its
 * forecast frozen before the night: «¿Lo vimos venir?» as it was stored, the
 * verdict and who called it. It takes the place of the odds line at the
 * bottom (FightOddsLine), which would say the odds twice. [pc-pronostico] Its
 * inside is the board of maqueta A, with the plate «Acertó» / «Falló».
 */
export function FrozenForecastBand({
  redName,
  blueName,
  model,
  casas,
  closing = null,
  winner,
}: {
  redName: string;
  blueName: string;
  model: FrozenModel;
  /** The odds frozen with it; without them, the closing ones (`closing`). */
  casas: FrozenCasas | null;
  closing?: MarketFavorite | null;
  /** The official winner's corner; null = draw, no contest or no result yet. */
  winner: "red" | "blue" | null;
}) {
  const frozenAt = formatFrozenAt(model.frozenAt);
  const market = casas ?? closing;
  const modelHit = forecastHit(model.redProbability, winner);
  // Only the odds stored WITH the forecast get a hit or miss: the closing ones
  // were not part of it, and the history does not measure them either (review of 7-dic).
  const casasHit = casas ? forecastHit(casas.redImplied, winner) : null;
  const comparison = market
    ? compareModelVsMarket(
        { redImplied: market.redImplied, blueImplied: market.blueImplied },
        { redProbability: model.redProbability, blueProbability: model.blueProbability },
      )
    : null;
  const marketForBreakdown: MarketFavorite | null = market
    ? { favorite: market.redImplied >= market.blueImplied ? "red" : "blue", redImplied: market.redImplied, blueImplied: market.blueImplied }
    : null;
  const headline = boardHeadline({
    redName,
    blueName,
    modelRed: modelShare(model),
    casasRed: market?.redImplied ?? null,
    winner,
    past: true,
    lowConfidence: model.lowConfidence,
    proEnabled: PRO_GATE_ENABLED,
  });
  return (
    <JaulaBand id="prediccion" labelledBy="pr-t" className="fb-band">
      <Rotulo
        id="pr-t"
        title="¿Lo vimos venir?"
        meta={
          <>
            <b>Guardada antes del combate</b>
            {frozenAt ? ` · ${frozenAt} (hora de España)` : ""}
            {market ? " · el modelo frente a las casas" : ""}
          </>
        }
      />
      <BoardTitular
        headline={headline}
        lede={
          <BoardLede
            redName={redName}
            blueName={blueName}
            model={model}
            casasRed={market?.redImplied ?? null}
            winner={winner}
          />
        }
      />
      <ForecastBoard
        redName={redName}
        blueName={blueName}
        model={model}
        casasRed={market?.redImplied ?? null}
        casasAside={casas ? "al guardarla · sin margen" : "cuotas de cierre · sin margen"}
        verdict={modelHit == null ? "none" : modelHit ? "hit" : "miss"}
      >
        {model.lowConfidence ? (
          <p className="mm__p">
            <b>Baja confianza · datos insuficientes.</b> {LOW_CONFIDENCE_NOTE}
          </p>
        ) : comparison ? (
          <ProOnly>
            <p className="mm__p">
              <b>{comparison.agree ? "Modelo y casas coincidían." : "El modelo discrepaba de las casas."}</b>
            </p>
          </ProOnly>
        ) : null}
        {modelHit != null || casasHit != null ? (
          <p className="mm__p mm__hits" data-forecast-hits>
            {modelHit != null ? (
              <span>
                Modelo <HitMark hit={modelHit} />
              </span>
            ) : null}
            {casasHit != null ? (
              <span>
                Casas <HitMark hit={casasHit} />
              </span>
            ) : null}
            {winner ? <span className="mm__win">Ganó {displayLastName(winner === "red" ? redName : blueName)}</span> : null}
          </p>
        ) : null}
      </ForecastBoard>
      {!model.lowConfidence ? (
        <PredictionBreakdown prediction={model} market={marketForBreakdown} redName={redName} blueName={blueName} />
      ) : null}
      <BoardFoot />
    </JaulaBand>
  );
}
