import { Rotulo } from "@/components/broadcast/rotulo";
import { RankingTrajectorySection } from "@/components/fighter/ranking-trajectory-section";
import type { getFighterRankingHistory } from "@/lib/queries/rankings";
import type { FighterHistoryItem } from "@/lib/types";

// 6 · Ranking trajectory. d-13b: headline, tabs, chart and milestones from his
// rows. Styles: ficha-ranking.css.

export function RankingSection({
  rankingHistory,
  history,
}: {
  rankingHistory: Awaited<ReturnType<typeof getFighterRankingHistory>>;
  /** His UFC fights: the milestones of the chart. */
  history: FighterHistoryItem[];
}) {
  if (rankingHistory.length === 0) return null;
  return (
    <section className="band band--2" aria-labelledby="rk-t">
      <div className="wrap">
        <Rotulo
          id="rk-t"
          title="Trayectoria de ranking"
          meta={
            <>
              <b>Posición oficial en cada clasificación</b> · arriba es mejor · eje de tiempo real
            </>
          }
        />
        <RankingTrajectorySection history={rankingHistory} fights={history} />
      </div>
    </section>
  );
}
