import Link from "next/link";

import { Pais } from "@/components/country-flag";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { fightCountLabel } from "@/lib/fight-count";
import { countryNameEs } from "@/lib/flags";
import { formatRecord, formatStance, formatWeightClass } from "@/lib/format";
import type { FighterCardData } from "@/lib/types";

// The face, a 1.6:1 cut-out standing on the row's line (the ufc.com face's own
// proportion, so it fills the box): 128×80, and 80×50 on a phone. Same cut as
// the `p4r__ph` rules of retransmision.css («d-3 Libra por libra»), so `sizes`
// is exact: a retina screen takes the 500w original (owner, 29-oct: «las
// cabezas más grandes y nítidas»).
const PHOTO_SIZES = "(max-width: 600px) 80px, 128px";

/** «Peso Paja (F)» → «Paja»: inside a champion plate, and the (F) says nothing in the women's tab. */
function divisionLabel(weightClass: string | null): string | null {
  if (!weightClass) {
    return null;
  }
  return formatWeightClass(weightClass).replace(/\s*\(F\)$/, "");
}

function BeltIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M2 9h6M16 9h6M2 15h6M16 15h6" />
      <rect x="8" y="6" width="8" height="12" rx="1.5" />
    </svg>
  );
}

// The rows of one pound-for-pound list (final/v2/portada.html §7 `.p4p > .pr`):
// number in --n-l (gold for a champion), the face, name, nickname and plate,
// and the record in --n-m with its fight count. The whole row is the link to
// the fighter page (the name's ::after); «Comparar» sits above it.
export function P4PList({ fighters, female }: { fighters: FighterCardData[]; female: boolean }) {
  return (
    <ol className="p4l">
      {fighters.map((fighter, index) => {
        const champion = fighter.isChampion;
        const division = divisionLabel(fighter.latestWeightClass);
        const fights = fightCountLabel(fighter);
        const stance = fighter.stance ? formatStance(fighter.stance) : null;
        return (
          <li
            key={fighter.id}
            className={champion ? "p4r p4r--champ" : "p4r"}
            data-p4p-row=""
            data-champion={champion ? "true" : undefined}
          >
            <span className="p4r__n num num-l" aria-hidden="true">
              {index + 1}
            </span>
            {/* Hidden from screen readers: the link already says the name. */}
            <div className="p4r__ph" data-p4p-photo="" aria-hidden="true">
              <FighterHeadshot
                name={fighter.name}
                headshotUrl={fighter.headshotUrl}
                division={fighter.latestWeightClass}
                variant="cutout"
                quality="hd"
                sizes={PHOTO_SIZES}
                className="p4r__img"
              />
            </div>
            <div className="p4r__who">
              <Link className="p4r__name" href={`/fighters/${fighter.id}`}>
                {fighter.name}
              </Link>
              {fighter.nickname ? <p className="p4r__nick">«{fighter.nickname}»</p> : null}
              <p className="p4r__sub">
                {champion ? (
                  <span className="plate plate--gold" data-champion-badge="">
                    <BeltIcon />
                    {female ? "Campeona" : "Campeón"}
                    {/* portada-11 (owner, 14-dic): the division on the phone too */}
                    {division ? ` · ${division.replace(/^Peso /, "")}` : null}
                  </span>
                ) : division ? (
                  <span className="plate plate--dim">{division}</span>
                ) : null}
                {/* banderas (the owner, 6-dic): flag + country in Spanish («Rusia», not «Russia») */}
                {countryNameEs(fighter.nationality) ? (
                  <span className="p4r__meta">
                    <Pais nationality={fighter.nationality} />
                  </span>
                ) : null}
                {/* hidden ≤ 600 px: it fell alone on a line of its own */}
                {stance ? <span className="p4r__meta p4r__meta--stance">{stance}</span> : null}
              </p>
            </div>
            <div className="p4r__rec">
              <span className="num num-m">{formatRecord(fighter.wins, fighter.losses, fighter.draws)}</span>
              {/* The total comes from the SAME record shown beside it (fight-count.ts). */}
              {fights ? <span data-fight-count="">{fights}</span> : null}
              <Link className="p4r__cmp" href={`/enfrentamiento?red=${fighter.id}`} aria-label={`Comparar a ${fighter.name}`}>
                Comparar
              </Link>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
