import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { ForecastRow } from "@/lib/frozen-forecast";
import { alignForecastRows, type TallyRow } from "@/lib/model-tally";

// [prox-1] The forecast of ONE fight frozen before the night (fight_forecasts,
// migration 035): the model's and the odds' rows, for «Casas y modelo» on
// /fights/[id] (lib/frozen-forecast.ts turns them into today's corners).
//
// Which rows are this fight's: the event's rule (lib/model-tally.ts,
// alignForecastRows), not only the fight id. Review of 7-dic (Codex): a bout
// frozen under one fight id and moved to another inside the night (the ids
// shuffled) was found by the event and the history, by pair, and lost here.
// So the whole event is read (its live fights and its frozen rows) and each
// source keeps the row that lands on THIS fight: its own first, else one whose
// pair is only here. A fight without an event is aligned against itself.
//
// Same cache rules as lib/queries/model-forecasts.ts: the table is immutable
// (inserted with ON CONFLICT DO NOTHING), so 5 minutes cost nothing; the cached
// function THROWS on a failure so a failure is never kept, and the wrapper
// turns it into null (the page then draws as if nothing were frozen).
//
// 🪤 Not getFightDetail: its 60 s cache is not touched.

type FightRow = { id: number; fighter_red_id: number | null; fighter_blue_id: number | null };
type Row = ForecastRow & { fight_id: number };

const SOURCES = ["model", "casas"] as const;

const getFightForecastRowsCached = unstable_cache(
  async (fightId: number): Promise<Row[]> => {
    const [fights, rows] = await Promise.all([
      // The event's live fights (the event's block leaves the cancelled ones out),
      // and this fight itself whatever its state (the page decides about it).
      sql<FightRow>(
        `SELECT f.id, f.fighter_red_id, f.fighter_blue_id
         FROM fights me
         JOIN fights f ON f.id = me.id
           OR (f.event_id = me.event_id AND f.status IS DISTINCT FROM 'cancelled')
         WHERE me.id = $1`,
        [fightId],
      ),
      sql<Row>(
        `SELECT ff.fight_id, ff.source, ff.red_fighter_id, ff.blue_fighter_id, ff.p_red, ff.detail, ff.frozen_at
         FROM fight_forecasts ff
         WHERE ff.source IN ('model', 'casas')
           AND (ff.fight_id = $1
                -- Another fight of the event, only with THIS pair (in either order):
                -- no other row can land here, and the model's detail is ~3 KB a row.
                OR EXISTS (SELECT 1 FROM fights me JOIN fights f ON f.event_id = me.event_id
                           WHERE me.id = $1 AND f.id = ff.fight_id
                             AND LEAST(ff.red_fighter_id, ff.blue_fighter_id) = LEAST(me.fighter_red_id, me.fighter_blue_id)
                             AND GREATEST(ff.red_fighter_id, ff.blue_fighter_id) = GREATEST(me.fighter_red_id, me.fighter_blue_id)))
         ORDER BY ff.fight_id, ff.source`,
        [fightId],
      ),
    ]);
    const tally: TallyRow[] = fights.map((f) => ({
      bout: { fightId: f.id, red: { id: f.fighter_red_id }, blue: { id: f.fighter_blue_id } },
      outcome: null,
    }));
    const out: Row[] = [];
    for (const source of SOURCES) {
      const list = rows
        .filter((r) => r.source === source)
        .map((r) => ({ fightId: r.fight_id, redId: r.red_fighter_id, blueId: r.blue_fighter_id, row: r }));
      const landed = alignForecastRows(tally, list, (f) => Number(f.row.p_red)).get(fightId);
      if (landed) out.push(landed.forecast.row);
    }
    // The cache keeps JSON: the TIMESTAMPTZ goes as an ISO string from the start.
    return out.map((r) => ({
      ...r,
      frozen_at: r.frozen_at instanceof Date ? r.frozen_at.toISOString() : String(r.frozen_at),
    }));
  },
  ["fight-forecast-by-pair"],
  { revalidate: 300, tags: ["model-forecasts"] },
);

/** The frozen rows that land on the fight ([] = nothing frozen). Never throws: a failure is null. */
export async function getFightForecastRows(fightId: number): Promise<ForecastRow[] | null> {
  try {
    return await getFightForecastRowsCached(fightId);
  } catch (error) {
    console.error(`getFightForecastRows(${fightId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}
