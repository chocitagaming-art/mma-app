import { unstable_cache } from "next/cache";

import { careerInputOf, type CareerInput } from "@/lib/fight-key";
import { getFighterComparisonDetail } from "@/lib/queries/fighters.detail";

// «La clave» of an UPCOMING bout (/fights/[id]): how each corner fights, from
// the same comparison /enfrentamiento reads (records, ufc.com finishes and the
// averages of their UFC fights). Kept apart from getFightDetail on purpose:
// that one is cached 60 s for the Saturday night and must stay so (CLAUDE.md
// §6). Only asked for an upcoming bout with both corners: the ~8.800 finished
// fights never pay it.

export type FightKeyCareer = { red: CareerInput; blue: CareerInput };

async function getFightKeyCareerUncached(redId: number, blueId: number): Promise<FightKeyCareer | null> {
  const detail = await getFighterComparisonDetail(redId, blueId);
  if (!detail) return null;
  return { red: careerInputOf(detail.fighterA), blue: careerInputOf(detail.fighterB) };
}

// 30 min and the «fighters» tag, as the fighter page: a career only changes
// when he fights, and the ingest revalidates that tag when it does. The failure
// is caught OUTSIDE unstable_cache so a passing one is not kept for the TTL.
const getFightKeyCareerCached = unstable_cache(
  (redId: number, blueId: number) => getFightKeyCareerUncached(redId, blueId),
  ["fight-key-career"],
  { revalidate: 1800, tags: ["fighters"] },
);

/** Both corners' career figures; null when one is missing or on ANY error. */
export async function getFightKeyCareer(redId: number, blueId: number): Promise<FightKeyCareer | null> {
  try {
    return await getFightKeyCareerCached(redId, blueId);
  } catch (error) {
    console.error(`getFightKeyCareer(${redId}, ${blueId}) degraded to null:`, (error as { message?: string }).message);
    return null;
  }
}
