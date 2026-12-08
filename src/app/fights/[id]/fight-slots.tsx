import { cache } from "react";

import { FightHeadToHead } from "@/components/fight/fight-head-to-head";
import { FightKeyBand } from "@/components/fight/fight-key-band";
import { FightSilhouetteBand } from "@/components/fight/fight-silhouette";
import { LastFiveCell } from "@/components/fight/last-five";
import { metBefore } from "@/lib/fight-frame";
import { buildCareerFightKey, buildPastFightKey } from "@/lib/fight-key";
import { buildFightSilhouette } from "@/lib/fight-silhouette-view";
import { getDirectMatchups } from "@/lib/queries/direct-matchups";
import { getFightKeyCareer } from "@/lib/queries/fight-key-career";
import { getFightLastFive } from "@/lib/queries/fight-last-five";
import { getCareerStrikeZones, getFightStrikeZones } from "@/lib/queries/fight-strike-zones";
import { getMainFightFigures } from "@/lib/queries/main-fight-figures";
import type { DirectMatchupFight, FightDetail } from "@/lib/types";

// Review of 8-dic-2026, finding 2. The extras of /fights/[id] («La clave»,
// «Dónde pegó», «Sus peleas entre ellos») read their own queries HERE, each
// one inside a <Suspense fallback={null}> of the page. On a Saturday night the
// header and the live film (getFightDetail, the samples, the live row) go out
// first; these stream in when they are ready and never hold them. All of the
// reads below never throw (they degrade to null), so a failure only drops the
// band. getFightDetail and its 60 s are not touched.

type SlotProps = {
  fight: FightDetail;
  fightId: number;
  isUpcoming: boolean;
  isCancelled: boolean;
};

const bothCorners = (fight: FightDetail): fight is FightDetail & { red: { id: number }; blue: { id: number } } =>
  fight.red.id != null && fight.blue.id != null;

// The pair's fights, deduplicated per request with cache(): the silhouette and
// slot 9 share ONE read (its own 5-minute cache behind it).
const pairMeetings = cache((redId: number, blueId: number) => getDirectMatchups(redId, blueId));

function meetingsOf(fight: FightDetail): Promise<DirectMatchupFight[] | null> {
  return bothCorners(fight) ? pairMeetings(fight.red.id, fight.blue.id) : Promise.resolve([]);
}

/**
 * HUECO 1 · «Últimas 5», the wide row of the face-off's tape ([d-19], mock-up
 * A). Strictly before this fight's date (getFightLastFive); it never throws:
 * a failed read is no row and the face-off stands.
 */
export async function FightLastFiveSlot({ fight, fightId }: SlotProps) {
  const lastFive = await getFightLastFive({
    id: fightId,
    eventDate: fight.eventDate,
    red: fight.red,
    blue: fight.blue,
  });
  return <LastFiveCell lastFive={lastFive} redName={fight.red.name} blueName={fight.blue.name} />;
}

/** HUECO 2 · La clave: the official record of a finished fight, or both careers before it. */
export async function FightKeySlot({ fight, fightId, isUpcoming, isCancelled }: SlotProps) {
  if (isCancelled) return null;
  if (!isUpcoming) {
    const raw = await getMainFightFigures(fightId);
    if (!raw) return null;
    return (
      <FightKeyBand
        fightKey={buildPastFightKey({
          redId: fight.red.id,
          blueId: fight.blue.id,
          redName: fight.red.name,
          blueName: fight.blue.name,
          winnerId: fight.winnerId,
          method: fight.method,
          endRound: fight.endRound,
          endTime: fight.endTime,
          scheduledRounds: fight.scheduledRounds,
          raw,
          weightClass: fight.weightClass,
        })}
      />
    );
  }
  if (!bothCorners(fight)) return null;
  const career = await getFightKeyCareer(fight.red.id, fight.blue.id);
  return career ? (
    <FightKeyBand fightKey={buildCareerFightKey({ red: career.red, blue: career.blue, mode: "upcoming" })} />
  ) : null;
}

/** HUECO 6 · Dónde pegó: THIS fight's strikes, or both careers (upcoming / on now). */
export async function FightSilhouetteSlot({ fight, fightId, isUpcoming, isCancelled }: SlotProps) {
  if (isCancelled) return null;
  if (!isUpcoming) {
    const zones = await getFightStrikeZones(fightId);
    if (!zones) return null;
    const view = buildFightSilhouette({
      mode: "fight",
      red: { name: fight.red.name, strikes: zones.red },
      blue: { name: fight.blue.name, strikes: zones.blue },
    });
    return view ? <FightSilhouetteBand view={view} /> : null;
  }
  if (!bothCorners(fight)) return null;
  const [zones, meetings] = await Promise.all([
    getCareerStrikeZones(fight.red.id, fight.blue.id),
    meetingsOf(fight),
  ]);
  if (!zones) return null;
  const view = buildFightSilhouette({
    mode: "career",
    red: { name: fight.red.name, ...zones.red },
    blue: { name: fight.blue.name, ...zones.blue },
    // null when the read failed: «no se sabe», never «aún no se han enfrentado».
    metBefore: metBefore(meetings, fightId),
  });
  return view ? <FightSilhouetteBand view={view} /> : null;
}

/** HUECO 9 · Sus peleas entre ellos (only when they met more than this once). */
export async function FightHeadToHeadSlot({ fight, fightId }: Pick<SlotProps, "fight" | "fightId">) {
  if (!bothCorners(fight)) return null;
  const meetings = await meetingsOf(fight);
  return (
    <FightHeadToHead
      fightId={fightId}
      red={{ id: fight.red.id, name: fight.red.name, headshotUrl: fight.red.headshotUrl }}
      blue={{ id: fight.blue.id, name: fight.blue.name, headshotUrl: fight.blue.headshotUrl }}
      current={{
        fightId,
        eventName: fight.eventName,
        eventDate: fight.eventDate,
        winnerId: fight.winnerId,
        method: fight.method,
        endRound: fight.endRound,
        endTime: fight.endTime,
        weightClass: fight.weightClass,
      }}
      meetings={meetings ?? []}
    />
  );
}
