import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";
import type { LiveEventTimes } from "@/lib/live-event";
import { getNextEventHero } from "@/lib/queries/events";
import type { FighterSearchResult } from "@/lib/types";

// The three real bouts of the empty /enfrentamiento (enf-3): the top of the
// next velada's card, with both corners in our roster. The velada itself is
// the home hero's (getNextEventHero), so the two pages never name two
// different ones. One light query, cached like the hero (30 min, tag `home`).

export type StarterBout = {
  fightId: number;
  /** Its place on the card, 1 = main event: the JOINs may leave a bout out, so the index does not say it. */
  order: number | null;
  weightClass: string | null;
  red: FighterSearchResult;
  blue: FighterSearchResult;
};

export type StarterCard = {
  times: LiveEventTimes;
  location: string | null;
  /** The main event (its fight id), or null: then nobody is called «estelar». */
  mainFightId: number | null;
  bouts: StarterBout[];
};

type Row = {
  fight_id: number;
  bout_order: number | null;
  weight_class: string | null;
  red_id: number;
  red_name: string;
  red_headshot: string | null;
  red_nationality: string | null;
  blue_id: number;
  blue_name: string;
  blue_headshot: string | null;
  blue_nationality: string | null;
};

async function getStarterCardUncached(): Promise<StarterCard | null> {
  const next = await getNextEventHero();
  if (!next) return null;

  const rows = await sql<Row>(
    `SELECT fi.id AS fight_id, fi.bout_order, fi.weight_class,
            r.id AS red_id, r.name AS red_name, r.headshot_url AS red_headshot, r.nationality AS red_nationality,
            b.id AS blue_id, b.name AS blue_name, b.headshot_url AS blue_headshot, b.nationality AS blue_nationality
     FROM fights fi
     JOIN fighters r ON r.id = fi.fighter_red_id
     JOIN fighters b ON b.id = fi.fighter_blue_id
     WHERE fi.event_id = $1
       AND fi.status IS DISTINCT FROM 'cancelled'
     ORDER BY fi.bout_order ASC NULLS LAST, fi.id ASC
     LIMIT 3`,
    [next.id],
  );
  if (rows.length === 0) return null;

  // Without an order on the card the first bout by id is not the main event.
  const first = rows[0];
  const isMain = first.bout_order != null && first.fight_id === next.mainEvent?.fightId;

  return {
    times: {
      eventDate: next.eventDate,
      startTime: next.startTime,
      prelimsTime: next.prelimsTime,
      earlyPrelimsTime: next.earlyPrelimsTime,
    },
    location: next.location,
    mainFightId: isMain ? first.fight_id : null,
    bouts: rows.map((row) => ({
      fightId: row.fight_id,
      order: row.bout_order,
      weightClass: row.weight_class,
      red: { id: row.red_id, name: row.red_name, headshotUrl: row.red_headshot, nationality: row.red_nationality },
      blue: { id: row.blue_id, name: row.blue_name, headshotUrl: row.blue_headshot, nationality: row.blue_nationality },
    })),
  };
}

export const getStarterCard = unstable_cache(getStarterCardUncached, ["matchup-starters"], {
  revalidate: 1800,
  tags: ["home"],
});
