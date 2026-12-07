import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { EventForecasts, ForecastFactor, ForecastSource, FrozenForecast } from "@/lib/forecasts";
import type { ModelForecast } from "@/lib/model-tally";

// [la-noche] [p-2] The forecasts of one event frozen in fight_forecasts
// (migration 035) before the night: «La noche» on /en-vivo reads the model's
// (lib/model-tally.ts counts them against the results) and /eventos/[id]
// «Pronósticos de la velada» reads the three sources (lib/forecasts.ts). One
// read of the table for both.
//
// The table is immutable by design (scripts/congelar_pronosticos.py inserts
// with ON CONFLICT DO NOTHING), so 5 minutes of cache cost nothing and spare
// the base one query per visitor and per 20 s refresh during the night. The
// cached function THROWS on a failure, so a failure is never kept (the lesson
// of getFighterBody, event-form.cache.test.ts); the wrappers turn it into
// null, never [] — [] is «read fine, nothing frozen», the only case where
// «La noche» may say the model's pick is not stored yet.
//
// Of `detail` only the two keys the block uses travel: the model's whole
// context (both fighters' histories) is ~3 KB a fight.
//
// 🪤 Not getEventDetail / getFightDetail: their 60 s caches are not touched.

type Row = {
  fight_id: number;
  source: string;
  red_fighter_id: number;
  blue_fighter_id: number;
  p_red: string | number;
  reason?: string | null;
  low_confidence?: unknown;
  top_features?: unknown;
};

const SOURCES: readonly ForecastSource[] = ["ours", "model", "casas"];
/** How many of the model's reasons the block's breakdown shows. */
const MAX_FACTORS = 3;

function factorsOf(raw: unknown, redId: number, blueId: number): ForecastFactor[] {
  if (!Array.isArray(raw)) return [];
  const out: ForecastFactor[] = [];
  for (const item of raw) {
    if (item == null || typeof item !== "object") continue;
    const { name, direction, contribution } = item as Record<string, unknown>;
    if (typeof name !== "string" || typeof contribution !== "number" || !Number.isFinite(contribution)) continue;
    if (direction !== "red" && direction !== "blue") continue;
    out.push({ name, fighterId: direction === "red" ? redId : blueId, weight: Math.abs(contribution) });
  }
  return out.sort((a, b) => b.weight - a.weight).slice(0, MAX_FACTORS);
}

const getEventForecastsCached = unstable_cache(
  async (eventId: number): Promise<EventForecasts> => {
    const rows = await sql<Row>(
      `SELECT ff.fight_id, ff.source, ff.red_fighter_id, ff.blue_fighter_id, ff.p_red, ff.reason,
              ff.detail->'lowConfidence' AS low_confidence,
              ff.detail->'topFeatures' AS top_features
       FROM fight_forecasts ff
       JOIN fights f ON f.id = ff.fight_id
       WHERE f.event_id = $1`,
      [eventId],
    );
    const out: EventForecasts = { ours: [], model: [], casas: [] };
    for (const r of rows) {
      const source = SOURCES.find((s) => s === r.source);
      if (!source) continue;
      // pg returns NUMERIC as a string.
      const pRed = Number(r.p_red);
      if (!Number.isFinite(pRed) || pRed < 0 || pRed > 1) continue;
      out[source].push({
        source,
        fightId: r.fight_id,
        redId: r.red_fighter_id,
        blueId: r.blue_fighter_id,
        pRed,
        reason: typeof r.reason === "string" && r.reason.trim() ? r.reason.trim() : null,
        lowConfidence: r.low_confidence === true,
        factors: factorsOf(r.top_features, r.red_fighter_id, r.blue_fighter_id),
      } satisfies FrozenForecast);
    }
    return out;
  },
  ["event-forecasts"],
  { revalidate: 300, tags: ["model-forecasts"] },
);

/**
 * The event's frozen forecasts by source: three empty lists when none was
 * frozen. Never throws: a failure is null (the event page draws no block).
 */
export async function getEventForecasts(eventId: number): Promise<EventForecasts | null> {
  try {
    return await getEventForecastsCached(eventId);
  } catch (error) {
    console.error(`getEventForecasts(${eventId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}

/**
 * The model's frozen forecasts of the event: [] when none was frozen. Never
 * throws: a failure is null (the band draws without the model and says nothing about it).
 */
export async function getModelForecasts(eventId: number): Promise<ModelForecast[] | null> {
  try {
    const all = await getEventForecastsCached(eventId);
    return all.model.map(({ fightId, redId, blueId, pRed }) => ({ fightId, redId, blueId, pRed }));
  } catch (error) {
    console.error(`getModelForecasts(${eventId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}
