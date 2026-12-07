"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { CasasPred, SplitBar } from "@/components/broadcast/split-bar";
import { MethodBars } from "@/components/matchup/method-bars";
import { ProOnly } from "@/components/pro-only";
import { ShapBarsChart } from "@/components/matchup/shap-bars";
import { forecastHit, formatFrozenAt, type FrozenCasas, type FrozenModel } from "@/lib/frozen-forecast";
import { displayLastName } from "@/lib/fight-headline";
import { LOW_CONFIDENCE_NOTE } from "@/lib/low-confidence";
import { compareModelVsMarket, type MarketFavorite } from "@/lib/odds";
import { buildPredictRequestBody } from "@/lib/predict-request";
import type { PredictionResponse } from "@/lib/prediction";

// s22, tanda 4 (final/pelea.html, «futura»): an upcoming fight's odds against
// the model. Plan rule `rotulo-casas`: the bar from the odds says «Favorito de
// las casas»; «Predicción del modelo» only on the figure /api/predict returns.
//
// Two places, one state (review of 29-nov): the face-off's centre panel has
// the odds bar and the red «Predecir con el modelo» (ModelPanel), as the
// mock-up puts them, «en el centro del cara a cara»; the band #prediccion
// under it has the long reading (points against the odds, factors, method,
// «Ver desglose completo»). Until then the whole block was the band, 1,5
// screens below the top at 1440 and 1,8 at 390.
//
// [prox-1] (owner, 4-dic-2026): the band was EMPTY until a button was pressed.
// Now the forecast frozen before the night (fight_forecasts, read by the page)
// is drawn by itself, in the face-off and in the band, saying it is the stored
// one and when; without one, the band says what there is today (the odds) and
// that the model's is not stored yet. A finished fight with its frozen
// forecast gets its own band (FrozenForecastBand), with who called it.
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
  loading: boolean;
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

/** Holds the one /api/predict call the face-off and the band share. */
/** How long «Calculando…» may last before it is treated as the service down. */
export const PREDICT_TIMEOUT_MS = 15_000;

/** The notice for any failure that does not bring our API's own message. */
export const PREDICT_FAILED = "No se pudo calcular la predicción. Inténtalo de nuevo.";

export type PredictionResult =
  | { kind: "ok"; prediction: PredictionResponse }
  | { kind: "unavailable" }
  | { kind: "error"; message: string };

/**
 * POST /api/predict with a time limit (review of 29-nov: without one, a hung
 * service left the button in «Calculando…» with no notice and no retry). A 503
 * or a timeout is «unavailable»: the calm note and «Reintentar».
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

    // 503 = service not deployed / unreachable.
    if (response.status === 503) return { kind: "unavailable" };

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

export function FightPredictionProvider({
  fightId,
  redFighterId,
  blueFighterId,
  frozen = null,
  frozenCasas = null,
  children,
}: PredictionIds & { frozen?: FrozenModel | null; frozenCasas?: FrozenCasas | null; children?: ReactNode }) {
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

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
    <PredictionContext.Provider value={{ prediction, frozen, frozenCasas, loading, error, unavailable, predict: () => void predict() }}>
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
      {prediction.topFeatures.length > 0 ? (
        <div>
          <p className="lbl mm__sub">Factores del modelo</p>
          <ShapBarsChart
            compact
            topFeatures={prediction.topFeatures}
            featureContributions={prediction.featureContributions}
            redName={redName}
            blueName={blueName}
          />
        </div>
      ) : null}
      {prediction.methodPrediction ? (
        <div>
          <p className="lbl mm__sub">¿Cómo acaba?</p>
          <MethodBars compact method={prediction.methodPrediction} lowConfidence={lowConfidence} />
        </div>
      ) : null}
    </ProOnly>
  );
}

/**
 * Whether the model's answer takes the focus: only when /api/predict's answer
 * has just arrived (the button that had it goes away), never for a forecast
 * frozen before the night, which is drawn on the first render.
 */
export function shouldFocusAnswer({
  hadLive,
  live,
  frozen,
}: {
  hadLive: boolean;
  live: ModelReading | null;
  frozen: FrozenModel | null;
}): boolean {
  return frozen == null && live != null && !hadLive;
}

/**
 * The face-off's centre panel of an upcoming bout with a line (final/pelea.html
 * `.panel.mm[data-var=futura]`): «Favorito de las casas» and the red
 * «Predecir con el modelo»; once it answers, the model's own bar.
 */
export function ModelPanel({ redName, blueName, market }: { redName: string; blueName: string; market: MarketFavorite }) {
  const { prediction: live, frozen, frozenCasas, loading, error, unavailable, predict } = usePrediction();
  // [prox-1] The frozen forecast wins: it is THE forecast, said before the night.
  const prediction: ModelReading | null = frozen ?? live;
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
    if (shouldFocusAnswer({ hadLive: hadLive.current, live, frozen })) result.current?.focus();
    hadLive.current = live != null;
  }, [live, frozen]);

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

/** The band under the face-off: the long reading and «Ver desglose completo» (6.5). */
export function MarketModelComparison({
  redFighterId,
  blueFighterId,
  redName,
  blueName,
  market,
  forecastUnreadable = false,
}: {
  redFighterId: number;
  blueFighterId: number;
  redName: string;
  blueName: string;
  market: MarketFavorite;
  /** The read of fight_forecasts failed: whether one is stored is unknown, so it is not stated. */
  forecastUnreadable?: boolean;
}) {
  const { prediction: live, frozen, frozenCasas } = usePrediction();
  const prediction: ModelReading | null = frozen ?? live;
  const frozenAt = frozen ? formatFrozenAt(frozen.frozenAt) : null;
  const { market: against, against: kind } = comparedWith(frozen, frozenCasas, market);
  const favoriteName = market.favorite === "red" ? redName : blueName;
  const favoritePct = Math.round((market.favorite === "red" ? market.redImplied : market.blueImplied) * 100);
  return (
    <section className="band band--2" id="prediccion" aria-labelledby="pr-t">
      <div className="wrap">
        <Rotulo
          id="pr-t"
          title="Casas y modelo"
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
            ) : (
              <>
                <b>Antes del combate</b> · las cuotas de hoy
              </>
            )
          }
        />
        <div className="mm">
          {prediction ? (
            <PredictionBreakdown prediction={prediction} market={against} redName={redName} blueName={blueName} />
          ) : (
            // [prox-1] Not empty: the odds of today in words (their bar is in
            // the face-off) and, honestly, that the model's is not stored yet.
            <>
              <p className="mm__p">
                {favoritePct === 50 ? (
                  // Even odds: no favourite (marketFavorite says «red» on a tie).
                  <>
                    Las casas los dan a la par: <b>50 %</b> cada uno (sin su margen).
                  </>
                ) : (
                  <>
                    Las casas dan hoy de favorito a <b>{favoriteName}</b>, con un <b>{favoritePct} %</b> (sin su margen).
                  </>
                )}
              </p>
              {forecastUnreadable ? (
                <p className="mm__note">
                  La predicción guardada no se puede leer ahora. Si quieres ver la del modelo, pulsa{" "}
                  <b>Predecir con el modelo</b> en el cara a cara y aquí saldrá si coincide con las casas y por qué.
                </p>
              ) : (
                <p className="mm__note">
                  De este combate aún no se ha guardado la predicción del modelo: se guarda antes de cada velada. Si
                  quieres verla ya, pulsa <b>Predecir con el modelo</b> en el cara a cara y aquí saldrá si coincide con
                  las casas y por qué.
                </p>
              )}
            </>
          )}
          <div>
            <Link className="mm__more" href={`/enfrentamiento?red=${redFighterId}&blue=${blueFighterId}`}>
              Ver desglose completo
              <ArrowIcon />
            </Link>
          </div>
        </div>
      </div>
    </section>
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
 * forecast frozen before the night: «Casas y modelo» as they were stored, each
 * bar with its own label, the verdict and who called it. It takes the place of
 * the odds line at the bottom (FightOddsLine), which would say the odds twice.
 */
export function FrozenForecastBand({
  redName,
  blueName,
  redFighterId,
  blueFighterId,
  model,
  casas,
  closing = null,
  winner,
}: {
  redName: string;
  blueName: string;
  redFighterId: number;
  blueFighterId: number;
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
  return (
    <section className="band band--2" id="prediccion" aria-labelledby="pr-t">
      <div className="wrap">
        <Rotulo
          id="pr-t"
          title="Casas y modelo"
          meta={
            <>
              <b>Guardada antes del combate</b>
              {frozenAt ? ` · ${frozenAt} (hora de España)` : ""}
            </>
          }
        />
        <div className="mm">
          {/* [pro] the model's exact figure; whether it called it stays free (below). */}
          <div className="pred">
            <div className="pred__h">
              <span className="lbl">Predicción del modelo</span>
              <span className="lbl">{model.lowConfidence ? "baja confianza" : "guardada antes del combate"}</span>
            </div>
            <ProOnly>
              <SplitBar
                red={modelShare(model)}
                label={(r, b) => `El modelo da a ${redName} un ${r} % y a ${blueName} un ${b} %`}
              />
            </ProOnly>
          </div>
          {market ? (
            <CasasPred
              redImplied={market.redImplied}
              redName={redName}
              blueName={blueName}
              aside={casas ? "al guardarla · sin margen" : "cuotas de cierre · sin margen"}
            />
          ) : null}
          <div>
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
          </div>
          {!model.lowConfidence ? (
            <PredictionBreakdown prediction={model} market={marketForBreakdown} redName={redName} blueName={blueName} />
          ) : null}
          <div>
            <Link className="mm__more" href={`/enfrentamiento?red=${redFighterId}&blue=${blueFighterId}`}>
              Ver desglose completo
              <ArrowIcon />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
