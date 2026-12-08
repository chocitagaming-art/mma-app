import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { DirectMatchupFight } from "@/lib/types";

import type { DirectMatchupRow } from "./fighters.types";

// pc-orden · slot 9 of /fights/[id], «Sus peleas entre ellos» (owner, option A,
// 8-dic-2026): every fight of the pair, the same rows as /enfrentamiento's
// direct history (getFighterComparisonDetail), but alone: that one also reads
// both careers' aggregates, which this page does not need.
//
// 🪤 Not getFightDetail: its 60 s cache is not touched. The page only shows
// the OTHER meetings (lib/fight-frame.ts, otherMeetings), which are past
// fights, so 5 minutes cost nothing. The cached function THROWS on a failure
// so a failure is never kept; the wrapper turns it into null («no se sabe»).

const getDirectMatchupsCached = unstable_cache(
  async (aId: number, bId: number): Promise<DirectMatchupFight[]> => {
    const rows = await sql<DirectMatchupRow>(
      `select
        fi.id as fight_id,
        e.name as event_name,
        -- ::text: pg makes a DATE a JS Date at LOCAL midnight. Same cast as getFightDetail.
        e.event_date::text as event_date,
        fi.winner_id,
        fi.method,
        fi.end_round,
        fi.end_time,
        fi.weight_class
      from fights fi
      left join events e on e.id = fi.event_id
      where
        (
          (fi.fighter_red_id = $1 and fi.fighter_blue_id = $2)
          or
          (fi.fighter_red_id = $2 and fi.fighter_blue_id = $1)
        )
        and fi.status is distinct from 'cancelled'
      order by e.event_date desc nulls last, fi.id desc`,
      [aId, bId],
    );
    return rows.map((row) => ({
      fightId: row.fight_id,
      eventName: row.event_name,
      eventDate: row.event_date,
      winnerId: row.winner_id,
      method: row.method,
      endRound: row.end_round,
      endTime: row.end_time,
      weightClass: row.weight_class,
    }));
  },
  ["direct-matchups-by-pair"],
  { revalidate: 300 },
);

/** The pair's fights; null when the read FAILED («no se sabe», not «never met»). */
export async function getDirectMatchups(aId: number, bId: number): Promise<DirectMatchupFight[] | null> {
  try {
    return await getDirectMatchupsCached(aId, bId);
  } catch (error) {
    console.error(`getDirectMatchups(${aId}, ${bId}) degraded to null:`, (error as { message?: string }).message);
    return null;
  }
}
