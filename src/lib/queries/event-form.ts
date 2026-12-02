import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { FighterForm, FormFight } from "@/lib/event-card";
import { fightResultCaseSql } from "@/lib/fight-result";

// The streak of the event page's unfolded rows (s22, tanda 4, «evento»):
// each fighter's last five UFC fights BEFORE this event (the owner, 28-nov:
// the streak counts the UFC only and leaves out status='cancelled'; Ortega vs
// Moicano of 19-sep is the trap). Plus the main event winner's body photos for
// the past event's header. Kept apart from getEventDetail on purpose: that one
// is cached 60 s and must stay so (CLAUDE.md §6), this one only reads history.

type FormRow = {
  fighter_id: number;
  event_date: string | null;
  opponent: string | null;
  method: string | null;
  result: FormFight["result"] | "scheduled";
  total: string | number;
  streak: string | number;
};

// 🪤 `fightResultCaseSql` with the fighter as `ids.fid`: the same rule as the
// fighter page (no «Empate» for a no contest). A Road to UFC event is not the
// UFC (resolveUfcDebut says the same); an event with no date counts nothing.
export const EVENT_FORM_SQL = `WITH ev AS (SELECT event_date FROM events WHERE id = $1),
     ids AS (SELECT DISTINCT unnest($2::int[]) AS fid),
     f AS (
       SELECT ids.fid AS fighter_id,
              e.event_date::text AS event_date,
              CASE WHEN fi.fighter_red_id = ids.fid
                   THEN COALESCE(blue.name, fi.fighter_blue_name)
                   ELSE COALESCE(red.name, fi.fighter_red_name) END AS opponent,
              fi.method,
              ${fightResultCaseSql("ids.fid", "fi")} AS result,
              ROW_NUMBER() OVER (PARTITION BY ids.fid ORDER BY e.event_date DESC, fi.id DESC) AS rn,
              COUNT(*) OVER (PARTITION BY ids.fid) AS total
       FROM ids
       JOIN fights fi ON fi.fighter_red_id = ids.fid OR fi.fighter_blue_id = ids.fid
       JOIN events e ON e.id = fi.event_id
       LEFT JOIN fighters red ON red.id = fi.fighter_red_id
       LEFT JOIN fighters blue ON blue.id = fi.fighter_blue_id
       WHERE e.event_date < (SELECT event_date FROM ev)
         AND fi.status IS DISTINCT FROM 'cancelled'
         AND e.tier IS DISTINCT FROM 'road_to_ufc'
         AND NOT (fi.winner_id IS NULL AND fi.method IS NULL)
     ),
     g AS (
       SELECT f.*, FIRST_VALUE(result) OVER (PARTITION BY fighter_id ORDER BY rn) AS first_result FROM f
     ),
     -- The whole current run (Stirling 6-0 in the UFC: 6, not the 5 squares):
     -- up to the first fight that ended otherwise, or all of them.
     h AS (
       SELECT g.*,
              COALESCE(MIN(rn) FILTER (WHERE result <> first_result) OVER (PARTITION BY fighter_id), total + 1) - 1
                AS streak
       FROM g
     )
SELECT fighter_id, event_date, opponent, method, result, total, streak
FROM h WHERE rn <= 5
ORDER BY fighter_id, rn`;

async function getEventFormUncached(
  eventId: number,
  fighterIds: number[],
): Promise<Record<number, FighterForm>> {
  const out: Record<number, FighterForm> = {};
  for (const id of fighterIds) out[id] = { fights: [], total: 0, streak: 0 };
  if (fighterIds.length === 0) return out;
  const rows = await sql<FormRow>(EVENT_FORM_SQL, [eventId, fighterIds]);
  for (const row of rows) {
    if (row.result === "scheduled") continue;
    const form = (out[row.fighter_id] ??= { fights: [], total: 0, streak: 0 });
    form.total = Number(row.total);
    form.streak = Number(row.streak);
    form.fights.push({
      result: row.result,
      date: row.event_date ? row.event_date.slice(0, 10) : null,
      opponent: row.opponent,
      method: row.method,
    });
  }
  return out;
}

// 🪤 A failure is caught OUTSIDE unstable_cache, never inside: Next keeps what
// the cached function returns, so a null from a passing failure stayed for the
// whole TTL (the owner's review, 2-dic: the home's «Resultados» drew Navajo
// Stirling's face for an hour). Thrown, it is not kept and the next request
// reads the base again (event-form.cache.test.ts).
const getEventFormCached = unstable_cache(
  (eventId: number, fighterIds: number[]) => getEventFormUncached(eventId, fighterIds),
  ["event-form"],
  { revalidate: 300, tags: ["events"] },
);

/** Last five UFC fights before the event, per fighter (newest first). Never throws. */
export async function getEventForm(eventId: number, fighterIds: number[]) {
  try {
    return await getEventFormCached(eventId, fighterIds);
  } catch (error) {
    // The streak is an extra of an unfolded row: without it the card still
    // reads. The page draws «sin datos» rather than falling over.
    console.error(`getEventForm(${eventId}) failed:`, (error as { message?: string }).message);
    return null;
  }
}

export type WinnerBody = {
  fullBodyUrl: string | null;
  standingBodyUrl: string | null;
  standingBodyUrlL: string | null;
  standingBodyUrlR: string | null;
};

// Cached 1 h; it throws on a failure, so the failure is not kept (above).
const getFighterBodyCached = unstable_cache(
  async (fighterId: number): Promise<WinnerBody | null> => {
    const rows = await sql<{
      full_body_url: string | null;
      standing_body_url: string | null;
      standing_body_url_l: string | null;
      standing_body_url_r: string | null;
    }>(
      `SELECT full_body_url, standing_body_url, standing_body_url_l, standing_body_url_r
       FROM fighters WHERE id = $1`,
      [fighterId],
    );
    const r = rows[0];
    return r
      ? {
          fullBodyUrl: r.full_body_url,
          standingBodyUrl: r.standing_body_url,
          standingBodyUrlL: r.standing_body_url_l,
          standingBodyUrlR: r.standing_body_url_r,
        }
      : null;
  },
  ["fighter-body"],
  { revalidate: 3600, tags: ["fighters"] },
);

/** The body photos of one fighter (the past event's main event winner). Never throws. */
export async function getFighterBody(fighterId: number): Promise<WinnerBody | null> {
  try {
    return await getFighterBodyCached(fighterId);
  } catch (error) {
    console.error(`getFighterBody(${fighterId}) failed:`, (error as { message?: string }).message);
    return null;
  }
}
