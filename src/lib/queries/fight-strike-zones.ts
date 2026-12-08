import { unstable_cache } from "next/cache";
import { cache } from "react";

import { sql } from "@/lib/db";
import { mapStrikeBreakdown, strikeBreakdownSelect } from "@/lib/queries/fighters.mappers";
import type { StrikeBreakdownRow } from "@/lib/queries/fighters.types";
import type { FighterStrikeBreakdown } from "@/lib/types";

// «Dónde pegó» (hueco 6 of the fight template, d-11): strikes by zone and
// position for the two figures face to face (lib/fight-silhouette-view.ts).
//
// 🪤 A query of its own, NOT a new column in getFightDetail: that one keeps a
// 60 s cache on purpose (the live show of every Saturday is seen through it)
// and nothing here should make it heavier or longer-lived.
//
// Both queries DEGRADE to null on any error, like getFightGripStats: the
// silhouette is an extra and the page resolves its queries in a Promise.all
// against a small pool, where one rejected promise would take the page down.

// null = that corner has NO row in the record: not measured (finding 8 of
// 8-dic-2026). Never turned into zeros, which would read «no conectó ninguno».
export type FightStrikeZones = { red: FighterStrikeBreakdown | null; blue: FighterStrikeBreakdown | null };

export type FightStrikeZoneRow = StrikeBreakdownRow & { corner: "red" | "blue" };

/** One row per corner (fight_stats of that fight). No row at all → null; a missing corner → null. */
export function mapFightStrikeZoneRows(rows: FightStrikeZoneRow[]): FightStrikeZones | null {
  if (rows.length === 0) return null;
  const red = rows.find((r) => r.corner === "red");
  const blue = rows.find((r) => r.corner === "blue");
  return { red: red ? mapStrikeBreakdown(red) : null, blue: blue ? mapStrikeBreakdown(blue) : null };
}

// Cached between requests (review of 8-dic-2026): on a Saturday night every
// visit to a fight page ran this aggregate again against a 3-connection pool.
// The failure is caught OUTSIDE unstable_cache so it is not kept for the TTL.
const getFightStrikeZonesCached = unstable_cache(
  async (fightId: number): Promise<FightStrikeZones | null> => {
    const rows = await sql<FightStrikeZoneRow>(
      `select
        case when s.fighter_id = f.fighter_red_id then 'red' else 'blue' end as corner,
        ${strikeBreakdownSelect("s.")}
      from fight_stats s
      join fights f on f.id = s.fight_id
      where s.fight_id = $1
        and s.fighter_id in (f.fighter_red_id, f.fighter_blue_id)
      group by 1`,
      [fightId],
    );
    return mapFightStrikeZoneRows(rows);
  },
  ["fight-strike-zones"],
  { revalidate: 300 },
);

/** A finished fight: what each corner landed in THAT fight. */
export const getFightStrikeZones = cache(async (fightId: number): Promise<FightStrikeZones | null> => {
  try {
    return await getFightStrikeZonesCached(fightId);
  } catch (error) {
    console.error("getFightStrikeZones degraded to null:", error);
    return null;
  }
});

export type CareerStrikeSide = { strikes: FighterStrikeBreakdown; fights: number };
export type CareerStrikeZones = { red: CareerStrikeSide; blue: CareerStrikeSide };

export type CareerStrikeRow = StrikeBreakdownRow & { fighter_id: number; fights: string | null };

/** Rows by fighter id → the two corners; a fighter with no stats (a debut) → zeros and 0 fights. */
export function mapCareerStrikeRows(rows: CareerStrikeRow[], redId: number, blueId: number): CareerStrikeZones {
  const side = (id: number): CareerStrikeSide => {
    const r = rows.find((row) => row.fighter_id === id);
    return { strikes: mapStrikeBreakdown(r), fights: r ? Number(r.fights ?? 0) : 0 };
  };
  return { red: side(redId), blue: side(blueId) };
}

/**
 * An upcoming bout: what each one lands over his UFC career (the same sums
 * /enfrentamiento draws, getFighterComparisonDetail), with the number of
 * fights with stats behind them. One trip for both.
 */
// 30 min and the «fighters» tag, as «La clave» (fight-key-career.ts): a career
// only changes when he fights, and the ingest revalidates that tag then.
const getCareerStrikeZonesCached = unstable_cache(
  async (redId: number, blueId: number): Promise<CareerStrikeZones> => {
    const rows = await sql<CareerStrikeRow>(
      `select fighter_id, count(*)::text as fights, ${strikeBreakdownSelect("")}
       from fight_stats
       where fighter_id in ($1, $2)
       group by fighter_id`,
      [redId, blueId],
    );
    return mapCareerStrikeRows(rows, redId, blueId);
  },
  ["career-strike-zones"],
  { revalidate: 1800, tags: ["fighters"] },
);

export const getCareerStrikeZones = cache(
  async (redId: number, blueId: number): Promise<CareerStrikeZones | null> => {
    try {
      return await getCareerStrikeZonesCached(redId, blueId);
    } catch (error) {
      console.error("getCareerStrikeZones degraded to null:", error);
      return null;
    }
  },
);
