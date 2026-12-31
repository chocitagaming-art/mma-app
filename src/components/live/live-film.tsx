import type { ReactNode } from "react";

import { FightFilm, type FightFilmProps } from "@/components/fight/fight-film";
import { buildFightTimeline } from "@/lib/fight-timeline";
import type { LiveExtras } from "@/lib/live-view-types";

// «LA PELÍCULA» OF /en-vivo WITH THE FIGHT ON. Since 31-dic-2026 it is the SAME
// piece as /fights/[id] and «el estelar» (fight-film.tsx, crece-6): the owner
// wants one film everywhere. The old one, an SVG of its own, was retired here.
//
// Every router.refresh() (20 s) brings the new samples. The player follows the
// end of the film unless the visitor has moved it, and `key` starts it afresh
// when the next fight comes on.

export type LiveFilmProps = Omit<FightFilmProps, "beside" | "acta" | "grip"> & {
  fightId: number;
  /** LiveExtras.bodies: the figures of the duel above; a corner without one falls back to its bust. */
  bodies?: LiveExtras["bodies"];
  /**
   * "full" (default): the one of «Combate a combate». "strip": only the player,
   * right under the video on phones (≤ 600 px, directo-pelicula.css), where the
   * full one hides it and keeps the headline, the legend and the bars.
   */
  part?: "full" | "strip";
  /** [t6-4] Only in the strip: the line of the pills («Asaltos con más golpes: …»), which on phones has no room above the video. */
  roundsLegend?: ReactNode;
};

/** The anchor of the strip's «Leyenda y detalle, más abajo ↓»: the heading of the full film's block (live-stats-band.tsx). */
export const FILM_DETAIL_ID = "pelicula-detalle";

export function LiveFilm({ fightId, bodies, part = "full", roundsLegend = null, red, blue, ...rest }: LiveFilmProps) {
  // while it is on there is no end to show, whatever a stray record says
  const film = rest.live ? { ...rest, endRound: null, endTime: null, method: null, winnerId: null } : rest;
  if (!buildFightTimeline(film.samples, red.id, blue.id)) return null;

  const figure = <FightFilm key={fightId} red={{ ...red, ...bodies?.red }} blue={{ ...blue, ...bodies?.blue }} {...film} />;
  if (part === "full") return figure;
  return (
    <div className="fstrip">
      <div className="blk-h">
        <h3>La película</h3>
      </div>
      {figure}
      {roundsLegend}
      <a className="fstrip__more" href={`#${FILM_DETAIL_ID}`}>
        Leyenda y detalle, más abajo ↓
      </a>
    </div>
  );
}
