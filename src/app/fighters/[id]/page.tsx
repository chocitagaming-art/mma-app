import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Suspense } from "react";

import { ResultsTicker } from "@/components/broadcast/results-ticker";
import { TickerShorts } from "@/components/broadcast/ticker-shorts";
import { fighterDisplayName } from "@/lib/fighter-display-name";
import { mergeFightHistories } from "@/lib/fight-history";
import { countryNameEs, birthPlaceEs } from "@/lib/flags";
import { getLastEventResults } from "@/lib/queries/events";
import { getFighterDetail, getFighterStrikeProfile, getFighterUpcomingBouts } from "@/lib/queries/fighters";
import { nextBoutDetail } from "@/lib/next-bout-detail";
import { getFightDetail } from "@/lib/queries/fights";
import { getFighterRankingHistory, getRankings } from "@/lib/queries/rankings";
import { getSkillRadarEntries } from "@/lib/queries/skill-radar";
import { buildResultsTicker } from "@/lib/results-ticker";
import { parseId } from "@/lib/route-params";
import { buildFighterJsonLd, serializeJsonLd } from "@/lib/structured-data";
import { getUfcShorts, type UfcShortsList } from "@/lib/ufc-shorts";

import { CabeceraSection } from "./secciones/cabecera";
import { ComoGanaSection } from "./secciones/como-gana";
import { ConoceSection } from "./secciones/conoce";
import { HistorialSection } from "./secciones/historial";
import { NoticiasSection } from "./secciones/noticias";
import { ProximoSection } from "./secciones/proximo";
import { RankingSection } from "./secciones/ranking";
import { RendimientoSection } from "./secciones/rendimiento";
import { SiluetaSection } from "./secciones/silueta";

import "./ficha.css";
import "../../ficha-silueta.css";
import "../../ficha-ranking.css";
// d-7 «A + C»: the shared pieces (the «banda foco», the blue hatch), then one
// sheet per section, all AFTER ficha.css (same layer: the later file wins).
import "./ficha-foco.css";
import "./ficha-ac-cabecera.css";
import "./ficha-ac-proximo.css";
import "./ficha-ac-rendimiento.css";
import "./ficha-ac-como-gana.css";
import "./ficha-ac-silueta.css";
import "./ficha-ac-ranking.css";
import "./ficha-ac-historial.css";
import "./ficha-ac-noticias.css";

// /fighters/[id] in the Retransmisión design (s22, tanda 4, «ficha-orden»;
// final/ficha.html, DESIGN.md §12), top to bottom:
//   0. The results ticker with its «▶ Shorts» (owner decision 2, 27-nov).
//   1. Presentation over the cage (.fh). 2. Next bouts. 3. Performance (UFC
//   only) with the percentiles against his division. 4. How he wins: CAREER
//   against UFC only, labelled (i7). 5. Strike silhouette. 6. Ranking
//   trajectory. 7. The whole history, UFC and outside it, with event and video
//   per fight. 8. «Conoce a…». 9. News.
// d-7 (T0): this file only loads the data and puts the sections in order; each
// section draws itself in secciones/, from everything it will need as props.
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

  const { fighter } = detail;
  // S3-G: the history list shows the WHOLE career (UFC + Bellator/regionals via
  // ESPN). The streak, divisions, stats and «Debut en UFC» stay on the UFC
  // history (`detail.history`): the ESPN rows have no stats and mix promotions.
  const fullHistory = mergeFightHistories(detail.history, detail.espnHistory);
  const ticker = buildResultsTicker(lastEvent);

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

      <CabeceraSection detail={detail} fullHistory={fullHistory} upcomingBouts={upcomingBouts} />
      <ProximoSection
        fighterId={fighter.id}
        nextFight={nextFight}
        upcomingBouts={upcomingBouts}
        rankings={rankings}
        division={detail.latestWeightClass}
      />
      <RendimientoSection
        fighter={fighter}
        aggregateStats={detail.aggregateStats}
        rateStats={detail.rateStats}
        defenseStats={detail.defenseStats}
        radarEntries={radarEntries}
      />
      <ComoGanaSection fighter={fighter} fullHistory={fullHistory} winMethods={detail.winMethods} />
      <SiluetaSection profile={strikeProfile} hasUfcStats={detail.aggregateStats.totalFightStats > 0} />
      <RankingSection rankingHistory={rankingHistory} history={detail.history} />
      <HistorialSection fighter={fighter} fullHistory={fullHistory} ufcRecord={detail.ufcRecord} />
      <ConoceSection fighterName={fighter.name} facts={detail.fighterFacts} qa={detail.fighterQa} />
      <NoticiasSection fighterName={fighter.name} news={detail.news} />
    </div>
  );
}
