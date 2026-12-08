import { unstable_cache } from "next/cache";

import { sql } from "@/lib/db";

// [d-20] «Revive la última» (/en-vivo with no event, Sunday to Wednesday): the
// official record per round (fight_stats_rounds, UFCStats) of EVERY fight of
// the last card, in ONE trip, so the replay can grow each fight's film round by
// round. Winner, method, round and time already come with the card
// (getLastEventResults' sections): they are not read twice.
//
// A FINISHED card: cached 5 minutes under the «events» tag, as the other reads
// of the room (getMainFightFigures, getFinishedFightRecap): the ingest
// revalidates that tag when it corrects a record. Its own cache, apart from
// getEventDetail (🪤 whose 60 s are not touched).
// The failure is caught OUTSIDE unstable_cache, so a passing one is not kept;
// the caller (loadLiveExtras) turns it into «no player», the recap stays.

export const CARD_ROUND_STATS_SQL = `select
    r.fight_id,
    r.fighter_id,
    r.round,
    r.sig_strikes_landed,
    r.takedowns_landed
  from fight_stats_rounds r
  join fights f on f.id = r.fight_id
  where f.event_id = $1
  order by r.fight_id asc, r.round asc, r.fighter_id asc`;

type Row = {
  fight_id: number;
  fighter_id: number;
  round: number;
  sig_strikes_landed: number | null;
  takedowns_landed: number | null;
};

/** One row of the record: one fighter, one round, of one fight of the card. */
export type CardRoundRow = {
  fightId: number;
  fighterId: number;
  round: number;
  sigStrikesLanded: number;
  takedownsLanded: number;
};

async function readCardRoundStats(eventId: number): Promise<CardRoundRow[]> {
  const rows = await sql<Row>(CARD_ROUND_STATS_SQL, [eventId]);
  return rows.map((row) => ({
    fightId: row.fight_id,
    fighterId: row.fighter_id,
    round: row.round,
    sigStrikesLanded: row.sig_strikes_landed ?? 0,
    takedownsLanded: row.takedowns_landed ?? 0,
  }));
}

const getCardRoundStatsCached = unstable_cache(readCardRoundStats, ["card-round-stats"], {
  revalidate: 300,
  tags: ["events"],
});

/** The record per round of the whole card. THROWS on a failure: loadLiveExtras degrades it to null. */
export async function getCardRoundStats(eventId: number): Promise<CardRoundRow[]> {
  return getCardRoundStatsCached(eventId);
}
