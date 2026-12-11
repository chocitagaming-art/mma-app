import type { ComponentProps } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { NextBoutFaceOff } from "@/components/fight/fight-face-off";
import { UpcomingBouts } from "@/components/fighter/upcoming-bouts";
import { fighterRankLabel } from "@/lib/fighter-rank";
import type { getRankings } from "@/lib/queries/rankings";

import type { FichaDetail, FichaUpcomingBout } from "./comun";

// 2 · Next bouts (function 3.38: always, with or without news). The first one
// is the face-off (final/ficha.html §2): the same component as the fight page
// and /enfrentamiento. The rest, listed under it («Más combates anunciados»).
// Styles: ficha.css and ficha-ac-proximo.css.

export type NextFight = ComponentProps<typeof NextBoutFaceOff>["fight"];

// `fighterId` finds his corner (d-7, D3): his figure in «Favorito de las casas».
export function ProximoSection({
  fighterId,
  nextFight,
  upcomingBouts,
  rankings,
  division,
}: {
  /** Whose page this is: his corner in the next bout is not always the red one (D3). */
  fighterId: number;
  /** The first upcoming bout as a FightDetail; null when it failed or there is none. */
  nextFight: NextFight | null;
  upcomingBouts: FichaUpcomingBout[];
  /** Cached 1 h and never throws (empty on failure): the «· #9» of the plates. */
  rankings: Awaited<ReturnType<typeof getRankings>>;
  division: FichaDetail["latestWeightClass"];
}) {
  return (
    <>
      {nextFight ? (
        <NextBoutFaceOff
          fight={nextFight}
          fighterId={fighterId}
          count={upcomingBouts.length}
          ranks={{
            red: fighterRankLabel(rankings, nextFight.red.id, nextFight.weightClass),
            blue: fighterRankLabel(rankings, nextFight.blue.id, nextFight.weightClass),
          }}
        />
      ) : null}
      {upcomingBouts.length > (nextFight ? 1 : 0) ? (
        <section className="band band--2" id={nextFight ? "mas-combates" : "proximo"} aria-labelledby="px2-t">
          <div className="wrap">
            <Rotulo
              id="px2-t"
              title={nextFight ? "Más combates anunciados" : "Próximos combates"}
              // With the face-off above, the total is already in ITS meta: here
              // the count is of the cards listed under this title.
              meta={
                nextFight ? undefined : (
                  <>
                    <b>
                      {upcomingBouts.length} {upcomingBouts.length === 1 ? "anunciado" : "anunciados"}
                    </b>{" "}
                    · según el calendario actual
                  </>
                )
              }
            />
            {/* Older card components keep the card surface they were
                measured on (contrast.test.ts, axe). */}
            <div className="legacy">
              <UpcomingBouts bouts={nextFight ? upcomingBouts.slice(1) : upcomingBouts} division={division} />
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
