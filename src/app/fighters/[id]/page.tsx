import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { ChevronDown, ExternalLink, Play } from "lucide-react";

import { BackLink } from "@/components/broadcast/back-link";
import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { Racha, ResultMark } from "@/components/broadcast/result-mark";
import { ResultsTicker } from "@/components/broadcast/results-ticker";
import { Rotulo } from "@/components/broadcast/rotulo";
import { TickerShorts } from "@/components/broadcast/ticker-shorts";
import { Fig } from "@/components/broadcast/titular";
import { Pais } from "@/components/country-flag";
import { FavoriteToggle } from "@/components/favorites/favorite-toggle";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { FighterSocialLinks } from "@/components/fighter/fighter-social-links";
import { RankingTrajectorySection } from "@/components/fighter/ranking-trajectory-section";
import { StrikeSilhouetteAir, StrikeSilhouetteHeadline } from "@/components/fighter/strike-silhouette-air";
import { FocoBand } from "@/components/fighter/foco-band";
import { NextBoutFaceOff } from "@/components/fight/fight-face-off";
import { UpcomingBouts } from "@/components/fighter/upcoming-bouts";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { computeDivisionHistory, formatDivisionStint } from "@/lib/division-history";
import { fighterExternalLinks } from "@/lib/external-links";
import { birthPlaceEs, countryNameEs } from "@/lib/flags";
import { LONG_WORD, longestWordLength } from "@/lib/long-name";
import { mergeFightHistories } from "@/lib/fight-history";
import {
  buildRacha,
  fighterPercentiles,
  finishHeadline,
  historyHeadline,
  performanceHeadline,
} from "@/lib/ficha-view";
import { HOMONYM_SEPARATOR, fighterDisplayName, homonymSuffix } from "@/lib/fighter-display-name";
import { inferFighterGender } from "@/lib/fighter-silhouette";
import {
  computeAge,
  countCareerFinishes,
  formatUfcDebut,
  latestFight,
  resolveFinishHighlights,
  resolveUfcDebut,
} from "@/lib/fighter-highlights";
import {
  formatControlTime,
  formatDate,
  formatDivision,
  formatHeight,
  formatMethod,
  formatNewsCategory,
  formatReach,
  formatRecord,
  formatStance,
  formatWeight,
  formatWeightClass,
} from "@/lib/format";
import { promotionBadge, titlePlate } from "@/lib/promotion-badge";
import { getLastEventResults } from "@/lib/queries/events";
import {
  controlTileNote,
  getFighterDetail,
  getFighterStrikeProfile,
  getFighterUpcomingBouts,
} from "@/lib/queries/fighters";
import { fighterRankLabel } from "@/lib/fighter-rank";
import { nextBoutDetail } from "@/lib/next-bout-detail";
import { getFightDetail } from "@/lib/queries/fights";
import { getFighterRankingHistory, getRankings } from "@/lib/queries/rankings";
import { getSkillRadarEntries } from "@/lib/queries/skill-radar";
import { buildResultsTicker } from "@/lib/results-ticker";
import { parseId } from "@/lib/route-params";
import { buildFighterSocialLinks } from "@/lib/social-links";
import { buildFighterJsonLd, serializeJsonLd } from "@/lib/structured-data";
import type { FighterHistoryItem } from "@/lib/types";
import { getUfcShorts, type UfcShortsList } from "@/lib/ufc-shorts";
import { resolveFightVideoUrl } from "@/lib/video";

import "./ficha.css";
import "../../ficha-silueta.css";
import "../../ficha-ranking.css";

// /fighters/[id] in the Retransmisión design (s22, tanda 4, «ficha-orden»;
// final/ficha.html, DESIGN.md §12), top to bottom:
//   0. The results ticker with its «▶ Shorts» (owner decision 2, 27-nov).
//   1. Presentation over the cage (.fh): «Luchadores» to go back, the plates,
//      the name (the page's one h1), the record «Carrera» / «En la UFC», the
//      actions; the fighter at full height in the middle; on the right the
//      streak in squares (newest on the LEFT) with the page's one XL figure,
//      the last fight and the way to the next one; the data strip at the foot.
//      A debutant with no fight gets the empty state, never a row of zeros.
//   2. Next bouts. 3. Performance (UFC only) with the percentiles against his
//      division. 4. How he wins: CAREER against UFC only, labelled (i7).
//   5. Strike silhouette. 6. Ranking trajectory. 7. The whole history, UFC and
//      outside it, with event and video per fight. 8. «Conoce a…». 9. News.
// Red only for «Comparar luchador» and the next-bout plate; gold only for a
// champion and a title fight.

type FighterDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: FighterDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const fighterId = parseId(id);
  const detail = fighterId != null ? await getFighterDetail(fighterId) : null;

  // Sin ficha la página es un "no encontrado" que Next ya marca con noindex:
  // ponerle canónica sería decirle a Google que ESA es la versión buena de algo
  // que no existe.
  if (!detail) {
    return {
      title: "Luchador no encontrado",
    };
  }

  // u-i6e: a real homonym says which one in the tab and in the results page:
  // «Bruno Silva · Peso Medio».
  const displayName = fighterDisplayName(detail.fighter.name, detail.homonymWeightClass);
  return {
    title: displayName,
    description: `Historial de peleas y estadísticas agregadas de rendimiento de ${displayName}.`,
    // Canónica con el id NUMÉRICO ya parseado, no con el texto de la ruta:
    // /fighters/06493 y /fighters/006493 sirven la MISMA ficha con un 200
    // (comprobado en producción el 28-jul-2026), y sin esto Google ve varias
    // páginas idénticas compitiendo entre sí. Relativa a propósito: el
    // metadataBase del layout compone la absoluta a partir de SITE_URL.
    alternates: { canonical: `/fighters/${fighterId}` },
  };
}

/** The «▶ Shorts» of the ticker: it waits for YouTube on its own, inside a Suspense. */
async function ShortsSlot({ shorts }: { shorts: Promise<UfcShortsList> }) {
  const list = await shorts;
  return (
    <TickerShorts
      shorts={list.shorts.slice(0, 8).map(({ id, title, thumbnail }) => ({ id, title, thumbnail }))}
    />
  );
}

function resultWord(result: FighterHistoryItem["result"]): string {
  return result === "win"
    ? "Victoria"
    : result === "loss"
      ? "Derrota"
      : result === "draw"
        ? "Empate"
        : "Sin resultado";
}

const widthVar = (value: string) => ({ "--w": value }) as CSSProperties;

/** A meter with the 50 % mark (final/ficha.html «Precisión y defensa»). */
function Meter({ label, value, helper }: { label: string; value: number; helper: string }) {
  const percent = Math.round(Math.min(Math.max(value, 0), 1) * 100);
  return (
    <div className="meter">
      <div className="meter__h">
        <b>{label}</b>
        <span className="num num-m">{percent} %</span>
      </div>
      <div className="meter__track" role="img" aria-label={`${label}: ${percent} %`}>
        <span className="meter__fill" style={widthVar(`${percent}%`)} />
      </div>
      <small>{helper}</small>
    </div>
  );
}

type WinSegment = { kind: "ko" | "sub" | "dec" | "oth"; value: number; text: string };

/** One bar of «Cómo gana»: ink = KO, hatched = submission, plate = decision. */
function WinBar({ label, segments }: { label: string; segments: WinSegment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const shown = segments.filter((segment) => segment.value > 0);
  return (
    <div
      className="wbar__bar"
      role="img"
      aria-label={`${label}: ${segments.map((segment) => `${segment.value} ${segment.text}`).join(", ")}`}
    >
      {shown.map((segment) => (
        <span
          key={segment.kind}
          className={`seg seg--${segment.kind}`}
          style={widthVar(`${((segment.value / total) * 100).toFixed(2)}%`)}
        >
          <b>
            {segment.value} {segment.text}
          </b>
        </span>
      ))}
    </div>
  );
}

const es1 = (value: number) => value.toFixed(1).replace(".", ",");
const es2 = (value: number) => value.toFixed(2).replace(".", ",");
const share = (part: number, whole: number) => `${((part / whole) * 100).toFixed(2)}%`;

export default async function FighterDetailPage({
  params,
}: FighterDetailPageProps) {
  const { id } = await params;
  const fighterId = parseId(id);

  if (fighterId == null) {
    notFound();
  }

  // YouTube can take up to 5 s cold: the shorts go in their own Suspense and
  // nothing else waits for them (same pattern as the home's hero).
  const shortsPromise = getUfcShorts();
  const upcomingPromise = getFighterUpcomingBouts(fighterId);
  // s22 «cara-a-cara-unico»: the next bout is drawn as THE face-off, from the
  // same FightDetail as /fights/[id] (cached 60 s there too: not raised). It is
  // chained to the bouts INSIDE the Promise.all (not one more trip after it),
  // and if it fails the page does not: the next bout goes back to the
  // UpcomingBouts list, as before the face-off.
  const nextFightPromise = nextBoutDetail(upcomingPromise, getFightDetail);
  const [detail, strikeProfile, upcomingBouts, rankingHistory, lastEvent, radarEntries, nextFight, rankings] =
    await Promise.all([
      getFighterDetail(fighterId),
      getFighterStrikeProfile(fighterId),
      upcomingPromise,
      getFighterRankingHistory(fighterId),
      getLastEventResults(),
      getSkillRadarEntries(),
      nextFightPromise,
      // Cached 1 h and never throws (empty on failure): the «· #9» of the plates.
      getRankings(),
    ]);

  if (!detail) {
    notFound();
  }

  const {
    fighter,
    aggregateStats,
    history,
    news,
    defenseStats,
    winMethods,
    rateStats,
    ufcRecord,
  } = detail;

  // S3-G: the history list shows the WHOLE career (UFC + Bellator/regionals via
  // ESPN). The streak, divisions, stats and «Debut en UFC» stay on the UFC
  // history (`history`): the ESPN rows have no stats and mix promotions.
  const fullHistory = mergeFightHistories(history, detail.espnHistory);
  const racha = buildRacha(history);
  const age = computeAge(fighter.birthDate);
  // i7: the most recent fight, UFC or not.
  const lastFight = latestFight(history, detail.espnHistory);
  const isRegionalLastFight = lastFight?.origin === "espn";
  const lastFightBadge = lastFight && isRegionalLastFight ? promotionBadge(lastFight) : null;
  const nextBout = upcomingBouts[0] ?? null;
  const division = detail.latestWeightClass ? formatWeightClass(detail.latestWeightClass) : null;
  // u-i6e: «· Peso Medio» after the name in the h1, only for a real homonym.
  const homonymLabel = homonymSuffix(detail.homonymWeightClass);
  // apellidos largos: counted on the name, not on the h1 (a homonym's carries «· Peso Medio»)
  const nameLetters = longestWordLength(fighter.name);
  // «Campeona» / «la campeona» on a woman's page (owner, 30-oct-2026).
  const isFemale = inferFighterGender(fighter.name, detail.latestWeightClass) === "female";

  const careerRecord = formatRecord(fighter.wins, fighter.losses, fighter.draws);
  const ufcRecordLabel = formatRecord(ufcRecord.wins, ufcRecord.losses, ufcRecord.draws);
  const ufcFights = ufcRecord.wins + ufcRecord.losses + ufcRecord.draws;
  const fightsLabel = `${fullHistory.length} ${fullHistory.length === 1 ? "pelea registrada" : "peleas registradas"}`;

  const divisionStints = computeDivisionHistory(history);
  const externalLinks = fighterExternalLinks(fighter);
  const socialLinks = buildFighterSocialLinks(detail.socialProfiles, fighter.name);

  // i7 «ficha honesta»: the CAREER figures, null when unknown or impossible.
  const finish = resolveFinishHighlights(
    {
      winsByKo: fighter.winsByKo,
      winsBySubmission: fighter.winsBySubmission,
      firstRoundFinishes: fighter.firstRoundFinishes,
    },
    countCareerFinishes(fullHistory),
    fighter.wins,
  );
  const finishTitle = finishHeadline(finish, fighter.wins);
  const careerBreakdown =
    finish.winsByKo != null && finish.winsBySubmission != null && fighter.wins > 0
      ? {
          ko: finish.winsByKo,
          sub: finish.winsBySubmission,
          dec: Math.max(fighter.wins - finish.winsByKo - finish.winsBySubmission, 0),
        }
      : null;

  const perfTitle = performanceHeadline(rateStats);
  const hasUfcStats = aggregateStats.totalFightStats > 0;
  const percentiles = fighterPercentiles(radarEntries, fighter.id);
  const histTitle = historyHeadline(fullHistory);
  const ticker = buildResultsTicker(lastEvent);

  const ufcDebut = resolveUfcDebut({
    history,
    upcomingBouts,
    octagonDebut: fighter.octagonDebut,
  });

  // The data strip (.ttape): optional fields are left out when missing, no gaps.
  const bioItems: { label: string; content: ReactNode }[] = [
    { label: "Altura", content: formatHeight(fighter.heightCm) },
    { label: "Alcance", content: formatReach(fighter.reachCm) },
    ...(fighter.legReachCm != null
      ? [{ label: "Alcance de pierna", content: formatReach(fighter.legReachCm) }]
      : []),
    { label: "Peso", content: formatWeight(fighter.weightGrams) },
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

  const jsonLd = serializeJsonLd(
    buildFighterJsonLd({
      id: fighter.id,
      name: fighter.name,
      nickname: fighter.nickname,
      headshotUrl: fighter.headshotUrl,
      // banderas: what Google reads says the country in Spanish too
      nationality: countryNameEs(fighter.nationality),
      birthDate: fighter.birthDate,
      // the same «Atlanaul, Dagestan (Rusia)» the page shows (banderas review, 6-dic)
      birthPlace: birthPlaceEs(fighter.birthPlace),
      heightCm: fighter.heightCm,
      trainsAt: fighter.trainsAt,
      instagramUrl: detail.socialProfiles.instagramUrl,
      xUrl: detail.socialProfiles.xUrl,
      wins: fighter.wins,
      losses: fighter.losses,
      draws: fighter.draws,
    }),
  );

  // 🪤 The control time is NOT always the fighter's total: `sum()` ignores
  // NULLs, so on 38 pages it is the sum of SOME of his sheets. The note says so
  // (controlTileNote), and its two kinds exclude each other.
  const controlNote = controlTileNote(
    rateStats.controlShare,
    aggregateStats.controlTimeSeconds,
    aggregateStats.fightsWithControl,
    aggregateStats.totalFightStats,
  );
  const perFightMax = Math.max(rateStats.sigStrikesLandedPerFight, rateStats.sigStrikesAbsorbedPerFight, 0.0001);

  const renderHistoryRow = (fight: FighterHistoryItem) => {
    const badge = promotionBadge(fight);
    // [b-regionales]: «Título LFA» for another promotion's belt, «Título» for the UFC one
    const plate = titlePlate(fight);
    const isUfcRow = fight.origin !== "espn";
    return (
      <li
        key={`${fight.origin ?? "ufc"}-${fight.fightId}`}
        className={fight.result === "loss" ? "hr hr--loss" : "hr"}
        data-origin={fight.origin ?? "ufc"}
      >
        <ResultMark result={fight.result} />
        <div className="hr__who">
          <b>
            {fight.opponentId ? (
              <Link href={`/fighters/${fight.opponentId}`}>
                {fight.opponentName ?? "Oponente desconocido"}
              </Link>
            ) : (
              (fight.opponentName ?? "Oponente desconocido")
            )}
            {/* banderas: the rival's flag and country */}
            <Pais nationality={fight.opponentNationality} size="s" className="hr__pais" />
            {fight.isTitleFight ? (
              <span className="plate plate--gold hr__tit" aria-label={plate.label} title={plate.label}>
                <span>{plate.text}</span>
              </span>
            ) : null}
          </b>
          <span className="hr__ev">
            {/* UFC rows: an ink outline, not the red tint (red only means
              action, live or result; and 3.95:1 on the light band). The
              other promotions keep their colours (promotion-badge.ts). */}
          <span title={badge.label} className={`org ${isUfcRow ? "org--ufc" : badge.className}`}>
              <span>{badge.label}</span>
            </span>
            {fight.eventId ? (
              <Link href={`/eventos/${fight.eventId}`}>{fight.eventName ?? "Evento desconocido"}</Link>
            ) : (
              <span>{fight.eventName ?? "Evento desconocido"}</span>
            )}
          </span>
        </div>
        <span className="hr__info">
          <span className="hr__m">{formatMethod(fight.method)}</span>
          <span className="hr__t">
            {fight.endRound != null ? `R${fight.endRound}` : "—"}
            {fight.endTime ? ` · ${fight.endTime}` : ""}
          </span>
          <span className="hr__d">{formatDate(fight.eventDate)}</span>
        </span>
        <span className="hr__acts">
          <a
            className="hr__video"
            href={resolveFightVideoUrl(
              fight.videoUrl,
              fighter.name,
              fight.opponentName ?? "",
              fight.eventName ?? undefined,
            )}
            target="_blank"
            rel="noreferrer"
            aria-label={`Ver el combate ${fighter.name} vs ${fight.opponentName ?? "oponente"}`}
          >
            <Play className="ico" aria-hidden />
            Vídeo
          </a>
          {isUfcRow ? (
            <Link
              className="hr__go"
              href={`/fights/${fight.fightId}`}
              aria-label={`Ver la pelea contra ${fight.opponentName ?? "su rival"} del ${formatDate(fight.eventDate)}`}
            >
              <ArrowIcon />
            </Link>
          ) : null}
        </span>
      </li>
    );
  };

  return (
    // .no-watermark: the avatar watermark of body::after (globals.css) is covered
    // by the bands on every pixel here (0 pixels differ, 390/1440, both themes,
    // 30-nov), but it was still downloaded first, 210 KB at high priority.
    <div className="ficha no-watermark">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      {ticker ? (
        <ResultsTicker
          label={ticker.label}
          detail={ticker.detail}
          items={ticker.items}
          slot={
            <Suspense fallback={null}>
              <ShortsSlot shorts={shortsPromise} />
            </Suspense>
          }
        />
      ) : null}

      {/* 1 · Presentation: the fighter at full height, under the spotlight. */}
      <section className="band jaula air encendida fh" aria-labelledby="h1">
        <div className="jaula__fondo" aria-hidden="true">
          <div className="jaula__luz"></div>
          <div className="jaula__cono"></div>
        </div>
        <div className="wrap fh__in">
          <div className="fh__id">
            <BackLink href="/fighters" label="Luchadores" />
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
              <span className="plate plate--dim">{division ?? "Categoría no disponible"}</span>
              <span className="plate plate--dim">
                <Pais nationality={fighter.nationality} size="s" fallback="Nacionalidad no disponible" />
              </span>
              <span className="plate plate--dim">
                {fighter.stance && /[a-z]/i.test(fighter.stance) ? `Guardia ${formatStance(fighter.stance).toLowerCase()}` : "Guardia desconocida"}
              </span>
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
                {racha.kind ? (
                  <h2 className="titular racha-t" aria-label={`${racha.count} ${racha.words}`}>
                    <b className="num num-xl">{racha.count}</b>
                    <span>{racha.words}</span>
                  </h2>
                ) : (
                  <h2 className="titular racha-t racha-t--none">Sin racha activa</h2>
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
                <h2 className="titular racha-t racha-t--none">Aún sin peleas en la UFC</h2>
                <p className="racha__txt">
                  {fullHistory.length > 0
                    ? "Su carrera fuera de la UFC está en el historial, más abajo. La racha y las estadísticas llegarán con su primera pelea en el octógono."
                    : "Todavía no hay peleas registradas. La racha y las estadísticas llegarán con su primera pelea en el octógono."}
                </p>
              </div>
            )}

            {lastFight ? (
              <div className="lastf" data-testid="last-fight">
                <p className="lbl lastf__k">Última pelea</p>
                <div className="lastf__row">
                  <ResultMark result={lastFight.result} />
                  <FighterHeadshot
                    name={lastFight.opponentName ?? "Oponente desconocido"}
                    headshotUrl={lastFight.opponentHeadshotUrl ?? null}
                    division={detail.latestWeightClass}
                    size="sm"
                  />
                  <div className="lastf__who">
                    <b>
                      {lastFight.opponentId ? (
                        <Link href={`/fighters/${lastFight.opponentId}`}>
                          {lastFight.opponentName ?? "Oponente desconocido"}
                        </Link>
                      ) : (
                        (lastFight.opponentName ?? "Oponente desconocido")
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
                        {resultWord(lastFight.result)} · {formatMethod(lastFight.method)}
                        {lastFight.endRound != null ? ` · R${lastFight.endRound}` : ""}
                        {lastFight.endTime ? ` ${lastFight.endTime}` : ""}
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
                  <span aria-hidden="true">·</span>
                  <span>{formatDate(lastFight.eventDate)}</span>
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
              <a className="nx" href="#proximo">
                <span>
                  <span className="plate plate--tally">Próximo combate · {formatDate(nextBout.eventDate)}</span>
                  <b>vs. {nextBout.opponentName ?? "oponente por confirmar"}</b>
                  <small>{nextBout.eventName ?? "Evento por confirmar"}</small>
                </span>
                <ArrowIcon />
              </a>
            ) : null}
          </div>
        </div>
        <div className="wrap">
          <dl className="ttape">
            {bioItems.map((item) => (
              <div key={item.label}>
                <dt className="lbl">{item.label}</dt>
                <dd className="num num-m">{item.content}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 2 · Next bouts (function 3.38: always, with or without news). The
          first one is the face-off (final/ficha.html §2): the same component
          as the fight page and /enfrentamiento. The rest, listed under it. */}
      {nextFight ? (
        <NextBoutFaceOff
          fight={nextFight}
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
              <UpcomingBouts
                bouts={nextFight ? upcomingBouts.slice(1) : upcomingBouts}
                division={detail.latestWeightClass}
              />
            </div>
          </div>
        </section>
      ) : null}

      {/* 3 · Performance: UFC only (fight_stats). */}
      <section className="band" aria-labelledby="pf-t">
        <div className="wrap">
          <Rotulo
            id="pf-t"
            title="Perfil de rendimiento"
            meta={
              <>
                <b>Solo peleas UFC</b>
                {hasUfcStats
                  ? ` · ${aggregateStats.totalFightStats} ${aggregateStats.totalFightStats === 1 ? "pelea con estadísticas" : "peleas con estadísticas"}`
                  : ""}
                {rateStats.timedFightsCount > 0
                  ? ` · media de ${formatControlTime(Math.round(rateStats.avgFightSeconds))} por pelea`
                  : ""}
              </>
            }
          />
          {hasUfcStats ? (
            <>
              {perfTitle ? (
                <p className="titular titular--b">
                  {perfTitle.pre} <b>{perfTitle.figure}</b> {perfTitle.text}
                </p>
              ) : null}
              <div className="perf">
                <div>
                  <h3 className="sub">Duelo de golpeo</h3>
                  <div className="duel__row">
                    <div className="duel__v">
                      <span className="num num-l">{es1(rateStats.sigStrikesLandedPerFight)}</span>
                      <p>
                        golpes significativos <b>conectados</b> por pelea
                      </p>
                    </div>
                    <span className="lbl duel__k">vs</span>
                    <div className="duel__v duel__v--r">
                      <span className="num num-l">{es1(rateStats.sigStrikesAbsorbedPerFight)}</span>
                      <p>
                        <b>recibidos</b> por pelea
                      </p>
                    </div>
                  </div>
                  <div
                    className="dbar"
                    role="img"
                    aria-label={`Por pelea conecta ${es1(rateStats.sigStrikesLandedPerFight)} y recibe ${es1(rateStats.sigStrikesAbsorbedPerFight)} golpes significativos`}
                  >
                    <span className="a" style={widthVar(share(rateStats.sigStrikesLandedPerFight, perFightMax))} />
                    <span className="b" style={widthVar(share(rateStats.sigStrikesAbsorbedPerFight, perFightMax))} />
                  </div>
                  <div className="dbar-cap">
                    <span>Conecta (lleno)</span>
                    <span>Recibe (hueco)</span>
                  </div>
                  <dl className="minis">
                    <div>
                      <dt>knockdowns</dt>
                      <dd className="num num-m">{aggregateStats.knockdowns}</dd>
                    </div>
                    <div>
                      <dt>intentos de sumisión</dt>
                      <dd className="num num-m">{aggregateStats.submissionAttempts}</dd>
                    </div>
                    <div>
                      <dt>derribos conseguidos</dt>
                      <dd className="num num-m">{aggregateStats.takedownsLanded}</dd>
                    </div>
                    <div>
                      <dt>
                        tiempo de control
                        {controlNote === null
                          ? ""
                          : controlNote.kind === "share"
                            ? ` (${controlNote.percent} % del combate)`
                            : ` (solo de ${controlNote.of} de sus ${controlNote.total} actas)`}
                      </dt>
                      <dd className="num num-m">{formatControlTime(aggregateStats.controlTimeSeconds)}</dd>
                    </div>
                    {rateStats.timedFightsCount > 0 ? (
                      <>
                        <div>
                          <dt>golpes conectados por minuto (SLpM)</dt>
                          <dd className="num num-m">{es2(rateStats.slpm)}</dd>
                        </div>
                        <div>
                          <dt>golpes recibidos por minuto (SApM)</dt>
                          <dd className="num num-m">{es2(rateStats.sapm)}</dd>
                        </div>
                        <div>
                          <dt>derribos cada 15 min</dt>
                          <dd className="num num-m">{es2(rateStats.takedownsPer15Min)}</dd>
                        </div>
                        <div>
                          <dt>sumisiones cada 15 min</dt>
                          <dd className="num num-m">{es2(rateStats.submissionAttemptsPer15Min)}</dd>
                        </div>
                      </>
                    ) : null}
                  </dl>
                </div>
                <div>
                  <h3 className="sub">Precisión y defensa</h3>
                  {aggregateStats.sigStrikesAttempted > 0 ? (
                    <Meter
                      label="Precisión de golpeo"
                      value={aggregateStats.sigStrikeAccuracy}
                      helper={`${aggregateStats.sigStrikesLanded} conectados de ${aggregateStats.sigStrikesAttempted} intentados`}
                    />
                  ) : null}
                  {/* A meter with no denominator is not drawn: «0 %» when
                      nobody tried says the opposite of what happened. */}
                  {defenseStats.strikingDefense !== null ? (
                    <Meter
                      label="Defensa de golpeo"
                      value={defenseStats.strikingDefense}
                      helper={`le conectaron ${defenseStats.oppSigStrikesLanded} de ${defenseStats.oppSigStrikesAttempted}`}
                    />
                  ) : null}
                  {defenseStats.takedownDefense !== null ? (
                    <Meter
                      label="Defensa de derribo"
                      value={defenseStats.takedownDefense}
                      helper={`le derribaron ${defenseStats.oppTakedownsLanded} de ${defenseStats.oppTakedownsAttempted} intentos`}
                    />
                  ) : null}
                  {aggregateStats.takedownsAttempted > 0 ? (
                    <Meter
                      label="Precisión de derribo"
                      value={aggregateStats.takedownAccuracy}
                      helper={`${aggregateStats.takedownsLanded} conseguidos de ${aggregateStats.takedownsAttempted} intentos`}
                    />
                  ) : null}
                  {/* 🪤 «en UFC» is not decoration: submission attempts only
                      exist in fight_stats (UFC), and the history below merges
                      PRIDE, Bellator and WSOF. */}
                  {defenseStats.submissionDefense !== null ? (
                    <Meter
                      label="Defensa de sumisión"
                      value={defenseStats.submissionDefense}
                      helper={`${defenseStats.oppSubmissionAttempts - defenseStats.submissionsLost} de ${defenseStats.oppSubmissionAttempts} superados en UFC`}
                    />
                  ) : null}
                  <p className="note">La marca del centro de cada barra es el 50 %.</p>
                </div>
              </div>

              <div className="pctl" data-testid="fighter-percentiles">
                <h3 className="sub">
                  Percentiles{" "}
                  {percentiles ? <small>frente a su división · {percentiles.divisionLabel}</small> : null}
                </h3>
                {percentiles ? (
                  <>
                    <ol className="pctl__list">
                      {percentiles.axes.map((axis) => (
                        <li key={axis.key}>
                          <span className="pctl__k">{axis.label}</span>
                          <span className="meter__track" aria-hidden="true">
                            <span className="meter__fill" style={widthVar(`${axis.value}%`)} />
                          </span>
                          <span className="num num-m">{axis.value}</span>
                        </li>
                      ))}
                    </ol>
                    <p className="note">
                      Percentil de 0 a 100 entre los luchadores de su categoría con 3 o más peleas UFC con estadísticas:
                      un {percentiles.axes[0].value} en golpeo quiere decir que supera al {percentiles.axes[0].value} % de
                      ellos.
                    </p>
                  </>
                ) : (
                  <p className="empty">
                    Aún no tiene tres peleas en la UFC con estadísticas: sin percentiles frente a su división todavía.
                  </p>
                )}
              </div>
            </>
          ) : (
            <p className="empty" data-testid="perf-empty">
              Todavía no hay estadísticas de la UFC de {fighter.name}. Llegarán con su primera pelea en el octógono.
            </p>
          )}
        </div>
      </section>

      {/* 4 · How he wins: CAREER against UFC only, labelled (i7). */}
      <section className="band band--2" aria-labelledby="w-t">
        <div className="wrap">
          <Rotulo
            id="w-t"
            title="Cómo gana"
            meta={
              <>
                Victorias por método · <b>carrera</b> frente a <b>solo UFC</b>
              </>
            }
          />
          {finishTitle ? (
            <p className="titular titular--b">
              <b>{finishTitle.figure}</b> {finishTitle.text}
              {finishTitle.tail ? `. ${finishTitle.tail}` : ""}
            </p>
          ) : null}
          {careerBreakdown || winMethods.total > 0 || fighter.wins > 0 ? (
            <div className="wins">
              <div>
                {careerBreakdown ? (
                  <div className="wbar" data-testid="wins-career">
                    <h3 className="sub">
                      Carrera <small>{fighter.wins} victorias</small>
                    </h3>
                    <WinBar
                      label="Carrera"
                      segments={[
                        { kind: "ko", value: careerBreakdown.ko, text: "KO" },
                        { kind: "sub", value: careerBreakdown.sub, text: "sum." },
                        { kind: "dec", value: careerBreakdown.dec, text: "dec." },
                      ]}
                    />
                  </div>
                ) : (
                  <p className="empty" data-testid="wins-career-unknown">
                    {fighter.wins === 1
                      ? "Sin desglose fiable de su victoria de carrera: preferimos no inventar ceros."
                      : `Sin desglose fiable de sus ${fighter.wins} victorias de carrera: preferimos no inventar ceros.`}
                  </p>
                )}
                {winMethods.total > 0 ? (
                  <div className="wbar" data-testid="wins-ufc">
                    <h3 className="sub">
                      Solo UFC <small>{winMethods.total} victorias</small>
                    </h3>
                    <WinBar
                      label="Solo UFC"
                      segments={[
                        { kind: "ko", value: winMethods.koTko, text: "KO/TKO" },
                        { kind: "sub", value: winMethods.submission, text: "sum." },
                        { kind: "dec", value: winMethods.decision, text: "dec." },
                        { kind: "oth", value: winMethods.other, text: "otras" },
                      ]}
                    />
                  </div>
                ) : null}
                {careerBreakdown || winMethods.total > 0 ? (
                  <div className="wbar__legend">
                    <span>
                      <i className="k"></i>KO / TKO
                    </span>
                    <span>
                      <i className="s"></i>Sumisión
                    </span>
                    <span>
                      <i className="d"></i>Decisión
                    </span>
                    {winMethods.other > 0 ? (
                      <span>
                        <i className="o"></i>Otras (descalificación…)
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {careerBreakdown ? (
                  <p className="note">Decisiones de la carrera = victorias − KO − sumisiones.</p>
                ) : null}
              </div>
              <div className="fact" data-testid="first-round">
                {finish.firstRoundFinishes != null ? (
                  <>
                    <span className="num num-l">{finish.firstRoundFinishes}</span>
                    <p>
                      <b>finalizaciones en el primer asalto</b> en su carrera profesional
                      {careerBreakdown ? `, de sus ${careerBreakdown.ko + careerBreakdown.sub} finalizaciones` : ""}.
                    </p>
                  </>
                ) : (
                  <p>
                    <b>Finalizaciones en el primer asalto:</b> sin dato fiable de su carrera.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="empty">Aún no tiene victorias registradas.</p>
          )}
        </div>
      </section>

      {/* 5 · Strike silhouette (UFC), on a cage band whose spotlight comes on as it scrolls in. */}
      {hasUfcStats ? (
        <FocoBand labelledBy="sl-t">
          <Rotulo id="sl-t" title="Silueta de golpes" meta="Dónde golpea y dónde le golpean · golpes significativos UFC" />
          <StrikeSilhouetteHeadline profile={strikeProfile} />
          <StrikeSilhouetteAir profile={strikeProfile} />
        </FocoBand>
      ) : null}

      {/* 6 · Ranking trajectory. */}
      {rankingHistory.length > 0 ? (
        <section className="band band--2" aria-labelledby="rk-t">
          <div className="wrap">
            <Rotulo
              id="rk-t"
              title="Trayectoria de ranking"
              meta="Posición oficial en cada clasificación · arriba es mejor · eje de tiempo real"
            />
            {/* d-13b: headline, tabs, chart and milestones from his rows (ficha-ranking.css). */}
            <RankingTrajectorySection history={rankingHistory} fights={history} />
          </div>
        </section>
      ) : null}

      {/* 7 · The whole history: UFC and outside it, with event and video. */}
      <section className="band" id="historial" aria-labelledby="hs-t">
        <div className="wrap">
          <Rotulo
            id="hs-t"
            title="Historial"
            meta={
              <>
                {ufcFights > 0 ? (
                  <>
                    Récord UFC <b>{ufcRecordLabel}</b> ·{" "}
                  </>
                ) : null}
                {fightsLabel} · UFC y otras promociones
              </>
            }
          />
          {fullHistory.length ? (
            <>
              {histTitle ? (
                <p className="titular titular--b">
                  <Fig tone={histTitle.tone}>{histTitle.figure}</Fig> {histTitle.text}
                </p>
              ) : null}
              <Racha
                results={fullHistory.slice(0, 10).map((fight) => fight.result)}
                label="Últimas diez peleas, de la más reciente a la más antigua"
              />
              <div className="fs-legend">
                <span>
                  <ResultMark result="win" />
                  Victoria
                </span>
                <span>
                  <ResultMark result="loss" />
                  Derrota
                </span>
                <span className="racha__dir">
                  <ArrowIcon />
                  La más reciente a la izquierda
                </span>
              </div>
              <p className="note">
                La carrera completa: UFC y también Bellator u otras promociones (vía ESPN). Las estadísticas de la ficha
                solo cuentan peleas UFC.
              </p>
              {/* The ten most recent in sight; the rest of the career folded
                  (in the DOM, so nothing is lost without JavaScript). */}
              <ol className="hist" data-testid="fight-history">
                {fullHistory.slice(0, 10).map(renderHistoryRow)}
              </ol>
              {fullHistory.length > 10 ? (
                <details className="hist-more">
                  <summary className="btn btn--line">
                    Ver el historial completo · {fightsLabel}
                    <ChevronDown className="ico" aria-hidden />
                  </summary>
                  <ol className="hist hist--rest" start={11}>
                    {fullHistory.slice(10).map(renderHistoryRow)}
                  </ol>
                </details>
              ) : null}
            </>
          ) : (
            <p className="empty" data-testid="history-empty">
              Sin peleas registradas.
            </p>
          )}
        </div>
      </section>

      {/* 8 · «Conoce a…», folded. */}
      {detail.fighterFacts.length > 0 || detail.fighterQa.length > 0 ? (
        <section className="band band--2 band--tight" id="info" aria-labelledby="ab-t">
          <div className="wrap">
            <details className="more">
              <summary className="rotulo more__s">
                <span className="rotulo__w">
                  <h2 className="rotulo__t" id="ab-t">
                    {`Conoce a ${fighter.name}`}
                  </h2>
                </span>
                <span className="rotulo__m">
                  {[
                    detail.fighterFacts.length > 0
                      ? `${detail.fighterFacts.length} ${detail.fighterFacts.length === 1 ? "dato" : "datos"}`
                      : null,
                    detail.fighterQa.length > 0
                      ? `${detail.fighterQa.length} ${detail.fighterQa.length === 1 ? "pregunta" : "preguntas"}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" y ")}{" "}
                  · publicados por la UFC, en español
                </span>
                <ChevronDown className="ico more__i" aria-hidden />
              </summary>
              <div className="about">
                {detail.fighterFacts.length > 0 ? (
                  <div>
                    <h3 className="sub">Datos del luchador</h3>
                    <ul className="facts">
                      {detail.fighterFacts.map((fact, index) => (
                        <li key={index}>{fact}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {detail.fighterQa.length > 0 ? (
                  <div>
                    <h3 className="sub">Preguntas y respuestas</h3>
                    <div className="faq">
                      {detail.fighterQa.map((item, index) => (
                        <details key={index}>
                          <summary>
                            {item.q}
                            <ChevronDown className="ico" aria-hidden />
                          </summary>
                          <p className="faq__a">{item.a}</p>
                        </details>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </details>
          </div>
        </section>
      ) : null}

      {/* 9 · News about him. */}
      <section className="band" aria-labelledby="nw-t">
        <div className="wrap">
          <Rotulo
            id="nw-t"
            title="Noticias"
            meta={`Artículos que mencionan a ${fighter.name}, del más reciente al más antiguo`}
          />
          {news.length ? (
            <ul className="news" data-testid="fighter-news">
              {news.map((article) => (
                <li key={article.id} className="news__i">
                  <p className="news__tags">
                    <span className="plate plate--dim">{formatNewsCategory(article.category)}</span>
                    <span className="lbl">{article.source ?? "Fuente desconocida"}</span>
                    <span className="lbl">{formatDate(article.publishedAt)}</span>
                  </p>
                  <h3 className="news__h">
                    <a href={article.url} target="_blank" rel="noreferrer">
                      {article.headline}
                    </a>
                  </h3>
                  <p className="news__s">
                    {article.summary?.length
                      ? article.summary.length > 180
                        ? `${article.summary.slice(0, 180).trimEnd()}…`
                        : article.summary
                      : "No hay resumen disponible para este artículo."}
                  </p>
                  <a className="news__go" href={article.url} target="_blank" rel="noreferrer">
                    Leer artículo
                    <ArrowIcon />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty" data-testid="news-empty">
              Aún no hay artículos de noticias relacionados con este luchador.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
