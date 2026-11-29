"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { CasasPred, SplitBar } from "@/components/broadcast/split-bar";
import { MethodBars } from "@/components/matchup/method-bars";
import { ShapBarsChart } from "@/components/matchup/shap-bars";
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

export function FightPredictionProvider({ fightId, redFighterId, blueFighterId, children }: PredictionIds & { children?: ReactNode }) {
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
    <PredictionContext.Provider value={{ prediction, loading, error, unavailable, predict: () => void predict() }}>
      {children}
    </PredictionContext.Provider>
  );
}

function modelShare(prediction: PredictionResponse): number {
  const total = prediction.redProbability + prediction.blueProbability;
  return total > 0 ? prediction.redProbability / total : 0.5;
}

/** What the model said, in the face-off: its bar and the verdict (6.4, 6.6). */
export function PredictionOutcome({
  prediction,
  market,
  redName,
  blueName,
}: {
  prediction: PredictionResponse;
  market: MarketFavorite;
  redName: string;
  blueName: string;
}) {
  const comparison = compareModelVsMarket(
    { redImplied: market.redImplied, blueImplied: market.blueImplied },
    { redProbability: prediction.redProbability, blueProbability: prediction.blueProbability },
  );
  return (
    <>
      <SplitBar
        red={modelShare(prediction)}
        label={(r, b) => `El modelo da a ${redName} un ${r} % y a ${blueName} un ${b} %`}
      />
      <p className="mm__p">
        {prediction.lowConfidence ? (
          // 6.6: a debutant. No verdict against the odds on a figure it does not trust.
          <b>Baja confianza · datos insuficientes.</b>
        ) : (
          <b>{comparison.agree ? "Modelo y casas coinciden." : "El modelo discrepa de las casas."}</b>
        )}
      </p>
    </>
  );
}

/** The long reading, in the band under the face-off (6.4-6.6). */
export function PredictionBreakdown({
  prediction,
  market,
  redName,
  blueName,
}: {
  prediction: PredictionResponse;
  market: MarketFavorite;
  redName: string;
  blueName: string;
}) {
  const comparison = compareModelVsMarket(
    { redImplied: market.redImplied, blueImplied: market.blueImplied },
    { redProbability: prediction.redProbability, blueProbability: prediction.blueProbability },
  );
  const lowConfidence = prediction.lowConfidence;
  const valueName = comparison.valueCorner === "red" ? redName : blueName;
  const valuePoints = Math.round(comparison.valueEdge * 100);

  if (lowConfidence) {
    return (
      <p className="mm__note">
        {/* «Baja confianza» is already said in the face-off (PredictionOutcome). */}
        {LOW_CONFIDENCE_NOTE} Por eso no se compara con las casas.
      </p>
    );
  }
  return (
    <>
      {/* The verdict is already said in the face-off (PredictionOutcome): said
          again here, a screen reader read it twice (review of 29-nov). */}
      <p className="mm__p">
        {valuePoints >= 1 ? (
          <>
            El modelo da <b>+{valuePoints} puntos</b> a <b>{valueName}</b> frente a las casas.
          </>
        ) : (
          "La diferencia con las casas es de menos de 1 punto."
        )}
      </p>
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
    </>
  );
}

/**
 * The face-off's centre panel of an upcoming bout with a line (final/pelea.html
 * `.panel.mm[data-var=futura]`): «Favorito de las casas» and the red
 * «Predecir con el modelo»; once it answers, the model's own bar.
 */
export function ModelPanel({ redName, blueName, market }: { redName: string; blueName: string; market: MarketFavorite }) {
  const { prediction, loading, error, unavailable, predict } = usePrediction();
  const result = useRef<HTMLDivElement>(null);
  const had = useRef(false);

  // Keyboard: the button goes away when the answer arrives, and the focus
  // would fall to <body> (review of 29-nov). It moves to the answer, which a
  // screen reader then reads; that is why there is no aria-live around it.
  useEffect(() => {
    if (prediction && !had.current) result.current?.focus();
    had.current = prediction != null;
  }, [prediction]);

  return (
    <div className="mm mm--panel" data-model-panel>
      <CasasPred redImplied={market.redImplied} redName={redName} blueName={blueName} aside="sin margen" />
      <div className="pred">
        <div className="pred__h">
          <span className="lbl">Predicción del modelo</span>
          {prediction ? (
            <span className="lbl">{prediction.lowConfidence ? "baja confianza" : "con sus historiales UFC"}</span>
          ) : null}
        </div>
        {prediction ? (
          <div ref={result} tabIndex={-1} className="mm__res" data-model-result>
            <PredictionOutcome prediction={prediction} market={market} redName={redName} blueName={blueName} />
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
}: {
  redFighterId: number;
  blueFighterId: number;
  redName: string;
  blueName: string;
  market: MarketFavorite;
}) {
  const { prediction } = usePrediction();
  return (
    <section className="band band--2" id="prediccion" aria-labelledby="pr-t">
      <div className="wrap">
        <Rotulo
          id="pr-t"
          title="Casas y modelo"
          meta={
            <>
              <b>Antes del combate</b> · las cuotas frente a la estimación del modelo
            </>
          }
        />
        <div className="mm">
          {prediction ? (
            <PredictionBreakdown prediction={prediction} market={market} redName={redName} blueName={blueName} />
          ) : (
            <p className="mm__p">
              Pulsa <b>Predecir con el modelo</b> en el cara a cara: aquí sale si coincide con las casas y por qué.
            </p>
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
