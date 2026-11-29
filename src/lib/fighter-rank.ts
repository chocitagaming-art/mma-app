import type { RankingsResult } from "@/lib/types";

// The plate of a corner in the face-off: «Esquina roja · #9» or «· C»
// (final/ficha.html §2). Pure: it reads the rankings getRankings() already
// caches for an hour. The pound-for-pound lists are not a divisional rank.

function slugOf(weightClass: string): string {
  return weightClass
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/\bbout\b/g, "")
    .trim()
    .replace(/\s+/g, "_");
}

/** «C», «#N» or null (unranked, TBD rival or no rankings). */
export function fighterRankLabel(
  rankings: RankingsResult,
  fighterId: number | null,
  weightClass: string | null,
): string | null {
  if (fighterId == null) return null;
  const divisional = rankings.divisions.filter((d) => !d.division.endsWith("pound_for_pound"));
  const wanted = weightClass ? slugOf(weightClass) : null;
  const ordered = wanted
    ? [...divisional.filter((d) => d.division === wanted), ...divisional.filter((d) => d.division !== wanted)]
    : divisional;
  for (const d of ordered) {
    if (d.champion?.fighterId === fighterId) return "C";
    const hit = d.ranked.find((e) => e.fighterId === fighterId);
    if (hit) return `#${hit.rankPosition}`;
  }
  return null;
}

/** A stored rank (fighters.rank: 0 = champion) → the same plate: «C», «#N» or null. */
export function rankPlate(rank: number | null | undefined): string | null {
  if (rank == null) return null;
  return rank === 0 ? "C" : `#${rank}`;
}
