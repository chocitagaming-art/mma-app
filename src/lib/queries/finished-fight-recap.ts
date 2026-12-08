import { unstable_cache } from "next/cache";

import type { FightTimelineSample } from "@/lib/fight-timeline";
import { getFightRoundStats } from "@/lib/queries/fights";
import { readFightSampleSeries } from "@/lib/queries/live";
import type { FightRoundStats } from "@/lib/types";

// «La sala» (/en-vivo with no event), phase «revive»: the summary of the LAST
// night's main event, a FINISHED fight. Its samples and its official record
// per round no longer change by the second, so they are read through one cache
// of their own (review of 8-dic-2026, finding 3: from Sunday to Wednesday every
// visit and every auto-refresh of a visible tab read the whole series again).
//
// 🪤 Only for the finished summary. The film of a fight ON NOW (/fights/[id],
// the live card) keeps its uncached readers (getFightSampleSeries,
// getFightRoundStats), and getEventDetail / getFightDetail keep their 60 s.

export type FinishedFightRecap = { samples: FightTimelineSample[]; acta: FightRoundStats[] };

// 5 minutes and the «events» tag, as getMainFightFigures (the figures read
// beside it): the ingest revalidates that tag when it corrects a record.
// Samples as an ARRAY: unstable_cache keeps JSON and a Map would come back {}.
// The failure is caught OUTSIDE unstable_cache, so a passing one is not kept.
const getFinishedFightRecapCached = unstable_cache(
  async (fightId: number): Promise<FinishedFightRecap> => {
    const [series, acta] = await Promise.all([readFightSampleSeries([fightId]), getFightRoundStats(fightId)]);
    return { samples: series.get(fightId) ?? [], acta };
  },
  ["finished-fight-recap"],
  { revalidate: 300, tags: ["events"] },
);

/** The finished fight's samples and record per round; null on ANY error. */
export async function getFinishedFightRecap(fightId: number): Promise<FinishedFightRecap | null> {
  try {
    return await getFinishedFightRecapCached(fightId);
  } catch (error) {
    console.error(`getFinishedFightRecap(${fightId}) degraded to null:`, (error as { message?: string })?.message);
    return null;
  }
}
