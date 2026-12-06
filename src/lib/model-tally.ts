import type { LiveRow } from "@/lib/live-view-types";

// [la-noche] How many fights the MODEL called right, from its forecast frozen
// in fight_forecasts (source = 'model', migration 035) before the night.
// Pure and type-only imports: the rows of /en-vivo's view and the frozen
// forecasts in, the count out (lib/queries/model-forecasts.ts reads them).
//
// The rules are the frozen table's and the ingesta's measurement
// (scripts/congelar_pronosticos.py, «medir»):
// - p = 0.5 is «a la par»: never a hit nor a miss (as an even line for the
//   bookmakers' favourite, favoriteTally);
// - the corners are compared with today's: swapped since the freeze → 1 - p;
//   another pair under the same fight id → the forecast is discarded;
// - a draw, a no contest or no result yet is not counted.

/** One frozen forecast of the model: the probability that `redId` beats `blueId`. */
export type ModelForecast = { fightId: number; redId: number; blueId: number; pRed: number };

export type ModelTally = {
  /** Decided fights (red or blue won) where the model's pick won. */
  ok: number;
  /** Decided fights with a usable forecast that is not «a la par». */
  n: number;
  /** Fights of the view with a usable forecast (the pair matches), decided or not. */
  kept: number;
  /** Per decided fight counted in `n`: did the model's pick win? */
  hits: Map<number, boolean>;
};

/** p_red for TODAY's red corner, or null when the forecast is for another pair. */
function pRedToday(row: LiveRow, f: ModelForecast): number | null {
  const red = row.bout.red.id;
  const blue = row.bout.blue.id;
  if (red == null || blue == null) return null;
  if (f.redId === red && f.blueId === blue) return f.pRed;
  if (f.redId === blue && f.blueId === red) return 1 - f.pRed;
  return null;
}

export function modelTally(rows: LiveRow[], forecasts: readonly ModelForecast[]): ModelTally {
  const byFight = new Map(forecasts.map((f) => [f.fightId, f]));
  const hits = new Map<number, boolean>();
  let kept = 0;
  for (const row of rows) {
    const f = byFight.get(row.bout.fightId);
    const p = f ? pRedToday(row, f) : null;
    if (p == null) continue;
    kept += 1;
    if (p === 0.5 || (row.outcome !== "red" && row.outcome !== "blue")) continue;
    hits.set(row.bout.fightId, (p > 0.5 ? "red" : "blue") === row.outcome);
  }
  const ok = [...hits.values()].filter(Boolean).length;
  return { ok, n: hits.size, kept, hits };
}
