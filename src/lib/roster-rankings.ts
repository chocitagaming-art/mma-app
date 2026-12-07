import type { DivisionRanking } from "@/lib/types";

// What /fighters reads from the rankings (s22, final/luchadores.html): the grey
// plate «#2 · Mosca» of every ranked fighter and the count of the headline
// «11 de 2.904 llevan cinturón». Only the weight classes count: the pound for
// pound lists rank fighters who already have a division.

export type RosterRanking = { rank: number; division: string };

const isPoundForPound = (slug: string) => slug.includes("pound_for_pound");

/** «Peso Mosca (F)» → «Mosca (F)»: the plate is short. */
const shortLabel = (label: string) => label.replace(/^Peso\s+/i, "");

/** Each ranked fighter's BEST position (the lowest number) in a weight class. */
export function rosterRankings(divisions: DivisionRanking[]): Map<number, RosterRanking> {
  const best = new Map<number, RosterRanking>();
  for (const division of divisions) {
    if (isPoundForPound(division.division)) continue;
    for (const entry of division.ranked) {
      if (entry.fighterId == null) continue;
      const seen = best.get(entry.fighterId);
      if (!seen || entry.rankPosition < seen.rank) {
        best.set(entry.fighterId, { rank: entry.rankPosition, division: shortLabel(division.label) });
      }
    }
  }
  return best;
}

/** How many different fighters hold a belt today (a double champion counts once). */
export function countChampions(divisions: DivisionRanking[]): number {
  const ids = new Set<number>();
  for (const division of divisions) {
    if (isPoundForPound(division.division)) continue;
    const id = division.champion?.fighterId;
    if (id != null) ids.add(id);
  }
  return ids.size;
}

/**
 * luchadores-a (7-dic-2026): the division of each current champion, short
 * («Medio», «Mosca (F)»), for the gold plate «Campeón · Medio». A double
 * champion keeps the first division the rankings list.
 */
export function rosterTitles(divisions: DivisionRanking[]): Map<number, string> {
  const titles = new Map<number, string>();
  for (const division of divisions) {
    if (isPoundForPound(division.division)) continue;
    const id = division.champion?.fighterId;
    if (id != null && !titles.has(id)) titles.set(id, shortLabel(division.label));
  }
  return titles;
}
