import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import { parseEventTimestamp } from "@/lib/event-time";
import {
  buildForecastHistory,
  type EventForecasts,
  type ForecastFactor,
  type ForecastHistory,
  type ForecastSource,
  type FrozenForecast,
  type WhyFactor,
  type HistoryEvent,
  type HistoryFight,
  type HistoryForecast,
} from "@/lib/forecasts";
import type { ModelForecast } from "@/lib/model-tally";

/** [t6-4] The model's forecast with its frozen factors (lib/live-why.ts). */
export type ModelForecastWhy = ModelForecast & { why: WhyFactor[] };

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
  /** timestamptz: pg gives a Date (or a text, depending on the driver's parser). */
  frozen_at?: Date | string | null;
};

/** [d-20] frozen_at as an ISO instant; null when absent or unreadable (never a made-up time). */
function frozenAtOf(raw: Date | string | null | undefined): string | null {
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
  if (typeof raw === "string") return parseEventTimestamp(raw)?.toISOString() ?? null;
  return null;
}

const SOURCES: readonly ForecastSource[] = ["ours", "model", "casas"];
/** How many of the model's reasons the block's breakdown shows. */
const MAX_FACTORS = 3;

/** [t6-4] Every usable factor, by weight, with the value the model saw (null when absent). */
function whyOf(raw: unknown, redId: number, blueId: number): WhyFactor[] {
  if (!Array.isArray(raw)) return [];
  const out: WhyFactor[] = [];
  for (const item of raw) {
    if (item == null || typeof item !== "object") continue;
    const { name, direction, contribution, value } = item as Record<string, unknown>;
    if (typeof name !== "string" || typeof contribution !== "number" || !Number.isFinite(contribution)) continue;
    if (direction !== "red" && direction !== "blue") continue;
    out.push({
      name,
      fighterId: direction === "red" ? redId : blueId,
      weight: Math.abs(contribution),
      value: typeof value === "number" && Number.isFinite(value) ? value : null,
    });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/** The block's breakdown: the three that weigh most, without the value (the event page as it was). */
function factorsOf(why: readonly WhyFactor[]): ForecastFactor[] {
  return why.slice(0, MAX_FACTORS).map(({ name, fighterId, weight }) => ({ name, fighterId, weight }));
}

const getEventForecastsCached = unstable_cache(
  async (eventId: number): Promise<EventForecasts> => {
    const rows = await sql<Row>(
      `SELECT ff.fight_id, ff.source, ff.red_fighter_id, ff.blue_fighter_id, ff.p_red, ff.reason,
              ff.detail->'lowConfidence' AS low_confidence,
              ff.detail->'topFeatures' AS top_features,
              -- [d-20] «Guardado el vie 11 dic · 18:00»: when each row was frozen.
              ff.frozen_at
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
      const why = whyOf(r.top_features, r.red_fighter_id, r.blue_fighter_id);
      out[source].push({
        source,
        fightId: r.fight_id,
        redId: r.red_fighter_id,
        blueId: r.blue_fighter_id,
        pRed,
        reason: typeof r.reason === "string" && r.reason.trim() ? r.reason.trim() : null,
        lowConfidence: r.low_confidence === true,
        factors: factorsOf(why),
        frozenAt: frozenAtOf(r.frozen_at),
        // [t6-4] only the model's: the «why» of /en-vivo (the others carry no factors)
        ...(source === "model" ? { why } : {}),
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
export async function getModelForecasts(eventId: number): Promise<ModelForecastWhy[] | null> {
  try {
    const all = await getEventForecastsCached(eventId);
    // [t6-4] with its frozen factors (same 5-min cache, same read): «Por qué el modelo va con X».
    return all.model.map(({ fightId, redId, blueId, pRed, why }) => ({ fightId, redId, blueId, pRed, why: why ?? [] }));
  } catch (error) {
    console.error(`getModelForecasts(${eventId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}

// [p-5] The history band of /eventos/[id]: every event with forecasts frozen,
// measured by lib/forecasts.ts (buildForecastHistory). Two small reads (the
// frozen rows; the non-cancelled fights of their events, with the result).
// 5 minutes of cache: a result written on the night shows within 5 minutes.

type HistoryForecastRow = {
  event_id: number;
  fight_id: number;
  source: string;
  red_fighter_id: number;
  blue_fighter_id: number;
  p_red: string | number;
};
type HistoryFightRow = {
  event_id: number;
  name: string;
  event_date: Date | string | null;
  fight_id: number;
  fighter_red_id: number | null;
  fighter_blue_id: number | null;
  winner_id: number | null;
  method: string | null;
};

const getForecastHistoryCached = unstable_cache(
  async (): Promise<ForecastHistory> => {
    const [frozen, fights] = await Promise.all([
      sql<HistoryForecastRow>(
        `SELECT f.event_id, ff.fight_id, ff.source, ff.red_fighter_id, ff.blue_fighter_id, ff.p_red
         FROM fight_forecasts ff
         JOIN fights f ON f.id = ff.fight_id`,
      ),
      sql<HistoryFightRow>(
        `SELECT e.id AS event_id, e.name, e.event_date, f.id AS fight_id,
                f.fighter_red_id, f.fighter_blue_id, f.winner_id, f.method
         FROM events e
         JOIN fights f ON f.event_id = e.id
         WHERE e.id IN (SELECT f2.event_id FROM fight_forecasts ff2 JOIN fights f2 ON f2.id = ff2.fight_id)
           AND f.status IS DISTINCT FROM 'cancelled'`,
      ),
    ]);
    const forecasts: HistoryForecast[] = [];
    for (const r of frozen) {
      const source = SOURCES.find((s) => s === r.source);
      const pRed = Number(r.p_red);
      if (!source || !Number.isFinite(pRed) || pRed < 0 || pRed > 1) continue;
      forecasts.push({
        source,
        eventId: r.event_id,
        fightId: r.fight_id,
        redId: r.red_fighter_id,
        blueId: r.blue_fighter_id,
        pRed,
      });
    }
    const events = new Map<number, HistoryEvent>();
    const list: HistoryFight[] = [];
    for (const r of fights) {
      const date = r.event_date instanceof Date ? r.event_date.toISOString() : (r.event_date ?? null);
      if (!events.has(r.event_id)) events.set(r.event_id, { eventId: r.event_id, name: r.name, date });
      list.push({
        eventId: r.event_id,
        fightId: r.fight_id,
        redId: r.fighter_red_id,
        blueId: r.fighter_blue_id,
        winnerId: r.winner_id,
        method: r.method,
      });
    }
    return buildForecastHistory([...events.values()], list, forecasts);
  },
  ["forecast-history"],
  { revalidate: 300, tags: ["model-forecasts"] },
);

/** The history of every frozen night. Never throws: a failure is null (no band). */
export async function getForecastHistory(): Promise<ForecastHistory | null> {
  try {
    return await getForecastHistoryCached();
  } catch (error) {
    console.error("getForecastHistory degraded to null:", (error as { message?: string })?.message);
    return null;
  }
}
