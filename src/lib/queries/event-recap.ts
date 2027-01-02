import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { RecapCard, RecapFacts, RecapStatRow } from "@/lib/event-recap";

// «La velada, contada» (crece-3): the official figures and the judges' cards of
// a whole past event, in ONE trip (the pool has 3 connections). Kept apart from
// getEventDetail, which is cached 60 s and must stay so (CLAUDE.md §6).
export const EVENT_RECAP_SQL = `select
  (select coalesce(json_agg(json_build_object(
      'fight_id', s.fight_id,
      'fighter_id', s.fighter_id,
      'sig_strikes_landed', s.sig_strikes_landed,
      'takedowns_landed', s.takedowns_landed,
      'takedowns_attempted', s.takedowns_attempted,
      'control_time_seconds', s.control_time_seconds,
      'knockdowns', s.knockdowns
    ) order by s.id), '[]'::json)
   from fight_stats s
   join fights f on f.id = s.fight_id
   where f.event_id = $1 and f.status is distinct from 'cancelled') as stats,
  (select coalesce(json_agg(json_build_object(
      'fight_id', c.fight_id,
      'red_score', c.red_score,
      'blue_score', c.blue_score
    ) order by c.id), '[]'::json)
   from fight_scorecards c
   join fights f on f.id = c.fight_id
   where f.event_id = $1 and f.status is distinct from 'cancelled') as cards`;

type Row = { stats: RecapStatRow[] | null; cards: RecapCard[] | null };

// 🪤 The failure is caught OUTSIDE unstable_cache (as in main-fight-figures.ts):
// a passing failure must not be kept for the whole TTL.
const getEventRecapFactsCached = unstable_cache(
  async (eventId: number): Promise<RecapFacts> => {
    const [row] = await sql<Row>(EVENT_RECAP_SQL, [eventId]);
    return { stats: row?.stats ?? [], cards: row?.cards ?? [] };
  },
  ["event-recap"],
  { revalidate: 300, tags: ["events"] },
);

/** Never throws: null, and the page goes without its recap. */
export async function getEventRecapFacts(eventId: number): Promise<RecapFacts | null> {
  try {
    return await getEventRecapFactsCached(eventId);
  } catch (error) {
    console.error(`getEventRecapFacts(${eventId}) degraded to null:`, (error as { message?: string } | null)?.message);
    return null;
  }
}
