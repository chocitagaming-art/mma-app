import type { HeadSeg } from "@/lib/headline-segs";
import type { P4PSource } from "@/lib/p4p-description";

// The headline of each pound-for-pound tab on the home (final/v2/portada.html
// §7, DESIGN.md §7), written from the data: «Cinco de los seis primeros llevan
// cinturón» when the belts are the story, «Harrison manda con 20-1-0» when not.

export type P4PHeadlineFighter = {
  name: string;
  wins: number;
  losses: number;
  draws: number;
  isChampion: boolean;
};

const WORDS = ["Ninguno", "Uno", "Dos", "Tres", "Cuatro", "Cinco", "Seis"];
const word = (n: number) => WORDS[n] ?? String(n);

/**
 * null when there is nothing true to say: no fighters, a leader with no record,
 * or the «most fights» fallback (not a ranking, so nobody «manda» in it).
 */
export function p4pHeadline(
  fighters: P4PHeadlineFighter[],
  { female, source }: { female: boolean; source: P4PSource },
): HeadSeg[] | null {
  if (source !== "ranking" || fighters.length === 0) {
    return null;
  }
  const champions = fighters.filter((f) => f.isChampion).length;
  if (champions >= 2) {
    const total = fighters.length > 6 ? String(fighters.length) : word(fighters.length).toLowerCase();
    return [
      { b: word(champions), tone: "belt" },
      female ? ` de las ${total} primeras llevan cinturón` : ` de los ${total} primeros llevan cinturón`,
    ];
  }
  const leader = fighters[0];
  if (leader.wins + leader.losses + leader.draws === 0) {
    return null;
  }
  const surname = leader.name.trim().split(/\s+/).at(-1) ?? leader.name;
  return [`${surname} manda con `, { b: `${leader.wins}-${leader.losses}-${leader.draws}` }];
}
