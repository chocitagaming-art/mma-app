import { featureLabel } from "@/components/matchup/helpers";
import { displayLastName } from "@/lib/fight-headline";
import { confidenceTier, favoriteOf, type ConfidenceTier } from "@/lib/forecasts";
import { buildMethodBars, type MethodKind } from "@/lib/method-prediction";
import type { MethodPrediction, PredictionFeature } from "@/lib/prediction";

// [pc-pronostico] The forecast «tablero» of maqueta A (hueco 3 of the fight
// page): a red|blue bar with the model's needle (white) and the odds' needle
// (grey), the confidence tier, «Lo que más pesó» in plain words and «Cómo
// acaba» in three plates. Pure: the components (components/forecast/
// forecast-board.tsx) only draw what these return.

/** Left offset (0-100 %) of a needle for red's share: red is the left end. */
export function needleX(pRed: number): number {
  const p = Math.min(1, Math.max(0, pRed));
  return (1 - p) * 100;
}

/**
 * The confidence tier of the model's pick (the one of «Pronósticos de la
 * velada», lib/forecasts.ts). null when the Pro switch is on: the figure that
 * crossed to the browser was trimmed to 1 / 0,5 / 0 (frozenModelForClient),
 * and a tier from it would always say «alta».
 */
export function boardTier(
  reading: { redProbability: number; blueProbability: number; lowConfidence: boolean },
  proEnabled: boolean,
): ConfidenceTier | null {
  if (proEnabled) return null;
  const total = reading.redProbability + reading.blueProbability;
  const pRed = total > 0 ? reading.redProbability / total : 0.5;
  return confidenceTier(favoriteOf(pRed).pct, reading.lowConfidence);
}

const one = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

/**
 * One plain sentence for a factor, from the value the model saw (red minus
 * blue). null when the feature has no sentence written, there is no value or
 * the difference rounds to nothing.
 */
export function factorSentence(name: string, value: number | null, redName: string, blueName: string): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  const key = name.replace(/_diff$/u, "");
  const more = value > 0 ? redName : blueName;
  const less = value > 0 ? blueName : redName;
  const n = Math.round(Math.abs(value));
  switch (key) {
    case "age":
      return n >= 1 ? `${less} es ${n === 1 ? "1 año" : `unos ${n} años`} más joven.` : null;
    case "height_cm":
      return n >= 1 ? `${more} le saca ${n} cm de altura.` : null;
    case "reach_cm":
      return n >= 1 ? `${more} le saca ${n} cm de alcance.` : null;
    case "sig_strikes_landed_per_fight":
      return n >= 1 ? `${more} conecta ${n === 1 ? "1 golpe" : `unos ${n} golpes`} más por pelea.` : null;
    case "sig_strikes_absorbed_per_fight":
      return n >= 1 ? `${less} recibe ${n === 1 ? "1 golpe" : `unos ${n} golpes`} menos por pelea.` : null;
    case "takedowns_landed_per_fight": {
      const d = Math.round(Math.abs(value) * 10) / 10;
      return d >= 0.1 ? `${more} mete ${one.format(d)} derribos más por pelea.` : null;
    }
    case "wins_last_5":
      return n >= 1 ? `${more} ha ganado ${n === 1 ? "1 pelea" : `${n} peleas`} más de sus últimas 5.` : null;
    case "total_prior_fights":
      return n >= 1 ? `${more} lleva ${n === 1 ? "1 pelea" : `${n} peleas`} más en la UFC.` : null;
    default:
      return null;
  }
}

export type PlainFactor = {
  name: string;
  label: string;
  side: "red" | "blue";
  /** Last name of the fighter it favours. */
  who: string;
  /** Its pull against the biggest one shown, 0-100 (100 = half the tug bar). */
  pull: number;
  sentence: string | null;
};

/** «Lo que más pesó»: the model's first factors, in plain words. */
export function plainFactors(features: PredictionFeature[], redName: string, blueName: string, max = 3): PlainFactor[] {
  const shown = features.slice(0, max);
  const red = displayLastName(redName) || redName;
  const blue = displayLastName(blueName) || blueName;
  const top = Math.max(0, ...shown.map((x) => Math.abs(x.contribution)));
  return shown.map((x) => {
    const side = x.contribution >= 0 ? "red" : "blue";
    return {
      name: x.name,
      label: featureLabel(x.name),
      side,
      who: side === "red" ? red : blue,
      pull: top > 0 ? Math.round((Math.abs(x.contribution) / top) * 1000) / 10 : 0,
      sentence: factorSentence(x.name, x.value, red, blue),
    };
  });
}

export type HowPlate = { method: MethodKind; label: string; pct: number; top: boolean };

const HOW_LABEL: Record<MethodKind, string> = { ko: "KO", submission: "Sumisión", decision: "Decisión" };

/** «Cómo acaba»: three plates, most likely first. null without a usable method. */
export function howItEnds(method: MethodPrediction | null | undefined): HowPlate[] | null {
  const rows = buildMethodBars(method);
  if (!rows) return null;
  return rows.map((r) => ({
    method: r.method,
    label: HOW_LABEL[r.method],
    pct: Math.round(r.probability * 100),
    top: r.isPredicted,
  }));
}

export type BoardHeadline = { text: string; mark: string | null };

function side(p: number): "red" | "blue" | null {
  return p > 0.5 ? "red" : p < 0.5 ? "blue" : null;
}

/**
 * The titular-frase over the board. The model against the odds is Pro
 * (lib/pro.ts): with the switch on, only the model's pick is said.
 */
export function boardHeadline({
  redName,
  blueName,
  modelRed,
  casasRed,
  winner,
  past,
  lowConfidence,
  proEnabled,
}: {
  redName: string;
  blueName: string;
  /** The model's share for red, or null without a figure. */
  modelRed: number | null;
  casasRed: number | null;
  winner: "red" | "blue" | null;
  past: boolean;
  lowConfidence: boolean;
  proEnabled: boolean;
}): BoardHeadline {
  const name = (c: "red" | "blue") => displayLastName(c === "red" ? redName : blueName) || (c === "red" ? redName : blueName);
  if (modelRed == null) {
    const c = casasRed == null ? null : side(casasRed);
    if (casasRed == null) return { text: "El modelo aún no ha dado su cifra", mark: null };
    return c ? { text: `Las casas ven favorito a ${name(c)}`, mark: name(c) } : { text: "Las casas los dan a la par", mark: null };
  }
  const pick = side(modelRed);
  if (past && winner && pick) {
    return pick === winner
      ? { text: `El modelo lo vio venir: ganó ${name(winner)}`, mark: name(winner) }
      : { text: `El modelo no lo vio venir: ganó ${name(winner)}`, mark: "no" };
  }
  if (lowConfidence) return { text: "El modelo tiene pocos datos para este combate", mark: null };
  if (!pick) return { text: "El modelo los ve a la par", mark: null };
  const casas = casasRed == null ? null : side(casasRed);
  if (proEnabled || !casas) return { text: `El modelo elige a ${name(pick)}`, mark: name(pick) };
  return casas === pick
    ? { text: `El modelo y las casas van con ${name(pick)}`, mark: name(pick) }
    : { text: "El modelo y las casas no se ponen de acuerdo", mark: "no" };
}
