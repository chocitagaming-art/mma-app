import { unstable_cache } from "next/cache";

import type { FightTimelineSample } from "@/lib/fight-timeline";
import { getFightRoundStats } from "@/lib/queries/fights";
import { readFightSampleSeries } from "@/lib/queries/live";
import type { FightRoundStats } from "@/lib/types";

// «La sala» (/en-vivo with no event), phase «revive»: the summary of the LAST
// night's main event, a FINISHED fight. Its samples and its official record
// per round no longer change by the second, so they are read through caches
// of their own (review of 8-dic-2026, finding 3: from Sunday to Wednesday every
// visit and every auto-refresh of a visible tab read the whole series again).
//
// 🪤 Only for the finished summary. The film of a fight ON NOW (/fights/[id],
// the live card) keeps its uncached readers (getFightSampleSeries,
// getFightRoundStats), and getEventDetail / getFightDetail keep their 60 s.

export type FinishedFightRecap = { samples: FightTimelineSample[]; acta: FightRoundStats[] };

// 5 minutes and the «events» tag, as getMainFightFigures (the figures read
// beside it): the ingest revalidates that tag when it corrects a record.
// One cache PER READ (Codex, review 2 of 8-dic-2026): in one Promise.all a
// failing record lost the samples that did arrive, and the other way round.
// Samples as an ARRAY: unstable_cache keeps JSON and a Map would come back {}.
// Failures are caught OUTSIDE unstable_cache, so a passing one is not kept.
const getRecapSamplesCached = unstable_cache(
  async (fightId: number): Promise<FightTimelineSample[]> =>
    (await readFightSampleSeries([fightId])).get(fightId) ?? [],
  ["finished-fight-recap-samples"],
  { revalidate: 300, tags: ["events"] },
);

const getRecapActaCached = unstable_cache(
  async (fightId: number): Promise<FightRoundStats[]> => getFightRoundStats(fightId),
  ["finished-fight-recap-acta"],
  { revalidate: 300, tags: ["events"] },
);

/**
 * The finished fight's samples and record per round. A read that fails comes
 * back empty and the one that worked is kept; null only when BOTH fail.
 */
export async function getFinishedFightRecap(fightId: number): Promise<FinishedFightRecap | null> {
  const [samples, acta] = await Promise.allSettled([getRecapSamplesCached(fightId), getRecapActaCached(fightId)]);
  for (const [name, result] of [["samples", samples], ["acta", acta]] as const) {
    if (result.status === "rejected") {
      console.error(
        `getFinishedFightRecap(${fightId}) ${name} degraded to empty:`,
        (result.reason as { message?: string })?.message,
      );
    }
  }
  if (samples.status === "rejected" && acta.status === "rejected") return null;
  return {
    samples: samples.status === "fulfilled" ? samples.value : [],
    acta: acta.status === "fulfilled" ? acta.value : [],
  };
}
