import Link from "next/link";
import type { CSSProperties } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Pais } from "@/components/country-flag";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { fighterDisplayName } from "@/lib/fighter-display-name";
import { countryNameEs } from "@/lib/flags";
import { inferFighterGender } from "@/lib/fighter-silhouette";
import { formatRecord, formatStance, formatWeightClass } from "@/lib/format";
import type { FighterCardData } from "@/lib/types";

type FighterRosterCardProps = {
  fighter: FighterCardData;
  /** Best position in a division ranking (not P4P), for the grey plate «#2 · Mosca». */
  ranking?: { rank: number; division: string } | null;
  // The first cards are above the fold on desktop: their photo loads eagerly.
  priority?: boolean;
  /** Position in the grid: staggers the entrance (40 ms each, capped). */
  index?: number;
};

// Belt icon of the mock-up (i-belt), for the champion's plate.
function BeltIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M2 9.5h5M17 9.5h5M2 14.5h5M17 14.5h5" />
      <path d="M7 7.5h10v9H7z" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

// One card of the /fighters roster in the Retransmisión design (s22,
// final/luchadores.html, «tarjeta de plantilla con la foto en relieve»). The
// WHOLE card is a single link to the profile: its accessible name is just the
// fighter's name (aria-labelledby); the champion plate, the nickname and the
// details (record, division, nationality, stance) are its description. The
// photo is hidden from screen readers: its alt would only repeat the name.
//
// The stage (.fc__stage) is taller than the frame (.fc__frame starts --rise
// below its top): the photo fills the stage from the frame's base up, so the
// head breaks out over the frame. The stage clips the sides (overflow-x: clip).
// A current champion (owner, 29-oct-2026) gets the gilt line on the frame's
// base and the gold plate «Campeón» / «Campeona» mounted on it.
export function FighterRosterCard({ fighter, ranking = null, priority = false, index = 0 }: FighterRosterCardProps) {
  const nameId = `roster-card-${fighter.id}-name`;
  const nicknameId = `roster-card-${fighter.id}-nickname`;
  const detailsId = `roster-card-${fighter.id}-details`;
  const tagId = `roster-card-${fighter.id}-tag`;
  const countryId = `roster-card-${fighter.id}-country`;
  const country = countryNameEs(fighter.nationality);
  const weightClass = fighter.latestWeightClass ? formatWeightClass(fighter.latestWeightClass) : "Sin límite";
  const champion = fighter.isChampion;
  const female = inferFighterGender(fighter.name, fighter.latestWeightClass) === "female";
  const describedBy = [champion ? tagId : null, fighter.nickname ? nicknameId : null, country ? countryId : null, detailsId]
    .filter(Boolean)
    .join(" ");
  const style = { "--i": Math.min(index, 12) } as CSSProperties;

  return (
    <li className="fc-li" style={style}>
      <Link
        href={`/fighters/${fighter.id}`}
        aria-labelledby={nameId}
        aria-describedby={describedBy}
        data-testid="roster-card"
        data-champion={champion ? "true" : undefined}
        className={champion ? "fc fc--champ" : "fc"}
      >
        <div className="fc__stage" data-testid="roster-card-photo" aria-hidden="true">
          <span className="fc__frame" />
          <FighterHeadshot
            name={fighter.name}
            headshotUrl={fighter.headshotUrl}
            division={fighter.latestWeightClass}
            variant="relief"
            priority={priority}
            // R5: the card offers the ufc.com original too (srcset 256w/500w).
            // `sizes` = the width the PICTURE is painted at: the 1.6:1 face
            // covers the stage's height (214 px from 641 px, 150 below), so it
            // is 1.6 × that wide, whatever the card's width.
            quality="hd"
            sizes="(min-width: 641px) 343px, 240px"
            // Positioned with utilities: the headshot wrapper carries Tailwind's
            // `relative`, which a components-layer rule would lose to.
            className="fc__img absolute inset-0"
          />
        </div>
        <div className="fc__body">
          {champion ? (
            <span id={tagId} className="plate plate--gold fc__tag" data-champion-badge="">
              <BeltIcon />
              {female ? "Campeona" : "Campeón"}
            </span>
          ) : ranking ? (
            <span className="plate plate--dim fc__tag">
              #{ranking.rank} · {ranking.division}
            </span>
          ) : (
            <span className="fc__tag fc__tag--none" />
          )}
          {/* The line is kept even without a nickname, so the cards of a row align. */}
          <span className="fc__nick" id={fighter.nickname ? nicknameId : undefined}>
            {fighter.nickname ? `«${fighter.nickname}»` : null}
          </span>
          <span className="fc__name" id={nameId}>
            {/* u-i6e: «Bruno Silva · Peso Mosca» for a real homonym. */}
            {fighterDisplayName(fighter.name, fighter.homonymWeightClass)}
          </span>
          {/* banderas (the owner, 6-dic): the flag and the country in Spanish, on screen, under the
              name. NOT in .fc__meta (banderas review): there «Rusia Peso Wélter» took one line and
              «Brasil» / «Peso Paja (F)» two, so the records of a row stood 25 px apart at 360. Here its
              height goes into the space above the bottom-aligned meta, like a two-line name. The
              reader is told what the text is («Nacionalidad:», luchadores.spec). */}
          {country ? (
            <span className="fc__pais" id={countryId}>
              <span className="sr">Nacionalidad: </span>
              <Pais nationality={fighter.nationality} size="s" />
            </span>
          ) : null}
          <span className="fc__meta" id={detailsId}>
            <span className="num num-m">{formatRecord(fighter.wins, fighter.losses, fighter.draws)}</span>
            <span className="fc__div">{weightClass}</span>
            {/* Not on screen, but read out and searchable. */}
            <span className="sr">
              {`. Guardia: ${fighter.stance ? formatStance(fighter.stance) : "Desconocida"}`}
            </span>
          </span>
        </div>
        <span className="fc__go">
          <ArrowIcon />
        </span>
      </Link>
    </li>
  );
}
