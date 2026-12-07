import Link from "next/link";

import { Pais } from "@/components/country-flag";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { RankingBodyPhoto } from "@/components/ranking-body-photo";
import { RankingListToggle } from "@/components/ranking-list-toggle";
import { inferFighterGender } from "@/lib/fighter-silhouette";
import { NEW_ENTRY, recordOf } from "@/lib/ranking-headlines";
import { divisionJump } from "@/lib/ranking-jumps";
import { cn } from "@/lib/utils";
import type { DivisionRanking, RankingEntry } from "@/lib/types";

// The /clasificacion card in the Retransmisión design (s22,
// final/clasificacion.html): a division is a heading over an ink rule, the
// champion in the gold frame and the top 15 as broadcast rows (number · face
// in relief · name · record · movement). The styles live in
// app/clasificacion/clasificacion.css. On a phone a list shows its first five
// and «Ver del 6 al 15» opens the rest (ranking-list-toggle.tsx).
//
// Sharpness = file px / painted px × DPR. Chromium and WebKit pick the FIRST
// srcset candidate whose density reaches the DPR (measured 21-oct), so the
// ufc.com 256 copy is kept while painted width × DPR ≤ 256 and the 500
// original is taken above that. The face is painted as tall as below, and as
// wide as its own 1.6:1 makes it (cropped at the sides to its column):
//   rows      58 px tall → 93 wide (54 → 86 on a phone): the original at 3x
//             only. Pound for pound wears the half-body photo; its face
//             fallback is 82 → 132 (50 → 80 on a phone)
//   champion 124 px tall → 198 wide (100 → 160 on a phone): the original from 2x
// The phone breakpoint is the CSS one (max-width: 700px), so `sizes` is exact.
const ROW_PHOTO_SIZES = "(max-width: 700px) 86px, 93px";
const P4P_ROW_PHOTO_SIZES = "(max-width: 700px) 80px, 132px";
// d-8: the champion's cut-out is painted up to 190 px wide on a phone too.
const CHAMPION_PHOTO_SIZES = "(max-width: 700px) 190px, 198px";

// The rows a phone shows before «Ver del 6 al 15».
export const PHONE_VISIBLE_ROWS = 5;

// Pound for pound (owner's option B, 28-nov): the rows wear the half-body
// photo (ranking-body-photo.tsx), and the first three, on screen when the
// page lands, load at once; the rest lazily.
const P4P_EAGER_ROWS = 3;

// The cut-out COVERS its column, anchored to the bottom, instead of being
// contained in a box wider than it: the ufc.com face is 1.6:1 with clear
// sides, so the sides it loses are empty, and no part of the image box sticks
// out over the text next to it (axe could not decide the contrast of the
// champion's nickname under a box that overflowed its column). ufc.com's tall
// full-body shots keep FighterHeadshot's own fit (head to waist, from the top).
function coverFit(url: string | null): string | undefined {
  return url?.includes("athlete_bio_full_body") ? undefined : "object-cover object-bottom";
}

// The champion without a box (d-8): nothing to fill any more, so the whole
// cut-out, standing on the gold rule. Cover cropped the shoulders and the belt.
function championFit(url: string | null): string | undefined {
  return url?.includes("athlete_bio_full_body") ? undefined : "object-contain object-bottom";
}

// Never colour alone (DESIGN.md): up is a filled triangle, down a hollow one,
// new a plate and «no change» a dash. One accessible name for the whole mark.
function Movement({ change }: { change: number | null }) {
  if (change == null || change === 0) {
    return (
      <span className="mv mv--eq" role="img" aria-label="sin cambios">
        <i />
      </span>
    );
  }
  if (change >= NEW_ENTRY) {
    return (
      <span className="mv mv--new" role="img" aria-label="nuevo en el ranking">
        <span className="plate plate--line">Nuevo</span>
      </span>
    );
  }
  const up = change > 0;
  const count = Math.abs(change);
  return (
    <span
      className={up ? "mv mv--up" : "mv mv--down"}
      role="img"
      aria-label={`${up ? "sube" : "baja"} ${count} ${count === 1 ? "posición" : "posiciones"}`}
    >
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        {up ? <path d="M12 5.5 20 18.5H4z" fill="currentColor" /> : <path d="M12 18.5 20 5.5H4z" />}
      </svg>
      {count}
    </span>
  );
}

function BeltIcon() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 9.5h5M17 9.5h5M2 14.5h5M17 14.5h5" />
      <path d="M7 7.5h10v9H7z" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

// The fighter's name, the ONE link of a row (or of the champion block). Its
// ::after is stretched over the whole row, so the face and the empty space are
// clickable too, while the accessible name stays the fighter's name. The
// keyboard ring is drawn on that ::after: 2 px around the whole row.
function FighterName({ entry, className }: { entry: RankingEntry; className: string }) {
  if (!entry.fighterId) return <span className={className}>{entry.fighterName}</span>;
  return (
    <Link href={`/fighters/${entry.fighterId}`} className={className}>
      {entry.fighterName}
    </Link>
  );
}

// The division on a pound-for-pound row's gold plate: «Gallo», not the jump
// bar's «Gallo (F)», which says twice what «Campeona» already says
// (final/clasificacion.html: «Campeona · Gallo»).
function plateDivision(belt: DivisionRanking): string {
  return divisionJump(belt.division, belt.label).short.replace(/\s*\(F\)$/, "");
}

function ChampionBlock({ champion, division }: { champion: RankingEntry; division: string }) {
  const championRecord = recordOf(champion);
  // «Campeona» in the women's divisions (owner, 30-oct-2026), with the rule of
  // the /fighters cards (champion-badge.tsx): the slug says «womens_».
  const female = inferFighterGender(champion.fighterName, division) === "female";
  return (
    <div data-testid="ranking-champion" className="ch ranking-champion">
      {/* d-8 (owner, 7-dic-2026, option A): no box behind the head any more
          (the grey frame of the old site). The cut-out stands, whole, on the
          gold rule that is the block's bottom border, as on /fighters. Hidden
          from screen readers: the name link already says who it is. */}
      <span className="ch__ph" data-testid="ranking-champion-photo" aria-hidden="true">
        <FighterHeadshot
          name={champion.fighterName}
          headshotUrl={champion.headshotUrl}
          division={division}
          variant="cutout"
          quality="hd"
          sizes={CHAMPION_PHOTO_SIZES}
          className="ch__cut"
          imageClassName={championFit(champion.headshotUrl)}
        />
      </span>
      <div className="ch__txt">
        <span className="plate plate--gold" data-champion-label>
          <BeltIcon />
          {female ? "Campeona" : "Campeón"}
        </span>
        <FighterName entry={champion} className="ch__name" />
        {champion.nickname ? <span className="ch__nick">«{champion.nickname}»</span> : null}
        {championRecord || champion.nationality ? (
          <span className="ch__rec">
            {/* banderas (6-dic): the flag and the country in Spanish */}
            <Pais nationality={champion.nationality} />
            {championRecord ? <span className="num num-m">{championRecord}</span> : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function RankingDivisionCard({
  division,
  title,
  champions,
  rankedDivisions,
}: {
  division: DivisionRanking;
  // The heading, when the band above already names the group: the pound-for-
  // pound band says «Libra por libra», its two lists «Masculino» / «Femenino».
  title?: string;
  // Pound for pound: every current champion by fighter id, so a row says
  // «Campeón · Wélter» on a gold plate.
  champions?: Map<number, DivisionRanking>;
  // Pound for pound: the division each fighter is ranked in
  // (rankedDivisionById), so a row without a belt says it on a dim plate.
  rankedDivisions?: Map<number, DivisionRanking>;
}) {
  const { label, champion, ranked } = division;
  const p4p = champions != null;
  const listId = `${divisionJump(division.division, label).anchor}-l`;
  const female = division.division.startsWith("womens_");
  const caption = p4p
    ? `Top ${ranked.length}`
    : champion
      ? `${female ? "Campeona" : "Campeón"} y ${ranked.length}`
      : `Título vacante · ${ranked.length}`;

  return (
    <div data-testid="ranking-card" data-division={division.division} className="dv ranking-card">
      <div className="dv__h">
        {/* tabIndex -1: the jump bar (ranking-jump-bar.tsx) moves the focus
            here after a jump, so Tab carries on inside this card. */}
        <h3 tabIndex={-1} data-jump-heading>
          {title ?? label}
        </h3>
        <span className="lbl">{caption}</span>
      </div>

      {champion ? <ChampionBlock champion={champion} division={division.division} /> : null}

      <ol className={cn("rks", p4p && "rks--p4p")} id={listId}>
        {ranked.map((entry, index) => {
          const rank = index + 1;
          const entryRecord = recordOf(entry);
          const belt = entry.fighterId != null ? champions?.get(entry.fighterId) : undefined;
          const home = !belt && entry.fighterId != null ? rankedDivisions?.get(entry.fighterId) : undefined;
          return (
            <li
              key={`${index}-${entry.fighterId ?? entry.fighterName}`}
              data-testid="ranking-row"
              className={cn(
                "rk ranking-row",
                p4p && "rk--mc",
                rank === 1 && "rk--1",
                belt && "rk--champ",
                index >= PHONE_VISIBLE_ROWS && "rk--x",
              )}
            >
              <span className={cn("rk__n num", p4p ? "num-l" : "num-m")}>{rank}</span>
              {/* The cut-out stands on the row line; its head rises a touch
                  over the row above: the relief. */}
              <span
                className={cn("rk__ph", p4p && "rk__ph--mc")}
                data-testid="ranking-row-photo"
                aria-hidden="true"
              >
                {p4p ? (
                  // Pound for pound: from the head to the waist, the belt in
                  // sight on a champion (final/v2/clasificacion-medio-cuerpo.html).
                  <RankingBodyPhoto
                    name={entry.fighterName}
                    fullBodyUrl={entry.fullBodyUrl}
                    headshotUrl={entry.headshotUrl}
                    division={division.division}
                    eager={index < P4P_EAGER_ROWS}
                    faceSizes={P4P_ROW_PHOTO_SIZES}
                    faceClassName="rk__cut"
                    faceImageClassName={coverFit(entry.headshotUrl)}
                  />
                ) : (
                  <FighterHeadshot
                    name={entry.fighterName}
                    headshotUrl={entry.headshotUrl}
                    division={division.division}
                    variant="cutout"
                    quality="hd"
                    sizes={ROW_PHOTO_SIZES}
                    className="rk__cut"
                    imageClassName={coverFit(entry.headshotUrl)}
                  />
                )}
              </span>
              <span className="rk__who">
                <FighterName entry={entry} className="rk__name" />
                {p4p && entry.nickname ? <span className="rk__nick">«{entry.nickname}»</span> : null}
                <span className="rk__sub">
                  {/* banderas (6-dic): flag + country on screen in the divisions too */}
                  {p4p ? null : <Pais nationality={entry.nationality} size="s" className="rk__pais" />}
                  {belt ? (
                    <span className="plate plate--gold">
                      <BeltIcon />
                      {inferFighterGender(entry.fighterName, belt.division) === "female" ? "Campeona" : "Campeón"}
                      <span className="plate__div"> · {plateDivision(belt)}</span>
                    </span>
                  ) : home ? (
                    <span className="plate plate--dim">{plateDivision(home)}</span>
                  ) : null}
                  {p4p ? (
                    // The flag and the country, beside the plate too (mockup).
                    <Pais nationality={entry.nationality} className="rk__pais" />
                  ) : belt ? null : (
                    entryRecord ? <span className="rk__r">{entryRecord}</span> : null
                  )}
                </span>
              </span>
              {p4p ? <span className="rk__rec num num-m">{entryRecord}</span> : null}
              <Movement change={entry.rankChange} />
            </li>
          );
        })}
      </ol>
      {ranked.length > PHONE_VISIBLE_ROWS ? (
        <RankingListToggle listId={listId} from={PHONE_VISIBLE_ROWS + 1} to={ranked.length} />
      ) : null}
    </div>
  );
}
