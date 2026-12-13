import { liveSignals } from "@/lib/live-event";
import type { LiveFightStats } from "@/lib/live-stats";

// [fights] /fights/<id> during a velada: where is THIS fight now?
//
// Built on /en-vivo's signals (liveSignals): «en curso» is ESPN saying 'in'
// with a round >= 1, not the end of the fight and not a cancelled status;
// «closed» is 'post' or STATUS_END_OF_FIGHT. The row comes from
// getLiveFightStats, which already drops an 'in' row older than 30 minutes
// (an aborted card must not read as live days later).
//
// 🪤 Measured on 6-dic-2026 in live_fight_stat_samples: ESPN sends the
// introductions and the walkouts with state 'in' and ROUND 1, not 0
// (STATUS_FIGHTERS_INTRODUCTION 'Intros', STATUS_FIGHTERS_WALKING 'Walkouts').
// liveSignals counts them as in progress; this page does not: the fight has
// not started. (/en-vivo keeps its behaviour: that is the owner's call.)

const NO_SAMPLES: ReadonlyMap<number, never[]> = new Map();

const BEFORE_THE_BELL = new Set([
  "STATUS_PRE_FIGHT",
  "STATUS_FIGHTERS_INTRODUCTION",
  "STATUS_FIGHTERS_WALKING",
]);

/**
 *   · "on": a round under way, or the rest between two rounds.
 *   · "awaiting-decision": STATUS_END_OF_ROUND after the LAST scheduled round
 *     (21254, 5-dic: 12 minutes like that): no rest, the cards are missing.
 *   · "sealing": ESPN closed it ('post' or END_OF_FIGHT) and the result is not
 *     in the base yet (22143, 5-dic: ~76 s in which the page said «Previa»).
 *   · null: no row, cancelled, or not started (pre-fight, intros, walkouts).
 * A result in the base always wins: the caller asks only without one.
 */
export type FightLivePhase = "on" | "awaiting-decision" | "sealing";

export function fightLivePhase(
  stats: LiveFightStats | null | undefined,
  scheduledRounds: number | null | undefined,
  now: Date = new Date(),
): FightLivePhase | null {
  if (!stats) return null;
  const signals = liveSignals([stats], NO_SAMPLES, now);
  if (signals.endedAt.has(stats.fightId) || signals.closedIds.has(stats.fightId)) return "sealing";
  if (!signals.inProgressIds.has(stats.fightId)) return null;
  if (BEFORE_THE_BELL.has(stats.statusName ?? "")) return null;
  if (
    !stats.pause &&
    stats.statusName === "STATUS_END_OF_ROUND" &&
    scheduledRounds != null &&
    scheduledRounds > 0 &&
    (stats.period ?? 0) >= scheduledRounds
  ) {
    return "awaiting-decision";
  }
  return "on";
}

/** Being fought now (a round or a rest between rounds, or the cards after the last). */
export function isFightOnNow(stats: LiveFightStats | null | undefined, now: Date = new Date()): boolean {
  const phase = fightLivePhase(stats, null, now);
  return phase === "on" || phase === "awaiting-decision";
}
