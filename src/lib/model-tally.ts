import type { BoutOutcome } from "@/lib/fight-result";

// [la-noche] How many fights the MODEL called right, from its forecast frozen
// in fight_forecasts (source = 'model', migration 035) before the night.
// Pure and type-only imports: the rows of /en-vivo's view and the frozen
// forecasts in, the count out (lib/queries/model-forecasts.ts reads them).
//
// The rules are the ingesta's measurement (scripts/congelar_pronosticos.py,
// «medir»: reconcile() and score()):
// - the corners are compared with today's: swapped since the freeze → 1 - p;
// - another pair under the same fight id → the ids were shuffled inside the
//   event: if exactly ONE other fight of the night has that pair (in either
//   order), the forecast moves there («pareja barajada»); else it is dropped.
//   A forecast that fits its own fight wins over one moved onto it (the
//   ingesta keeps the first; here the direct one, so the order never matters);
// - p = 0.5 is «a la par»: it counts in n but is never a hit;
// - a draw, a no contest or no result yet is not counted.
// Cancelled fights are not in the view, so a forecast whose pair is only
// there is dropped, as reconcile() does.

/** One frozen forecast of the model: the probability that `redId` beats `blueId`. */
export type ModelForecast = { fightId: number; redId: number; blueId: number; pRed: number };

export type ModelTally = {
  /** Decided fights (red or blue won) where the model's pick won. */
  ok: number;
  /** Decided fights with a usable forecast, «a la par» included (never a hit). */
  n: number;
  /** Fights of the view with a usable forecast (its pair is on the card), decided or not. */
  kept: number;
  /** Per decided fight counted in `n`: did the model's pick win? null = «a la par». */
  hits: Map<number, boolean | null>;
};

/**
 * What the count reads of a row: its fight, today's corners and its outcome.
 * /en-vivo's LiveRow fits it as is; /eventos/[id] builds it from the card
 * (lib/forecasts.ts), so both count with the same rules.
 */
export type TallyRow = {
  bout: { fightId: number; red: { id: number | null }; blue: { id: number | null } };
  outcome: BoutOutcome | null;
};

/** p_red for TODAY's red corner of `row`, or null when the forecast is for another pair. */
function pRedToday(row: TallyRow, f: ModelForecast): number | null {
  const red = row.bout.red.id;
  const blue = row.bout.blue.id;
  if (red == null || blue == null) return null;
  if (f.redId === red && f.blueId === blue) return f.pRed;
  if (f.redId === blue && f.blueId === red) return 1 - f.pRed;
  return null;
}

/**
 * fight id → the forecast that lands on it and its p for TODAY's red corner,
 * after the reconciliation above (swapped corners, «pareja barajada», direct
 * fits first). A forecast that fits no fight of `rows` is left out. The fight
 * page (lib/queries/fight-forecast.ts) uses it to find which frozen row is its
 * own, so it agrees with the event and the history.
 */
export function alignForecastRows<F extends Omit<ModelForecast, "pRed">>(
  rows: readonly TallyRow[],
  forecasts: readonly F[],
  pRedOf: (f: F) => number,
): Map<number, { forecast: F; p: number }> {
  const rowById = new Map(rows.map((r) => [r.bout.fightId, r]));
  // fight id → the forecast for today's red corner. Direct fits first, then the moved ones.
  const byFight = new Map<number, { forecast: F; p: number }>();
  const moved: F[] = [];
  for (const f of forecasts) {
    const own = rowById.get(f.fightId);
    const p = own ? pRedToday(own, { ...f, pRed: pRedOf(f) }) : null;
    if (p == null) moved.push(f);
    else if (!byFight.has(f.fightId)) byFight.set(f.fightId, { forecast: f, p });
  }
  for (const f of moved) {
    const fits = rows.flatMap((r) => {
      const p = pRedToday(r, { ...f, pRed: pRedOf(f) });
      return p == null ? [] : [{ id: r.bout.fightId, p }];
    });
    if (fits.length === 1 && !byFight.has(fits[0].id)) byFight.set(fits[0].id, { forecast: f, p: fits[0].p });
  }
  return byFight;
}

/** fight id → p for TODAY's red corner (alignForecastRows). Shared by the count and by the event's block. */
export function alignForecasts(rows: readonly TallyRow[], forecasts: readonly ModelForecast[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const [id, { p }] of alignForecastRows(rows, forecasts, (f) => f.pRed)) out.set(id, p);
  return out;
}

export function modelTally(rows: readonly TallyRow[], forecasts: readonly ModelForecast[]): ModelTally {
  const pByFight = alignForecasts(rows, forecasts);
  const hits = new Map<number, boolean | null>();
  for (const row of rows) {
    const p = pByFight.get(row.bout.fightId);
    if (p == null || (row.outcome !== "red" && row.outcome !== "blue")) continue;
    hits.set(row.bout.fightId, p === 0.5 ? null : (p > 0.5 ? "red" : "blue") === row.outcome);
  }
  const ok = [...hits.values()].filter((h) => h === true).length;
  return { ok, n: hits.size, kept: pByFight.size, hits };
}
