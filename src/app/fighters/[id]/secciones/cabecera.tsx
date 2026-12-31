import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ExternalLink } from "lucide-react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { BackLink } from "@/components/broadcast/back-link";
import { ShareButton } from "@/components/share-button";
import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { ResultMark } from "@/components/broadcast/result-mark";
import { Pais } from "@/components/country-flag";
import { FavoriteToggle } from "@/components/favorites/favorite-toggle";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import { FighterSocialLinks } from "@/components/fighter/fighter-social-links";
import { Cartel } from "@/components/cartel";
import { PlateFace } from "@/components/plate-face";
import { computeDivisionHistory, formatDivisionStint, isRetired } from "@/lib/division-history";
import { fighterExternalLinks } from "@/lib/external-links";
import { buildRacha } from "@/lib/ficha-view";
import { HOMONYM_SEPARATOR, homonymSuffix } from "@/lib/fighter-display-name";
import { computeAge, formatUfcDebut, latestFight, resolveUfcDebut } from "@/lib/fighter-highlights";
import { inferFighterGender } from "@/lib/fighter-silhouette";
import { birthPlaceEs, countryNameEs } from "@/lib/flags";
import {
  formatDate,
  formatDivision,
  formatHeight,
  formatMethod,
  formatReach,
  formatRecord,
  formatStance,
  formatWeight,
  formatWeightClass,
} from "@/lib/format";
import { LONG_WORD, longestWordLength } from "@/lib/long-name";
import { promotionBadge } from "@/lib/promotion-badge";
import { buildFighterSocialLinks } from "@/lib/social-links";
import type { FighterHistoryItem } from "@/lib/types";

import { recordLabels, type FichaDetail, type FichaUpcomingBout } from "./comun";

// 1 · Presentation over the cage (.fh): «Luchadores» to go back, the plates,
// the name (the page's one h1), the record «Carrera» / «En la UFC», the
// actions; the fighter at full height in the middle; on the right the streak
// in squares (newest on the LEFT) under its «banda foco» with the page's one XL
// figure (d-7 «A + C»), the last fight
// and the way to the next one; the data strip at the foot. A debutant with no
// fight gets the empty state, never a row of zeros. Styles: ficha.css §1 and
// ficha-ac-cabecera.css.

function resultWord(result: FighterHistoryItem["result"]): string {
  return result === "win"
    ? "Victoria"
    : result === "loss"
      ? "Derrota"
      : result === "draw"
        ? "Empate"
        : "Sin resultado";
}

/** «Victoria», «Decisión unánime», «R5 5:00»: the round and its minute never part (no-break space). */
function lastFightBits(fight: FighterHistoryItem): string[] {
  const when = [fight.endRound != null ? `R${fight.endRound}` : null, fight.endTime].filter(Boolean).join("\u00a0");
  // a Set: a no contest is «Sin resultado» as a result and as a method; «—» is a method we do not have
  return [...new Set([resultWord(fight.result), formatMethod(fight.method), when])].filter((bit) => bit && bit !== "—");
}

export function CabeceraSection({
  detail,
  fullHistory,
  upcomingBouts,
  inHallOfFame = false,
}: {
  detail: FichaDetail;
  /** The whole career, UFC and ESPN (mergeFightHistories). */
  fullHistory: FighterHistoryItem[];
  upcomingBouts: FichaUpcomingBout[];
  /** In the Hall of Fame for the career (not for one fight): isRetired. */
  inHallOfFame?: boolean;
}) {
  const { fighter, history, ufcRecord } = detail;

  // The streak, divisions and «Debut en UFC» stay on the UFC history
  // (`history`): the ESPN rows have no stats and mix promotions.
  const racha = buildRacha(history);
  const age = computeAge(fighter.birthDate);
  // i7: the most recent fight, UFC or not.
  const lastFight = latestFight(history, detail.espnHistory);
  const isRegionalLastFight = lastFight?.origin === "espn";
  const lastRival = lastFight?.opponentName ?? "Oponente desconocido";
  const lastRivalLetters = longestWordLength(lastRival);
  const lastFightBadge = lastFight && isRegionalLastFight ? promotionBadge(lastFight) : null;
  const nextBout = upcomingBouts[0] ?? null;
  const nextRivalLetters = longestWordLength(nextBout?.opponentName ?? "confirmar");
  const division = detail.latestWeightClass ? formatWeightClass(detail.latestWeightClass) : null;
  // u-i6e: «· Peso Medio» after the name in the h1, only for a real homonym.
  const homonymLabel = homonymSuffix(detail.homonymWeightClass);
  // apellidos largos: counted on the name, not on the h1 (a homonym's carries «· Peso Medio»)
  const nameLetters = longestWordLength(fighter.name);
  // «Campeona» / «la campeona» on a woman's page (owner, 30-oct-2026).
  const isFemale = inferFighterGender(fighter.name, detail.latestWeightClass) === "female";

  const careerRecord = formatRecord(fighter.wins, fighter.losses, fighter.draws);
  const { ufcRecordLabel, ufcFights, fightsLabel } = recordLabels(ufcRecord, fullHistory);

  const retired = isRetired({ inHallOfFame, fights: fullHistory, hasUpcomingBout: upcomingBouts.length > 0 });
  const divisionStints = computeDivisionHistory(history, { retired });
  const externalLinks = fighterExternalLinks(fighter);
  const socialLinks = buildFighterSocialLinks(detail.socialProfiles, fighter.name);

  const ufcDebut = resolveUfcDebut({
    history,
    upcomingBouts,
    octagonDebut: fighter.octagonDebut,
  });

  // The data strip (.ttape): what is missing is left out, never a «—» (luch-10).
  const bioItems: { label: string; content: ReactNode }[] = [
    ...(fighter.heightCm ? [{ label: "Altura", content: formatHeight(fighter.heightCm) }] : []),
    ...(fighter.reachCm ? [{ label: "Alcance", content: formatReach(fighter.reachCm) }] : []),
    ...(fighter.legReachCm
      ? [{ label: "Alcance de pierna", content: formatReach(fighter.legReachCm) }]
      : []),
    ...(fighter.weightGrams ? [{ label: "Peso", content: formatWeight(fighter.weightGrams) }] : []),
    ...(age != null ? [{ label: "Edad", content: `${age} años` }] : []),
    ...(fighter.birthPlace ? [{ label: "Lugar de nacimiento", content: birthPlaceEs(fighter.birthPlace) }] : []),
    ...(fighter.trainsAt ? [{ label: "Gimnasio", content: fighter.trainsAt }] : []),
    // From our own fights, not ufc.com's octagon_debut: see resolveUfcDebut.
    ...(ufcDebut ? [{ label: "Debut en UFC", content: formatUfcDebut(ufcDebut) }] : []),
    ...(divisionStints.length > 1
      ? [
          {
            label: "Divisiones",
            content: (
              <span className="dvs">
                {divisionStints.map((stint, index) => (
                  <span key={index}>{formatDivisionStint(stint)}</span>
                ))}
              </span>
            ),
          },
        ]
      : []),
    // FE9: real external profiles (UFCStats/ESPN). With no known source, no row.
    ...(externalLinks.length > 0
      ? [
          {
            label: "Enlaces",
            content: (
              <span className="ttape__links">
                {externalLinks.map((link) => (
                  <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="ico" aria-hidden />
                    {link.label}
                  </a>
                ))}
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <section className="band jaula air encendida fh" aria-labelledby="h1">
      <div className="jaula__fondo" aria-hidden="true">
        <div className="jaula__luz"></div>
        <div className="jaula__cono"></div>
      </div>
      <div className="wrap fh__in">
        <div className="fh__id">
          <div className="volver">
            <BackLink href="/fighters" label="Luchadores" />
            <ShareButton path={`/fighters/${fighter.id}`} title={fighter.name} />
          </div>
          <div className="tags">
            {detail.ranking ? (
              detail.ranking.isChampion ? (
                <span className="plate plate--gold" data-testid="fighter-champion">
                  {isFemale ? "Campeona" : "Campeón"}
                </span>
              ) : (
                <span className="plate">{`#${detail.ranking.position} ${formatDivision(detail.ranking.division)}`}</span>
              )
            ) : null}
            {/* luch-10: a plate only for what is known, never one that announces a gap */}
            {division ? <span className="plate plate--dim">{division}</span> : null}
            {countryNameEs(fighter.nationality) ? (
              <span className="plate plate--dim">
                <Pais nationality={fighter.nationality} size="s" />
              </span>
            ) : null}
            {fighter.stance && /[a-z]/i.test(fighter.stance) ? (
              <span className="plate plate--dim">{`Guardia ${formatStance(fighter.stance).toLowerCase()}`}</span>
            ) : null}
          </div>
          {/* apellidos largos (banderas.html §4, option 3): from 11 letters in one word the
              letters narrow (ficha.css [data-long]); the box is the container --n is measured on */}
          <div className="fh__nmbox">
            <h1
              className="fh__name"
              id="h1"
              data-long={nameLetters >= LONG_WORD ? "" : undefined}
              style={{ "--n": nameLetters } as CSSProperties}
            >
              {fighter.name}
              {homonymLabel ? <span className="fh__homonym">{`${HOMONYM_SEPARATOR}${homonymLabel}`}</span> : null}
            </h1>
          </div>
          {fighter.nickname ? <p className="fh__nick">«{fighter.nickname}»</p> : null}
        </div>

        <div className="rec">
          <span className="num num-l rec__big">{careerRecord}</span>
          <div className="rec__lbl">
            <span className="lbl">Carrera · V-D-E</span>
            <span className="lbl" data-testid="ufc-record">
              {ufcFights > 0 ? (
                <>
                  En la UFC <b>{ufcRecordLabel}</b> · {fightsLabel}
                </>
              ) : (
                `Sin peleas en la UFC · ${fightsLabel}`
              )}
            </span>
          </div>
        </div>

        <div className="fh__acts">
          <div>
            <BroadcastLink href={`/enfrentamiento?red=${fighter.id}`} variant="go">
              Comparar luchador
            </BroadcastLink>
            <FavoriteToggle
              fighter={{
                id: fighter.id,
                name: fighter.name,
                headshotUrl: fighter.headshotUrl ?? null,
                nationality: fighter.nationality ?? null,
              }}
            />
          </div>
          <div>
            <a className="btn btn--line" href="#historial">
              Ver historial
              <ArrowIcon />
            </a>
            <FighterSocialLinks name={fighter.name} links={socialLinks} />
          </div>
        </div>

        <figure className="fh__photo">
          <FighterFullBody
            name={fighter.name}
            fullBodyUrl={fighter.fullBodyUrl ?? null}
            standingBodyUrl={fighter.standingBodyUrl ?? null}
            headshotUrl={fighter.headshotUrl}
            division={detail.latestWeightClass}
            variant="stage"
          />
        </figure>

        <div className="fh__side">
          {racha ? (
            <>
              {/* d-7 «A + C» (T1): the streak is the section's «banda foco». The
                  figure stays the page's one .num-xl, the direct child of
                  h2.racha-t (D1). D2: a losing streak keeps today's red, only
                  the frame is new. With no active streak, a band with no figure. */}
              {racha.kind ? (
                <FocoCifra
                  as="h2"
                  tone="key"
                  size="xl"
                  figure={racha.count}
                  title={racha.words}
                  className="racha-t"
                  ariaLabel={`${racha.count} ${racha.words}`}
                />
              ) : (
                <FocoCifra as="h2" tone="plain" title="Sin racha activa" className="racha-t racha-t--none" />
              )}
              <ol className="racha" aria-label="Últimas peleas en la UFC, de la más reciente a la más antigua">
                {racha.squares.map((square, index) => (
                  <li key={index} title={square.label}>
                    <span className="sr">{square.label}</span>
                    <span aria-hidden="true" className="racha__sq">
                      <ResultMark result={square.result} />
                    </span>
                    <small aria-hidden="true">{square.short}</small>
                  </li>
                ))}
              </ol>
              <p className="racha__dir">
                <ArrowIcon />
                La más reciente a la izquierda
              </p>
              {racha.text ? <p className="racha__txt">{racha.text}</p> : null}
            </>
          ) : (
            <div className="fh__empty" data-testid="fighter-debutant">
              <FocoCifra as="h2" tone="plain" title="Aún sin peleas en la UFC" className="racha-t racha-t--none" />
              <p className="racha__txt">
                {fullHistory.length > 0
                  ? "Su carrera fuera de la UFC está en el historial, más abajo. La racha y las estadísticas llegarán con su primera pelea en el octógono."
                  : "Todavía no hay peleas registradas. La racha y las estadísticas llegarán con su primera pelea en el octógono."}
              </p>
            </div>
          )}

          {lastFight ? (
            <div className="lastf" data-testid="last-fight">
              {/* Option B of the owner (13-dic): the rival's face on his blue plate, the
                  result's mark on its bottom left corner, off the face and the neck. */}
              <div className="lastf__row">
                <div className="lastf__face">
                  <PlateFace
                    name={lastRival}
                    headshotUrl={lastFight.opponentHeadshotUrl ?? null}
                    division={detail.latestWeightClass}
                    corner="blue"
                    className="lastf__pf"
                  />
                  <ResultMark result={lastFight.result} role="img" />
                </div>
                <div className="lastf__who">
                  <p className="lbl lastf__k">Última pelea</p>
                  {/* a long surname narrows its letters, as the h1 does (lib/long-name.ts) */}
                  <b
                    data-long={lastRivalLetters >= LONG_WORD ? "" : undefined}
                    style={{ "--n": lastRivalLetters } as CSSProperties}
                  >
                    {lastFight.opponentId ? (
                      <Link href={`/fighters/${lastFight.opponentId}`}>{lastRival}</Link>
                    ) : (
                      lastRival
                    )}
                  </b>
                  <span>
                    {/* banderas (banderas.html §3.4): the rival's flag and country first */}
                    {/* The «·» between them is .lastf__res::before: clipped when the result
                        starts its own line (ficha.css), never left hanging after the country. */}
                    {countryNameEs(lastFight.opponentNationality) ? (
                      <Pais nationality={lastFight.opponentNationality} size="s" />
                    ) : null}
                    <span className="lastf__res">
                      <span className="lastf__bits">
                        {lastFightBits(lastFight).map((bit) => (
                          <span key={bit}>{bit}</span>
                        ))}
                      </span>
                    </span>
                  </span>
                </div>
              </div>
              <p className="lastf__ev">
                {/* On air (always dark): the system's dim plate, not the
                    themed colours of the history's promotion badge. */}
                {lastFightBadge ? (
                  <span title={lastFightBadge.label} className="plate plate--dim lastf__org">
                    {lastFightBadge.label}
                  </span>
                ) : null}
                {lastFight.eventId ? (
                  <Link href={`/eventos/${lastFight.eventId}`}>{lastFight.eventName ?? "Evento desconocido"}</Link>
                ) : (
                  <span>{lastFight.eventName ?? "Evento desconocido"}</span>
                )}
                {/* The «·» sits in the gap before the date; when a long event name
                    pushes the date to its own line, it falls left of the box and is
                    clipped (ficha-ac-cabecera.css), never left opening the line. */}
                <span className="lastf__date">
                  <span className="lastf__sep" aria-hidden="true">
                    ·
                  </span>
                  {formatDate(lastFight.eventDate)}
                </span>
              </p>
              {/* The fightId of an ESPN row is fight_history_espn's, not
                  `fights`': /fights/{id} would open another fight. */}
              {isRegionalLastFight ? (
                <a className="lastf__go" href="#historial">
                  Ver en historial
                  <ArrowIcon />
                </a>
              ) : (
                <Link className="lastf__go" href={`/fights/${lastFight.fightId}`}>
                  Ver detalles de la pelea
                  <ArrowIcon />
                </Link>
              )}
            </div>
          ) : null}

          {nextBout ? (
            // [cartel] (owner, 13-dic, option C): the rival's bust on the field of
            // the corner they will really fight from, at the right of the words.
            <a className={nextBout.opponentName ? "nx nx--cartel afiche-caja" : "nx"} href="#proximo">
              <span className="nx__t">
                <span className="plate plate--tally">Próximo combate</span>
                <b
                  data-long={nextRivalLetters >= LONG_WORD ? "" : undefined}
                  style={{ "--n": nextRivalLetters } as CSSProperties}
                >
                  vs. {nextBout.opponentName ?? "oponente por confirmar"}
                </b>
                <span className="nx__d">{nextBout.when ?? formatDate(nextBout.eventDate)}</span>
                <small>{nextBout.eventName ?? "Evento por confirmar"}</small>
                <span className="nx__go">
                  {/* without a rival there is no face-off below, only the date */}
                  {nextBout.opponentName ? "Cara a cara" : "Ver el combate"}
                  <ArrowIcon />
                </span>
              </span>
              {nextBout.opponentName ? (
                <Cartel
                  name={nextBout.opponentName}
                  headshotUrl={nextBout.opponentHeadshotUrl}
                  division={detail.latestWeightClass}
                  corner={nextBout.corner === "red" ? "blue" : "red"}
                />
              ) : null}
            </a>
          ) : null}
        </div>
      </div>
      <div className="wrap">
        {bioItems.length > 0 ? (
          <dl className="ttape">
            {bioItems.map((item) => (
              <div key={item.label}>
                <dt className="lbl">{item.label}</dt>
                <dd className="num num-m">{item.content}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}
