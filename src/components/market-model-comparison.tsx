"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { MethodBars } from "@/components/matchup/method-bars";
import { ShapBarsChart } from "@/components/matchup/shap-bars";
import { LOW_CONFIDENCE_NOTE } from "@/lib/low-confidence";
import { compareModelVsMarket, type MarketFavorite } from "@/lib/odds";
import { buildPredictRequestBody } from "@/lib/predict-request";
import type { PredictionResponse } from "@/lib/prediction";

// s22, tanda 4 (final/pelea.html, «futura»): an upcoming fight's odds against
// the model, right under the face-off. Plan rule `rotulo-casas`: the bar from
// the odds says «Favorito de las casas»; «Predicción del modelo» only on the
// figure /api/predict returns. Until 29-nov this was «Mercado vs Modelo» with
// two tiles of «Mercado» / «Modelo» mini-bars.

type MarketModelComparisonProps = {
  // The fight this card belongs to. The model is asked for THIS fight, so the
  // service anchors to its own date and conditions and its result can never
  // leak in, even if the page was opened before the fight and the button is
  // pressed after it.
  fightId: number;
  redFighterId: number;
  blueFighterId: number;
  redName: string;
  blueName: string;
  oddsRed: number;
  oddsBlue: number;
  market: MarketFavorite;
};

/** Red left, blue right, adding up to 100 (the same bar as the fighter page's). */
function SplitBar({ red, label }: { red: number; label: string }) {
  const redPct = Math.round(red * 100);
  const bluePct = 100 - redPct;
  return (
    <div className="pred__bar" role="img" aria-label={label.replace("{r}", `${redPct}`).replace("{b}", `${bluePct}`)}>
      <span className="pred__r" style={{ "--w": `${redPct}%` } as CSSProperties}>
        <b>{redPct} %</b>
      </span>
      <span className="pred__b" style={{ "--w": `${bluePct}%` } as CSSProperties}>
        <b>{bluePct} %</b>
      </span>
    </div>
  );
}

/** What the model said, once /api/predict has answered (functions 6.4-6.6). */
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
  const total = prediction.redProbability + prediction.blueProbability;
  const red = total > 0 ? prediction.redProbability / total : 0.5;
  const lowConfidence = prediction.lowConfidence;
  const valueName = comparison.valueCorner === "red" ? redName : blueName;
  const valuePoints = Math.round(comparison.valueEdge * 100);

  return (
    <>
      <div className="pred">
        <div className="pred__h">
          <span className="lbl">Predicción del modelo</span>
          <span className="lbl">{lowConfidence ? "baja confianza" : "con sus historiales UFC"}</span>
        </div>
        <SplitBar red={red} label={`El modelo da a ${redName} un {r} % y a ${blueName} un {b} %`} />
      </div>
      {lowConfidence ? (
        // 6.6: a debutant. No verdict against the odds on a figure it does not trust.
        <p className="mm__note">
          <b>Baja confianza · datos insuficientes.</b> {LOW_CONFIDENCE_NOTE} Por eso no se compara con las casas.
        </p>
      ) : (
        <>
          <p className="mm__p">
            <b>{comparison.agree ? "Modelo y casas coinciden." : "El modelo discrepa de las casas."}</b>{" "}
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
      )}
    </>
  );
}

export function MarketModelComparison({
  fightId,
  redFighterId,
  blueFighterId,
  redName,
  blueName,
  market,
}: MarketModelComparisonProps) {
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Separate, non-destructive state for a 503 (service down): a calm
  // "unavailable" note instead of a hard error, keeping the odds visible (6.7).
  const [unavailable, setUnavailable] = useState(false);

  async function handleCompare() {
    setLoading(true);
    setError(null);
    setUnavailable(false);

    try {
      // Pure model: only ids (fighters and fight) are sent; the odds never
      // reach the model, only this visual comparison.
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPredictRequestBody(redFighterId, blueFighterId, fightId)),
      });

      // 503 = service not deployed / unreachable.
      if (response.status === 503) {
        setPrediction(null);
        setUnavailable(true);
        return;
      }

      const data = (await response.json()) as PredictionResponse | { error: string };

      if (!response.ok || "error" in data) {
        throw new Error("error" in data ? data.error : "La predicción falló.");
      }

      setPrediction(data);
    } catch (caughtError) {
      setPrediction(null);
      setError(caughtError instanceof Error ? caughtError.message : "La predicción falló.");
    } finally {
      setLoading(false);
    }
  }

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
        <div className="mm" aria-live="polite">
          <div className="pred">
            <div className="pred__h">
              <span className="lbl">Favorito de las casas</span>
              <span className="lbl">sin margen</span>
            </div>
            <SplitBar
              red={market.redImplied}
              label={`Las casas de apuestas dan a ${redName} un {r} % y a ${blueName} un {b} %`}
            />
            <p className="pred__nota">Probabilidad de las cuotas, sin el margen de la casa. Es el mercado, no el modelo.</p>
          </div>

          {prediction ? (
            <PredictionOutcome prediction={prediction} market={market} redName={redName} blueName={blueName} />
          ) : (
            <div className="pred">
              <div className="pred__h">
                <span className="lbl">Predicción del modelo</span>
              </div>
              <div className="mm__go">
                <button
                  type="button"
                  className="btn btn--go"
                  onClick={handleCompare}
                  disabled={loading}
                  data-busy={loading ? "" : undefined}
                >
                  {loading ? "Calculando…" : unavailable ? "Reintentar" : "Predecir con el modelo"}
                  <ArrowIcon />
                </button>
              </div>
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
