import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { SplitBar } from "@/components/broadcast/split-bar";
import { ComoCalculamos } from "@/components/como-calculamos";
import { HowItEnds, WhatWeighed } from "@/components/forecast/forecast-board";
import { PREDICT_WAKING_NOTE } from "@/components/market-model-comparison";
import { ProOnly } from "@/components/pro-only";
import { formatModelDate, formatWeightClass } from "@/lib/format";
import { LOW_CONFIDENCE_NOTE } from "@/lib/low-confidence";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import type { PredictionResponse } from "@/lib/prediction";

import { CornerSignals } from "./corner-cards";
import { METHOD_ACCURACY_LABEL, MODEL_ACCURACY_LABEL } from "./helpers";

// /enfrentamiento's prediction band (s22, tanda 4; final/enfrentamiento.html §3
// «Predicción del modelo»): the red button, its waiting and failure notes, and
// once /api/predict answers, ONE red/blue bar (the system's SplitBar, the same
// as the fight page) and the breakdown in `.predx` boxes: method, factors,
// signals per corner and the explanation (7.11-7.18). Until 29-nov it was
// shadcn cards with one bar per corner.

type PredictionSectionProps = {
  loading: boolean;
  /**
   * [pred-1] The wait has lasted a few seconds (useWaitedLong, the same timer
   * as the fight page): the note «Despertando el modelo…» joins the bars.
   */
  waking?: boolean;
  unavailable: boolean;
  error: string | null;
  prediction: PredictionResponse | null;
  favorite: "red" | "blue" | null;
  showPrediction: boolean;
  handlePredict: () => void;
  // Divisiones distintas entre esquinas: el enfrentamiento es hipotético y la
  // predicción debe avisarlo (dueño, 11-jul).
  hypothetical?: boolean;
  /**
   * [d-19] The Pro switch (lib/pro.ts), as on the fight page: on, the exact
   * figure and the «why» (factors, method, explanation) go behind <ProOnly>;
   * who the model picks and the confidence stay free. Off: no change at all.
   */
  proEnabled?: boolean;
};

function pct(value: number): string {
  return `${Math.round(value * 100)} %`;
}

export function PredictionSection({
  loading,
  waking = false,
  unavailable,
  error,
  prediction,
  favorite,
  showPrediction,
  handlePredict,
  hypothetical = false,
  proEnabled = PRO_GATE_ENABLED,
}: PredictionSectionProps) {
  const shown = showPrediction && prediction ? prediction : null;
  const red = shown?.fighters.red.name ?? "";
  const blue = shown?.fighters.blue.name ?? "";
  const total = shown ? shown.redProbability + shown.blueProbability : 0;
  const redShare = shown && total > 0 ? shown.redProbability / total : 0.5;
  const favoriteName = favorite === "red" ? red : favorite === "blue" ? blue : null;

  return (
    <div className="pr">
      <Rotulo
        id="pr-t"
        title="Predicción del modelo"
        meta={
          shown?.modelTrainedAt ? (
            <>
              <b>Modelo entrenado el {formatModelDate(shown.modelTrainedAt)}</b> · precisión{" "}
              {MODEL_ACCURACY_LABEL}
            </>
          ) : (
            <>
              <b>Precisión {MODEL_ACCURACY_LABEL}</b> · una estimación con incertidumbre
            </>
          )
        }
      />

      <div className="pr__go">
        <p className="mm__p">
          ¿Quién gana? El modelo acierta <b>{MODEL_ACCURACY_LABEL}</b> de las peleas en sus pruebas: es una
          estimación, no una certeza. Da probabilidades por esquina, los factores que más pesan y una
          explicación en español.
        </p>
        <div className="mm__go">
          <button
            type="button"
            className="btn btn--go"
            onClick={() => {
              if (!loading) handlePredict();
            }}
            // aria-disabled, not disabled: a disabled button drops the focus.
            aria-disabled={loading || undefined}
            data-busy={loading ? "" : undefined}
          >
            {loading ? "Prediciendo…" : unavailable ? "Reintentar" : "Predecir resultado"}
            <ArrowIcon />
          </button>
          <ComoCalculamos />
        </div>
        {loading ? (
          <p className="pr__wait" role="status">
            <span className="bars3" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {waking ? <span>{PREDICT_WAKING_NOTE}</span> : null}
          </p>
        ) : null}
        {unavailable ? (
          <p role="status" className="mm__note">
            <b>Predicción no disponible por ahora.</b> El servicio de predicción está fuera de línea
            temporalmente. Vuelve a intentarlo más tarde.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mm__note">
            {error}
          </p>
        ) : null}
      </div>

      {shown ? (
        <div className="pr__res">
          {hypothetical ? (
            <p className="mm__note">
              <b>Enfrentamiento hipotético.</b> Los dos compiten en divisiones distintas, así que esta pelea no
              se daría en la realidad: la predicción es solo un ejercicio estadístico.
            </p>
          ) : null}
          {shown.lowConfidence ? (
            // 7.14: a debutant or a thin history. Neutral, not amber: it is
            // information, not an action (DESIGN.md).
            <p className="mm__note pr__low">
              <span className="plate plate--dim">Baja confianza · datos insuficientes</span>
              <span>
                <b>Estimación de referencia.</b> {LOW_CONFIDENCE_NOTE}
              </span>
            </p>
          ) : (
            <p className="mm__note">
              <b>Precisión del modelo {MODEL_ACCURACY_LABEL}.</b> Estas probabilidades son una estimación con
              incertidumbre, no una certeza: en MMA hasta un favorito claro puede caer.
            </p>
          )}

          {/* Never faded on low confidence: a fade dimmed the white figures
              under 3:1 in the light theme. The «Baja confianza» plate says it. */}
          <div className="pred">
            <div className="pred__h">
              <span className="lbl">Probabilidad de victoria</span>
              {shown.context.weightClass ? (
                <span className="lbl">{formatWeightClass(shown.context.weightClass)}</span>
              ) : null}
            </div>
            {/* [d-19] [pro] the model's exact figure (as on the fight page). */}
            <ProOnly enabled={proEnabled}>
              <SplitBar red={redShare} label={(r, b) => `El modelo da a ${red} un ${r} % y a ${blue} un ${b} %`} />
              <div className="pr__names" aria-hidden="true">
                <span>{red}</span>
                <span>{blue}</span>
              </div>
            </ProOnly>
          </div>
          {!shown.lowConfidence && favoriteName ? (
            <p className="pr__fav">
              <span className={favorite === "red" ? "plate plate--tally" : "plate plate--blue"}>
                Favorito del modelo
              </span>
              <b>{favoriteName}</b>
            </p>
          ) : null}

          {/* [d-19] [pro] the «why»: method, factors and the explanation. The
              signals per corner are each fighter's own record: free. */}
          <div className="predx">
            <ProOnly enabled={proEnabled}>
              {shown.methodPrediction ? (
                <div className="predx__b">
                  {/* [pc-pronostico] three plates, the fight page's piece (no MethodBars). */}
                  <HowItEnds
                    method={shown.methodPrediction}
                    note={
                      <>
                        Probabilidad de cada final, gane quien gane. Base histórica UFC: decisión ~50 %, KO/TKO ~31 %,
                        sumisión ~19 %. El método es lo más difícil de anticipar: el modelo acierta la etiqueta exacta{" "}
                        {METHOD_ACCURACY_LABEL} de las veces. Léelo como tendencia.
                      </>
                    }
                  />
                </div>
              ) : null}

              <div className="predx__b">
                {/* [pc-pronostico] in plain words, the fight page's piece (no ShapBarsChart). */}
                <WhatWeighed features={shown.topFeatures} redName={red} blueName={blue} />
                <p className="predx__note">
                  En conjunto:{" "}
                  <b>
                    {redShare >= 0.5 ? `${pct(shown.redProbability)} ${red}` : `${pct(shown.blueProbability)} ${blue}`}
                  </b>{" "}
                  · {redShare >= 0.5 ? `${pct(shown.blueProbability)} ${blue}` : `${pct(shown.redProbability)} ${red}`}
                </p>
              </div>

            </ProOnly>

            {shown.context.redHistory && shown.context.blueHistory ? (
              <div className="predx__b">
                <h3 className="sub">Señales por esquina</h3>
                <p>
                  Lo de cada uno, no la diferencia entre los dos. «Calidad del rival» es el % medio de victorias
                  de sus rivales.
                </p>
                <div className="sig">
                  <CornerSignals corner="red" name={red} history={shown.context.redHistory} />
                  <CornerSignals corner="blue" name={blue} history={shown.context.blueHistory} />
                </div>
                {shown.context.matchupDate ? (
                  <p className="predx__note">
                    Señales calculadas a fecha de {formatModelDate(shown.context.matchupDate)}.
                  </p>
                ) : null}
              </div>
            ) : null}

            <ProOnly enabled={proEnabled}>
              <div className="predx__b">
                <h3 className="sub">Explicación</h3>
                <p className="expl">{shown.explanation}</p>
              </div>
            </ProOnly>
          </div>
        </div>
      ) : null}
    </div>
  );
}
