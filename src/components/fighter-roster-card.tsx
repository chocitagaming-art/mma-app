import Link from "next/link";
import type { CSSProperties } from "react";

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
  /** A champion's division, short («Medio»), for the gold plate «Campeón · Medio». */
  title?: string | null;
  /**
   * «band»: a card of the band of champions over the cage (smaller photo, no
   * nickname and no division under the record: the gold plate already says it).
   */
  variant?: "roster" | "band";
  // The first cards are above the fold on desktop: their photo loads eagerly.
  priority?: boolean;
  /** Position in the grid: staggers the entrance (40 ms each, capped). */
  index?: number;
};

// One fighter of /fighters, option A of the owner (luchadores-a, 7-dic-2026,
// «Cromo sin caja»): NO box. The fighter, cut out, stands on a 2 px floor line
// (gold for a current champion, the rule colour for the rest; red on hover and
// with the keyboard's focus); the plate sits under the line, cut on its right
// («Campeón · Medio» in gold, «#1 · Gallo» in grey); then the nickname, the
// name, the country with its flag, the record and the division.
//
// The WHOLE card is a single link to the profile: its accessible name is just
// the fighter's name (aria-labelledby); the champion plate, the nickname, the
// country and the details (record, division, stance) are its description. The
// photo is hidden from screen readers: its alt would only repeat the name.
export function FighterRosterCard({
  fighter,
  ranking = null,
  title = null,
  variant = "roster",
  priority = false,
  index = 0,
}: FighterRosterCardProps) {
  const nameId = `roster-card-${fighter.id}-name`;
  const nicknameId = `roster-card-${fighter.id}-nickname`;
  const detailsId = `roster-card-${fighter.id}-details`;
  const tagId = `roster-card-${fighter.id}-tag`;
  const countryId = `roster-card-${fighter.id}-country`;
  const band = variant === "band";
  const country = countryNameEs(fighter.nationality);
  const weightClass = fighter.latestWeightClass ? formatWeightClass(fighter.latestWeightClass) : "Sin límite";
  const champion = fighter.isChampion;
  const female = inferFighterGender(fighter.name, fighter.latestWeightClass) === "female";
  const showNick = !band && Boolean(fighter.nickname);
  const describedBy = [champion ? tagId : null, showNick ? nicknameId : null, country ? countryId : null, detailsId]
    .filter(Boolean)
    .join(" ");
  const style = { "--i": Math.min(index, 12) } as CSSProperties;
  const className = ["fc", champion ? "fc--champ" : null, band ? "fc--band" : null].filter(Boolean).join(" ");

  return (
    <li className="fc-li" style={style}>
      <Link
        href={`/fighters/${fighter.id}`}
        aria-labelledby={nameId}
        aria-describedby={describedBy}
        data-testid="roster-card"
        data-champion={champion ? "true" : undefined}
        className={className}
      >
        <div className="fc__stage" data-testid="roster-card-photo" aria-hidden="true">
          <FighterHeadshot
            name={fighter.name}
            headshotUrl={fighter.headshotUrl}
            division={fighter.latestWeightClass}
            // Cut out on the floor line: the whole figure, anchored to the bottom.
            variant="cutout"
            priority={priority}
            // R5: the card offers the ufc.com original too (srcset 256w/500w).
            // `sizes` = the width the picture is painted at: the card's width.
            quality="hd"
            sizes={band ? "(min-width: 641px) 200px, 180px" : "(min-width: 641px) 320px, 180px"}
            // Positioned with utilities: the headshot wrapper carries Tailwind's
            // `relative`, which a components-layer rule would lose to.
            className="fc__img absolute inset-0"
          />
        </div>
        <span className="fc__suelo" aria-hidden="true" />
        {champion ? (
          <span id={tagId} className="plate plate--gold fc__tag" data-champion-badge="">
            {female ? "Campeona" : "Campeón"}
            {title ? ` · ${title}` : null}
          </span>
        ) : ranking ? (
          <span className="plate plate--dim fc__tag">
            #{ranking.rank} · {ranking.division}
          </span>
        ) : (
          <span className="fc__tag fc__tag--none" />
        )}
        {band ? null : (
          // The line is kept even without a nickname, so the cards of a row align.
          <span className="fc__nick" id={showNick ? nicknameId : undefined}>
            {showNick ? `«${fighter.nickname}»` : null}
          </span>
        )}
        <span className="fc__name" id={nameId}>
          {/* u-i6e: «Bruno Silva · Peso Mosca» for a real homonym. */}
          {fighterDisplayName(fighter.name, fighter.homonymWeightClass)}
        </span>
        {/* banderas (the owner, 6-dic): the flag and the country in Spanish, on screen, under the
            name; the reader is told what the text is («Nacionalidad:», luchadores.spec). */}
        {country ? (
          <span className="fc__pais" id={countryId}>
            <span className="sr">Nacionalidad: </span>
            <Pais nationality={fighter.nationality} size="s" />
          </span>
        ) : null}
        <span className="fc__meta" id={detailsId}>
          <span className="fc__rec">{formatRecord(fighter.wins, fighter.losses, fighter.draws)}</span>
          {/* In the band the gold plate already says the division: read out, not shown. */}
          <span className={band ? "sr" : "fc__div"}>{band ? `. ${weightClass}` : weightClass}</span>
          {/* Not on screen, but read out and searchable. */}
          <span className="sr">{`. Guardia: ${fighter.stance ? formatStance(fighter.stance) : "Desconocida"}`}</span>
        </span>
      </Link>
    </li>
  );
}
