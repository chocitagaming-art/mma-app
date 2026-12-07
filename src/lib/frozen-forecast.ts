import type { MethodPrediction, PredictionFeature } from "@/lib/prediction";

// [prox-1] The forecast of ONE fight frozen before the night in fight_forecasts
// (migration 035, scripts/congelar_pronosticos.py in mma-ingesta): the model's
// (source 'model') and the odds without margin (source 'casas'). Pure: the
// rows in, the forecast for TODAY's corners out (lib/queries/fight-forecast.ts
// reads them). Until 7-dic the fight page never read it, so «Casas y modelo»
// was empty until the reader pressed a button, and a finished fight said «la
// predicción del modelo aún no se guarda» while it was stored.
//
// Corners, the same rule as lib/model-tally.ts and the ingesta's reconcile():
// same pair → as frozen; swapped → 1 - p (and every factor points to the other
// corner); another pair → it is not this fight's forecast, nothing.

export type ForecastRow = {
  /** The fight id it was frozen under (the fight page realigns it by pair). */
  fight_id?: number;
  source: string;
  red_fighter_id: number;
  blue_fighter_id: number;
  p_red: string | number;
  detail: unknown;
  frozen_at: string | Date;
};

/** The model's forecast as frozen, in the shape the prediction pieces draw. */
export type FrozenModel = {
  redProbability: number;
  blueProbability: number;
  lowConfidence: boolean;
  topFeatures: PredictionFeature[];
  methodPrediction: MethodPrediction | null;
  /** The frozen detail has no full SHAP map: the factor bars go without «rest». */
  featureContributions: null;
  modelTrainedAt: string | null;
  /** ISO time of the freeze. */
  frozenAt: string;
};

export type FrozenCasas = {
  redImplied: number;
  blueImplied: number;
  oddsRed: number | null;
  oddsBlue: number | null;
  frozenAt: string;
};

export type FrozenForecast = { model: FrozenModel | null; casas: FrozenCasas | null };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function probability(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return finite(n) && n >= 0 && n <= 1 ? n : null;
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function features(value: unknown, swapped: boolean): PredictionFeature[] {
  if (!Array.isArray(value)) return [];
  const out: PredictionFeature[] = [];
  for (const item of value) {
    const f = record(item);
    if (!f || typeof f.name !== "string" || !finite(f.contribution)) continue;
    if (f.direction !== "red" && f.direction !== "blue") continue;
    const v = f.value === null ? null : finite(f.value) ? f.value : undefined;
    if (v === undefined) continue;
    out.push(
      swapped
        ? {
            name: f.name,
            value: v == null ? null : -v,
            direction: f.direction === "red" ? "blue" : "red",
            contribution: -f.contribution,
          }
        : { name: f.name, value: v, direction: f.direction, contribution: f.contribution },
    );
  }
  return out;
}

function method(value: unknown): MethodPrediction | null {
  const m = record(value);
  const p = record(m?.probabilities);
  if (!m || !p) return null;
  const decision = probability(p.decision);
  const ko = probability(p.ko);
  const submission = probability(p.submission);
  if (decision == null || ko == null || submission == null) return null;
  if (m.predicted !== "decision" && m.predicted !== "ko" && m.predicted !== "submission") return null;
  return {
    probabilities: { decision, ko, submission },
    predicted: m.predicted,
    trainedAt: typeof m.trainedAt === "string" ? m.trainedAt : null,
  };
}

/** The frozen forecast for today's corners, or null when there is none for this pair. */
export function frozenForecastFor(
  rows: readonly ForecastRow[],
  redId: number | null,
  blueId: number | null,
): FrozenForecast | null {
  if (redId == null || blueId == null) return null;
  let model: FrozenModel | null = null;
  let casas: FrozenCasas | null = null;
  for (const row of rows) {
    const same = row.red_fighter_id === redId && row.blue_fighter_id === blueId;
    const swapped = row.red_fighter_id === blueId && row.blue_fighter_id === redId;
    if (!same && !swapped) continue;
    const frozen = probability(row.p_red);
    if (frozen == null) continue;
    const pRed = swapped ? 1 - frozen : frozen;
    const detail = record(row.detail) ?? {};
    if (row.source === "model") {
      model = {
        redProbability: pRed,
        blueProbability: 1 - pRed,
        lowConfidence: detail.lowConfidence === true,
        topFeatures: features(detail.topFeatures, swapped),
        methodPrediction: method(detail.methodPrediction),
        featureContributions: null,
        modelTrainedAt: typeof detail.modelTrainedAt === "string" ? detail.modelTrainedAt : null,
        frozenAt: iso(row.frozen_at),
      };
    } else if (row.source === "casas") {
      const cuotas = record(detail.cuotas);
      const red = finite(cuotas?.red) ? cuotas.red : null;
      const blue = finite(cuotas?.blue) ? cuotas.blue : null;
      casas = {
        redImplied: pRed,
        blueImplied: 1 - pRed,
        oddsRed: swapped ? blue : red,
        oddsBlue: swapped ? red : blue,
        frozenAt: iso(row.frozen_at),
      };
    }
  }
  return model || casas ? { model, casas } : null;
}

/**
 * [pro] What of the frozen model may cross to the browser. The model pieces
 * are client components: whatever the page passes them travels in the RSC
 * payload, even what <ProOnly> does not draw (review of 7-dic, Codex: with the
 * switch on, the HTML hid the figure and the payload carried it, with the
 * factors). Off: the model as it is. On: only what is free (lib/pro.ts): the
 * pick as 1 / 0,5 / 0 (so «Acertó/Falló» reads the same), the confidence tier
 * and when it was stored; no figure, no factors, no method.
 */
export function frozenModelForClient(model: FrozenModel, enabled: boolean): FrozenModel {
  if (!enabled) return model;
  const pick = model.redProbability > model.blueProbability ? 1 : model.redProbability < model.blueProbability ? 0 : 0.5;
  return {
    redProbability: pick,
    blueProbability: 1 - pick,
    lowConfidence: model.lowConfidence,
    topFeatures: [],
    methodPrediction: null,
    featureContributions: null,
    modelTrainedAt: null,
    frozenAt: model.frozenAt,
  };
}

/** Did the pick (the corner over 50 %) win? null = «a la par» or no winner. */
export function forecastHit(pRed: number, winner: "red" | "blue" | null): boolean | null {
  if (winner == null || pRed === 0.5) return null;
  return (pRed > 0.5 ? "red" : "blue") === winner;
}

/** «vie 4 dic, 17:47», in Spain's time; null when the date cannot be read. */
export function formatFrozenAt(value: string): string | null {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("es-ES", {
    timeZone: "Europe/Madrid",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => (parts.find((p) => p.type === type)?.value ?? "").replace(".", "");
  return `${get("weekday")} ${get("day")} ${get("month")}, ${get("hour")}:${get("minute")}`;
}
