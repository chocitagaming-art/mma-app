import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { ForecastRow } from "@/lib/frozen-forecast";

// [prox-1] The forecast of ONE fight frozen before the night (fight_forecasts,
// migration 035): the model's and the odds' rows, for «Casas y modelo» on
// /fights/[id] (lib/frozen-forecast.ts turns them into today's corners).
//
// Same cache rules as lib/queries/model-forecasts.ts: the table is immutable
// (inserted with ON CONFLICT DO NOTHING), so 5 minutes cost nothing; the cached
// function THROWS on a failure so a failure is never kept, and the wrapper
// turns it into null (the page then draws as if nothing were frozen).
//
// 🪤 Not getFightDetail: its 60 s cache is not touched.

const getFightForecastRowsCached = unstable_cache(
  async (fightId: number): Promise<ForecastRow[]> => {
    const rows = await sql<ForecastRow>(
      `SELECT source, red_fighter_id, blue_fighter_id, p_red, detail, frozen_at
       FROM fight_forecasts
       WHERE fight_id = $1 AND source IN ('model', 'casas')`,
      [fightId],
    );
    // The cache keeps JSON: the TIMESTAMPTZ goes as an ISO string from the start.
    return rows.map((r) => ({
      ...r,
      frozen_at: r.frozen_at instanceof Date ? r.frozen_at.toISOString() : String(r.frozen_at),
    }));
  },
  ["fight-forecast"],
  { revalidate: 300, tags: ["model-forecasts"] },
);

/** The frozen rows of the fight ([] = nothing frozen). Never throws: a failure is null. */
export async function getFightForecastRows(fightId: number): Promise<ForecastRow[] | null> {
  try {
    return await getFightForecastRowsCached(fightId);
  } catch (error) {
    console.error(`getFightForecastRows(${fightId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}
