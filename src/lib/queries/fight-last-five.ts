import { unstable_cache } from "next/cache";

import type { FightResult } from "@/components/broadcast/result-mark";
import { sql } from "@/lib/db";
import { fightResultCaseSql } from "@/lib/fight-result";

// [d-19] «Últimas 5» of the fight template (mock-up A, the tape's wide row):
// each corner's last five fights, newest first. The career the fighter page
// shows in its history and its «Últimas diez» (fight-history.ts,
// mergeFightHistories): the UFC (`fights`) and, through ESPN
// (`fight_history_espn`), Bellator, the Contender Series and the regionals,
// each one with its promotion's name (promotion-badge.ts). The ESPN rows the
// UFC already has (±1 day, ESPN's Eastern date) are left out, as in the ficha.
//
// 🪤 NEVER INTO THE FUTURE. `before` is the fight's event date and the cut is
// STRICT (`<`): on a past fight, the five it came in with, not what happened
// after (21 % of fight_history_espn is after the UFC debut). Without a date
// to cut by, a fight page asks nothing (the page passes null and draws no
// row). /enfrentamiento is today's comparison: no cut, only fights fought.

export type LastFiveFight = {
  result: FightResult;
  /** «YYYY-MM-DD», the event's civil date. */
  date: string;
  opponent: string | null;
  opponentId: number | null;
  method: string | null;
  /** «UFC», «Road to UFC», or ESPN's promotion («Contender Series», «LFA»…). */
  promotion: string;
  /** Only a UFC fight has a fight page. */
  fightId: number | null;
};

export type LastFive = { red: LastFiveFight[]; blue: LastFiveFight[] };

type LastFiveRow = {
  fighter_id: number;
  fight_id: number | null;
  event_date: string | null;
  opponent: string | null;
  opponent_id: number | null;
  method: string | null;
  result: FightResult | "scheduled" | null;
  promotion: string | null;
};

// $1 / $2 the corners (either may be NULL: a corner to be named), $3 the cut
// date (NULL = none), $4 the fight being viewed (NULL = none). Rows with no
// date cannot be placed among the last five and are left out.
export const LAST_FIVE_SQL = `WITH ids AS (
       SELECT fid FROM (VALUES ($1::int), ($2::int)) AS v(fid) WHERE fid IS NOT NULL
     ),
     ufc AS (
       SELECT ids.fid AS fighter_id,
              fi.id AS fight_id,
              e.event_date AS d,
              CASE WHEN fi.fighter_red_id = ids.fid
                   THEN COALESCE(blue.name, fi.fighter_blue_name)
                   ELSE COALESCE(red.name, fi.fighter_red_name) END AS opponent,
              CASE WHEN fi.fighter_red_id = ids.fid THEN fi.fighter_blue_id ELSE fi.fighter_red_id END AS opponent_id,
              fi.method,
              ${fightResultCaseSql("ids.fid", "fi")} AS result,
              CASE WHEN e.tier = 'road_to_ufc' THEN 'Road to UFC' ELSE 'UFC' END AS promotion,
              1 AS src,
              fi.id AS tiebreak
       FROM ids
       JOIN fights fi ON fi.fighter_red_id = ids.fid OR fi.fighter_blue_id = ids.fid
       JOIN events e ON e.id = fi.event_id
       LEFT JOIN fighters red ON red.id = fi.fighter_red_id
       LEFT JOIN fighters blue ON blue.id = fi.fighter_blue_id
       WHERE e.event_date IS NOT NULL
         AND ($3::date IS NULL OR e.event_date < $3::date)
         AND ($4::int IS NULL OR fi.id <> $4::int)
         AND fi.status IS DISTINCT FROM 'cancelled'
         AND NOT (fi.winner_id IS NULL AND fi.method IS NULL)
     ),
     espn AS (
       SELECT h.fighter_id,
              NULL::int AS fight_id,
              h.event_date AS d,
              h.opponent_name AS opponent,
              h.opponent_fighter_id AS opponent_id,
              h.method,
              h.result,
              COALESCE(h.promotion, 'Otra') AS promotion,
              0 AS src,
              h.id AS tiebreak
       FROM fight_history_espn h
       JOIN ids ON ids.fid = h.fighter_id
       WHERE h.event_date IS NOT NULL
         AND ($3::date IS NULL OR h.event_date < $3::date)
         AND h.result IN ('win', 'loss', 'draw', 'nc')
         -- a «draw» without a method is a bout ESPN never saw fought (fighter-form.ts)
         AND NOT (h.result = 'draw' AND h.method IS NULL)
         AND NOT EXISTS (
           SELECT 1
           FROM fights fi
           JOIN events e ON e.id = fi.event_id
           WHERE (fi.fighter_red_id = h.fighter_id OR fi.fighter_blue_id = h.fighter_id)
             AND fi.status IS DISTINCT FROM 'cancelled'
             AND e.event_date BETWEEN h.event_date - 1 AND h.event_date + 1
         )
     ),
     ranked AS (
       SELECT pooled.*,
              ROW_NUMBER() OVER (PARTITION BY fighter_id ORDER BY d DESC, src DESC, tiebreak DESC) AS rn
       FROM (SELECT * FROM ufc UNION ALL SELECT * FROM espn) AS pooled
     )
SELECT fighter_id, fight_id, d::text AS event_date, opponent, opponent_id, method, result, promotion
FROM ranked WHERE rn <= 5
ORDER BY fighter_id, rn`;

const RESULTS = new Set<string>(["win", "loss", "draw", "nc"]);

function mapRow(row: LastFiveRow): LastFiveFight | null {
  if (!row.result || !RESULTS.has(row.result) || !row.event_date) return null;
  return {
    result: row.result as FightResult,
    date: row.event_date.slice(0, 10),
    opponent: row.opponent,
    opponentId: row.opponent_id,
    method: row.method,
    promotion: row.promotion ?? "Otra",
    fightId: row.fight_id,
  };
}

export type LastFiveArgs = {
  redId: number | null;
  blueId: number | null;
  /** Strict cut: only fights BEFORE this «YYYY-MM-DD». null = no cut. */
  before: string | null;
  /** The fight being viewed, never one of its own five. */
  excludeFightId: number | null;
};

async function getLastFiveUncached(
  redId: number | null,
  blueId: number | null,
  before: string | null,
  excludeFightId: number | null,
): Promise<LastFive> {
  const out: LastFive = { red: [], blue: [] };
  if (redId == null && blueId == null) return out;
  const rows = await sql<LastFiveRow>(LAST_FIVE_SQL, [redId, blueId, before, excludeFightId]);
  for (const row of rows) {
    const fight = mapRow(row);
    if (!fight) continue;
    // Both lists from the same rows: a corner may appear twice only if red = blue, never.
    if (row.fighter_id === redId && out.red.length < 5) out.red.push(fight);
    else if (row.fighter_id === blueId && out.blue.length < 5) out.blue.push(fight);
  }
  return out;
}

// 60 s and the "fights" tag, like getFightDetail (never longer: on a Saturday
// a result must not take longer to reach this row than the header).
// 🪤 A failure is caught OUTSIDE unstable_cache, never inside, so it is not
// kept for the TTL (event-form.ts, the owner's review of 2-dic).
const getLastFiveCached = unstable_cache(getLastFiveUncached, ["fight-last-five"], {
  revalidate: 60,
  tags: ["fights"],
});

/** «YYYY-MM-DD» from a date string; null when it is not one. */
function civilDate(value: string | null): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? "");
  return m ? m[1] : null;
}

/**
 * Both corners' last five fights. Never throws: on any error it logs and
 * returns null, and the row is not drawn (the page stands; d-19's lesson, a
 * failed acta took /fights down on 8-dic).
 */
export async function getLastFive(args: LastFiveArgs): Promise<LastFive | null> {
  try {
    return await getLastFiveCached(args.redId, args.blueId, args.before, args.excludeFightId);
  } catch (error) {
    console.error("getLastFive degraded to nothing:", (error as { message?: string })?.message);
    return null;
  }
}

/**
 * The fight page's five: strictly before ITS event date. Without a date there
 * is no safe cut, so nothing is asked and nothing is drawn.
 */
export async function getFightLastFive(fight: {
  id: number;
  eventDate: string | null;
  red: { id: number | null };
  blue: { id: number | null };
}): Promise<LastFive | null> {
  const before = civilDate(fight.eventDate);
  if (!before) return null;
  if (fight.red.id == null && fight.blue.id == null) return null;
  return getLastFive({ redId: fight.red.id, blueId: fight.blue.id, before, excludeFightId: fight.id });
}
