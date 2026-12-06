import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { ModelForecast } from "@/lib/model-tally";

// [la-noche] The model's forecasts of one event, frozen in fight_forecasts
// (source = 'model', migration 035) before the night, for «La noche» on
// /en-vivo (lib/model-tally.ts counts them against the results).
//
// The table is immutable by design (scripts/congelar_pronosticos.py inserts
// with ON CONFLICT DO NOTHING), so 5 minutes of cache cost nothing and spare
// the base one query per visitor and per 20 s refresh during the night. The
// cached function THROWS on a failure, so a failure is never kept (the lesson
// of getFighterBody, event-form.cache.test.ts); the wrapper turns it into
// null, never [] — [] is «read fine, nothing frozen», the only case where
// «La noche» may say the model's pick is not stored yet.
//
// 🪤 Not getEventDetail / getFightDetail: their 60 s caches are not touched.

type Row = { fight_id: number; red_fighter_id: number; blue_fighter_id: number; p_red: string | number };

const getModelForecastsCached = unstable_cache(
  async (eventId: number): Promise<ModelForecast[]> => {
    const rows = await sql<Row>(
      `SELECT ff.fight_id, ff.red_fighter_id, ff.blue_fighter_id, ff.p_red
       FROM fight_forecasts ff
       JOIN fights f ON f.id = ff.fight_id
       WHERE f.event_id = $1 AND ff.source = 'model'`,
      [eventId],
    );
    const out: ModelForecast[] = [];
    for (const r of rows) {
      // pg returns NUMERIC as a string.
      const pRed = Number(r.p_red);
      if (!Number.isFinite(pRed) || pRed < 0 || pRed > 1) continue;
      out.push({ fightId: r.fight_id, redId: r.red_fighter_id, blueId: r.blue_fighter_id, pRed });
    }
    return out;
  },
  ["model-forecasts"],
  { revalidate: 300, tags: ["model-forecasts"] },
);

/**
 * The model's frozen forecasts of the event: [] when none was frozen. Never
 * throws: a failure is null (the band draws without the model and says nothing about it).
 */
export async function getModelForecasts(eventId: number): Promise<ModelForecast[] | null> {
  try {
    return await getModelForecastsCached(eventId);
  } catch (error) {
    console.error(`getModelForecasts(${eventId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}
