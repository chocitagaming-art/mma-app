import { RankingTrajectoryAir } from "@/components/fighter/ranking-trajectory-air";
import { buildRankTabs } from "@/lib/ranking-chart";
import { getRankingSnapshotDates } from "@/lib/queries/rankings";
import type { FighterHistoryItem, FighterRankingHistoryEntry } from "@/lib/types";

// Server half of «Trayectoria de ranking» (d-13b): reads when each division
// was published (cached 1 h, shared by every fighter page; null on failure and
// then nothing is inferred) and lays out every tab, so the client component
// gets the finished words and drawing. `fights` = his UFC history, only to
// name the title fight behind a belt won or lost.
export async function RankingTrajectorySection({
  history,
  fights,
}: {
  history: FighterRankingHistoryEntry[];
  fights: FighterHistoryItem[];
}) {
  const snapshots = await getRankingSnapshotDates();
  return <RankingTrajectoryAir tabs={buildRankTabs(history, fights, snapshots)} />;
}
