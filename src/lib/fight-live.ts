import { liveSignals } from "@/lib/live-event";
import type { LiveFightStats } from "@/lib/live-stats";

// [fights] /fights/<id> during a velada: is THIS fight being fought now?
//
// Not a rule of its own: it is /en-vivo's «en curso» (liveSignals'
// inProgressIds: ESPN says 'in', a round >= 1 is under way, not the end of the
// fight and not a cancelled status). Walkouts and pre-fight (round 0) are not
// «en curso» there either: the live page calls them «A continuación».
// The row comes from getLiveFightStats, which already drops an 'in' row older
// than 30 minutes (an aborted card must not read as live days later).

const NO_SAMPLES: ReadonlyMap<number, never[]> = new Map();

export function isFightOnNow(stats: LiveFightStats | null | undefined, now: Date = new Date()): boolean {
  if (!stats) return false;
  return liveSignals([stats], NO_SAMPLES, now).inProgressIds.has(stats.fightId);
}
