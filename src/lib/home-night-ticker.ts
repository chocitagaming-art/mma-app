import { unstable_cache } from "next/cache";

import { resolveLivePhase } from "@/lib/live-event";
import { cannedLiveSnapshot, readLiveSnapshot, type LiveSnapshot } from "@/lib/live-snapshot";
import { liveTickerData, type LiveTickerData } from "@/lib/live-ticker";
import { buildLiveView } from "@/lib/live-view";
import { getLiveEventCandidate } from "@/lib/queries/live";

// [n-18] The home's results ticker while an event is on (the owner, 12-dic: with
// the 1097 on the air it still ran the previous event's results, because
// getLastEventResults only takes an event once its main event is over). Same
// reads, same view and same lines as the ticker of /en-vivo; «is there an event
// on» is resolveLivePhase, as /en-vivo and /api/live/now. Outside that window,
// null: the home keeps the last event's results.

/** One read of the whole night serves every visit of the same half minute. */
const BUCKET_MS = 30_000;

function tickerOf(snapshot: LiveSnapshot): LiveTickerData | null {
  if (snapshot.phase !== "live" || !snapshot.candidate) return null;
  return liveTickerData(buildLiveView(snapshot), snapshot.candidate, snapshot.now);
}

// The night's reads are not cached in lib/live-snapshot.ts (/en-vivo wants them
// fresh) and the home has far more visits, so here they are, for 30 s. The half
// minute is an ARGUMENT, so it is part of the key: unstable_cache serves an
// expired entry once more while it refreshes, and after a quiet hour that would
// be the ticker of an hour ago. The 60 s of getEventDetail are not touched: in
// here, a nested cache, it reads fresh. A failure throws, so it is never kept.
const nightTicker = unstable_cache(
  async (bucket: number): Promise<LiveTickerData | null> => tickerOf(await readLiveSnapshot(new Date(bucket * BUCKET_MS))),
  ["home-night-ticker"],
  { revalidate: 60, tags: ["events"] },
);

/** The night's ticker, or null with no event on. A secondary read: it never throws. */
export async function homeNightTicker(now: Date = new Date()): Promise<LiveTickerData | null> {
  try {
    const canned = await cannedLiveSnapshot(now);
    if (canned) return tickerOf(canned);
    const candidate = await getLiveEventCandidate();
    if (!candidate || resolveLivePhase(candidate, now) !== "live") return null;
    return await nightTicker(Math.floor(now.getTime() / BUCKET_MS));
  } catch (error) {
    console.error("homeNightTicker degraded to the last event's results:", error);
    return null;
  }
}
