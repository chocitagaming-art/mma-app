import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { MainFightRaw, OfficialStatRow } from "@/lib/event-figures";

// «El estelar, en cifras» (t1/estelar-cifras): the main event's figures for a
// past event's header, in ONE trip (one connection of the pool of 3):
//   · fight_stats, the official record (UFCStats), one row per fighter;
//   · the LAST sample of live_fight_stat_samples, for the days before the
//     official record arrives;
//   · fight_scorecards, the judges' cards.
// 🪤 Never live_fight_stats: prune_live_fight_stats (mma-ingesta) empties it
// 48 h after the event, and the block would vanish on Monday.
// Kept apart from getEventDetail on purpose: that one is cached 60 s and must
// stay so (CLAUDE.md §6).
export const MAIN_FIGHT_FIGURES_SQL = `select
  (select coalesce(json_agg(json_build_object(
      'fighter_id', s.fighter_id,
      'sig_strikes_landed', s.sig_strikes_landed,
      'sig_strikes_attempted', s.sig_strikes_attempted,
      'takedowns_landed', s.takedowns_landed,
      'takedowns_attempted', s.takedowns_attempted,
      'control_time_seconds', s.control_time_seconds,
      'knockdowns', s.knockdowns,
      'sig_str_head_landed', s.sig_str_head_landed,
      'sig_str_body_landed', s.sig_str_body_landed,
      'sig_str_leg_landed', s.sig_str_leg_landed
    ) order by s.id), '[]'::json)
   from fight_stats s
   where s.fight_id = $1) as official,
  (select x.stats
   from live_fight_stat_samples x
   where x.fight_id = $1
   order by x.sampled_at desc
   limit 1) as sample,
  (select coalesce(json_agg(json_build_object(
      'judge_name', c.judge_name,
      'red_score', c.red_score,
      'blue_score', c.blue_score
    ) order by c.id), '[]'::json)
   from fight_scorecards c
   where c.fight_id = $1) as cards`;

type Row = {
  official: OfficialStatRow[] | null;
  sample: unknown;
  cards: { judge_name: string; red_score: number; blue_score: number }[] | null;
};

const EMPTY: MainFightRaw = { official: [], sample: null, scorecards: [] };

async function getMainFightFiguresUncached(fightId: number): Promise<MainFightRaw> {
  const rows = await sql<Row>(MAIN_FIGHT_FIGURES_SQL, [fightId]);
  const row = rows[0];
  if (!row) return EMPTY;
  return {
    official: row.official ?? [],
    sample: row.sample ?? null,
    scorecards: (row.cards ?? []).map((c) => ({
      judgeName: c.judge_name,
      redScore: c.red_score,
      blueScore: c.blue_score,
    })),
  };
}

// 🪤 The failure is caught OUTSIDE unstable_cache, as getEventForm does: a
// passing failure must not be kept for the whole TTL. 5 min, like the form:
// the official record and the cards land days after the event.
const getMainFightFiguresCached = unstable_cache(
  (fightId: number) => getMainFightFiguresUncached(fightId),
  ["main-fight-figures"],
  { revalidate: 300, tags: ["events"] },
);

/**
 * The main event's raw figures. DEGRADES to empty on any error (like
 * getFightGripStats): the page resolves its queries in a Promise.all against a
 * pool of 3 connections, and a promise that rejects takes the page down.
 */
export async function getMainFightFigures(fightId: number): Promise<MainFightRaw> {
  try {
    return await getMainFightFiguresCached(fightId);
  } catch (error) {
    console.error(`getMainFightFigures(${fightId}) degraded to empty:`, (error as { message?: string }).message);
    return EMPTY;
  }
}
