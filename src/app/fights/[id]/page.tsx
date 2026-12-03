import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Rotulo } from "@/components/broadcast/rotulo";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import { FightPageFaceOff, showsModelBlock } from "@/components/fight/fight-face-off";
import { FightOddsLine } from "@/components/fight/fight-odds";
import { FightGrip } from "@/components/fight/fight-grip";
import { FightOfficials } from "@/components/fight/officials";
import { FightTimeline } from "@/components/fight/fight-timeline";
import { RoundByRound } from "@/components/fight/round-by-round";
import { SkillRadarChart } from "@/components/fight/skill-radar";
import { FightPredictionProvider, MarketModelComparison } from "@/components/market-model-comparison";
import { marketFavorite } from "@/lib/odds";
import { getFightGripStats } from "@/lib/queries/fight-grip";
import { getFightDetail, getFightRoundStats } from "@/lib/queries/fights";
import { getFightSampleSeries } from "@/lib/queries/live";
import { getSkillRadarEntries } from "@/lib/queries/skill-radar";
import { parseId } from "@/lib/route-params";
import { buildFightRadar } from "@/lib/skill-radar";
import { buildFightStatRows, buildRadarRows, skillRadarNotice } from "@/lib/tale-tape";
import { parseYouTubeId } from "@/lib/video";

type FightDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: FightDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const fightId = parseId(id);
  const fight = fightId != null ? await getFightDetail(fightId) : null;

  // Sin combate la página es un "no encontrado" que Next ya marca con noindex:
  // ponerle canónica sería decirle a Google que ESA es la versión buena de algo
  // que no existe.
  if (!fight) {
    return {
      title: "Pelea no encontrada",
    };
  }

  return {
    title: `${fight.red.name} vs ${fight.blue.name}`,
    description: `Resultado de la pelea y comparación de estadísticas para ${fight.red.name} vs ${fight.blue.name}.`,
    // Canónica con el id NUMÉRICO ya parseado, no con el texto de la ruta:
    // /fights/03821 sirve el mismo combate con un 200. Estas fichas NO llevan
    // datos estructurados todavía (son 8.800 páginas y ni siquiera están en el
    // sitemap): eso es un sprint propio.
    alternates: { canonical: `/fights/${fightId}` },
  };
}

export default async function FightDetailPage({ params }: FightDetailPageProps) {
  const { id } = await params;
  const fightId = parseId(id);

  if (fightId == null) {
    notFound();
  }

  // Detalle + desglose por asaltos (BE4) + percentiles del radar + muestras
  // del directo (timeline, mig. 024) en paralelo: independientes entre sí; el
  // detalle ya está deduplicado con cache() frente a generateMetadata y los
  // percentiles vienen de unstable_cache (24 h).
  const [fight, roundStats, radarEntries, sampleSeries, gripStats] =
    await Promise.all([
      getFightDetail(fightId),
      getFightRoundStats(fightId),
      getSkillRadarEntries(),
      getFightSampleSeries([fightId]),
      // Tubería propia y aparte de getFightRoundStats: esa hace
      // `control_time_seconds ?? 0` (queries/fights.ts:438), así que un asalto
      // SIN ACTA llega como 0 y es indistinguible de "no sujetó nadie". Son
      // 152 combates, toda la era 1995-1998. Aquí los nulos llegan vivos.
      getFightGripStats(fightId),
    ]);

  if (!fight) {
    notFound();
  }

  // Radar de habilidades: percentiles de cada esquina (null si TBD o debutante).
  const radar = buildFightRadar(radarEntries, fight.red.id, fight.blue.id);

  // Cancelado: comparte firma con los pendientes (winner/method NULL) pero no
  // debe ofrecer predicción ni vídeo; el aviso lo pinta TaleOfTheTape.
  const isCancelled = fight.status === "cancelled";
  // Combate sin resultado registrado = pendiente -> ofrecer predicción IA (#36).
  const isUpcoming = !isCancelled && !fight.winnerId && !fight.method;
  // Vídeo curado de YouTube -> reproductor embebido; si no, botón (#43, Fase 10).
  const youTubeId = isUpcoming ? null : parseYouTubeId(fight.videoUrl);

  // «Favorito de las casas» (#41): the odds without the bookmaker's margin.
  const favorite = marketFavorite(fight.oddsRed, fight.oddsBlue);

  // s22, tanda 4 · «pelea-pasada»: an UPCOMING bout with a line has its odds
  // and «Predecir con el modelo» (/api/predict) in the face-off's centre panel
  // and the long reading right under it; a finished or cancelled one sends the
  // odds to the bottom, in one line (FightOddsLine). Until 29-nov the big
  // market card sat under the result of every fight that had odds.
  const showComparison = showsModelBlock(fight);

  // Fight stats as mirrored rows: only finished fights with a record (6.16).
  const statRows =
    !isUpcoming && !isCancelled && fight.redStats && fight.blueStats
      ? buildFightStatRows(fight.redStats, fight.blueStats)
      : [];
  const hasRadarData = radar.red != null || radar.blue != null;

  return (
    <div>
      {/* s22 (tanda 4, «cara-a-cara-unico»): the result and the face-off in ONE
          block, with the back link to ITS card (6.1: the useful parent of a
          fight is its card, not the events list) and the page's only h1. The
          same component draws the fighter page's next bout and /enfrentamiento
          (components/broadcast/face-off.tsx). */}
      {showComparison && favorite && fight.red.id != null && fight.blue.id != null ? (
        // The face-off's centre panel (odds + «Predecir con el modelo») and the
        // band under it (the long reading) share ONE /api/predict call.
        <FightPredictionProvider fightId={fightId} redFighterId={fight.red.id} blueFighterId={fight.blue.id}>
          <FightPageFaceOff fight={fight} />
          <MarketModelComparison
            redFighterId={fight.red.id}
            blueFighterId={fight.blue.id}
            redName={fight.red.name}
            blueName={fight.blue.name}
            market={favorite}
          />
        </FightPredictionProvider>
      ) : (
        <FightPageFaceOff fight={fight} />
      )}

      {/* Official video embedded (6.9). Without one, the face-off's button
          searches YouTube (6.10). */}
      {!isUpcoming && !isCancelled && youTubeId ? (
        <section className="band band--tight" id="video" aria-label={`Vídeo del combate: ${fight.red.name} vs ${fight.blue.name}`}>
          <div className="wrap">
            <div className="mx-auto w-full max-w-3xl">
              {/* t1/careo-marco: the live player's frame and band. No title
                  of the video is stored, so the band has no heading (the
                  section's aria-label names it). */}
              <VideoBand brand="Vídeo oficial del combate" title={null}>
                <FightVideoPlayer
                  videoId={youTubeId}
                  title={`${fight.red.name} vs ${fight.blue.name}`}
                  label="Ver combate"
                />
              </VideoBand>
            </div>
          </div>
        </section>
      ) : null}

      {/* Fight stats (6.16) + the judges' cards (BE8, 6.13), under the result. */}
      {!isUpcoming && !isCancelled && (statRows.length > 0 || fight.scorecards.length > 0) ? (
        <section className="band" id="estadisticas" aria-labelledby="st-t">
          <div className="wrap">
            <Rotulo
              id="st-t"
              title="Estadísticas del combate"
              meta={
                <>
                  <b>Acta oficial</b> · UFCStats
                </>
              }
            />
            {statRows.length > 0 ? (
              <>
                <MirrorTable
                  rows={statRows}
                  redName={fight.red.name}
                  blueName={fight.blue.name}
                  column="Dato"
                  label={`Estadísticas del combate: ${fight.red.name} a la izquierda, ${fight.blue.name} a la derecha`}
                />
                <p className="mir__cap">
                  <span>La barra más llena y la cifra en tinta marcan quién se llevó cada dato.</span>
                  <span>Fuente: acta oficial (UFCStats).</span>
                </p>
              </>
            ) : null}
            {/* The referee is already in the face-off panel; here, the cards.
                Without an official winner the source does not say which corner
                each score went to (82 fights), so none is coloured. */}
            {fight.scorecards.length > 0 ? (
              <div className="mt-6">
                <FightOfficials
                  referee={null}
                  scorecards={fight.scorecards}
                  orientadas={fight.winnerId != null}
                />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* final/pelea.html §3: the film and the grip, under the stats. Their
          insides are tanda 6's («La película con vida»). An empty section (no
          samples and no record of control) is hidden. */}
      <div className="wrap space-y-8 py-[var(--s8)] empty:hidden" id="pelicula">
      {/* Timeline del directo (mig. 024): la "película" del combate con las
          muestras capturadas en vivo. Solo pinta si hay serie (eventos desde
          jul-2026 + backfill UFC 329); sin muestras devuelve null. Una
          cancelada JAMÁS pinta película aunque queden muestras huérfanas
          (el bucle pudo morir antes de observar la cancelación). */}
      {!isCancelled ? (
        <FightTimeline
          samples={sampleSeries.get(fightId) ?? []}
          redId={fight.red.id}
          blueId={fight.blue.id}
          redName={fight.red.name}
          blueName={fight.blue.name}
        />
      ) : null}

      {/* La película, T7-T9: cuánto del combate se peleó AGARRADO y quién
          sujetaba a quién. Va entre la película de golpes y el asalto a asalto
          a propósito: los otros dos hablan de golpes y este de segundos, así
          que no añade un tercer marcador a la misma pantalla.
          Sale del acta de ufcstats (8.612 combates), no del directo, así que
          se pinta en casi todas las fichas mientras que la película solo
          existe en 32. El mismo guard de cancelado que sus dos vecinos: sin él
          una pelea que no se celebró pintaría reparto de agarre con filas
          huérfanas. Si no hay acta de control o no hay reloj de fin, el
          componente devuelve null y la sección no existe. */}
      {!isCancelled ? (
        <FightGrip
          redControlSeconds={gripStats.redControlSeconds}
          blueControlSeconds={gripStats.blueControlSeconds}
          rounds={gripStats.rounds}
          // 🪤 Los nombres, del join con `fighters` (fight.red.name), NUNCA de
          // fights.fighter_red_name: esa columna está a NULL en 8.694 de las
          // 8.852 filas y el bloque desaparecería en el 98 % de las fichas.
          redName={fight.red.name}
          blueName={fight.blue.name}
          redId={fight.red.id}
          blueId={fight.blue.id}
          winnerId={fight.winnerId}
          method={fight.method}
          endRound={fight.endRound}
          endTime={fight.endTime}
        />
      ) : null}
      </div>

      {/* Skill radar (percentiles by division, 6.17). With one side it draws
          that side and says what is missing (6.18); with none, the section
          stays with the explanation: until 25-jul it vanished without a word
          and the reader could not tell «no data» from «this site is broken». */}
      <section className="band band--2" id="radar" aria-labelledby="rd-t">
        <div className="wrap">
          <Rotulo
            id="rd-t"
            title="Radar de habilidades"
            meta={
              <>
                <b>Percentil 0–100</b> · frente a {radar.divisionLabel ?? "su división"} (peleas UFC con
                estadísticas)
              </>
            }
          />
          {hasRadarData ? (
            <>
              <SkillRadarChart radar={radar} redName={fight.red.name} blueName={fight.blue.name} />
              <div className="mt-6">
                <MirrorTable
                  rows={buildRadarRows(radar)}
                  redName={fight.red.name}
                  blueName={fight.blue.name}
                  column="Percentil"
                  label={`Radar de habilidades: ${fight.red.name} a la izquierda, ${fight.blue.name} a la derecha`}
                />
              </div>
            </>
          ) : null}
          {!radar.red || !radar.blue ? (
            <p className="mir__note" data-radar-notice>
              {skillRadarNotice(radar, fight.red, fight.blue)}
            </p>
          ) : null}
        </div>
      </section>

      <div className="wrap py-[var(--s8)] empty:hidden" id="asaltos">
      {/* BE4 + fase 9: desglose por asaltos, bajo las estadísticas del combate
          (última sección del tale-of-the-tape). El método y el final se pasan
          para marcar el asalto en el que se acabó; en un combate futuro no hay
          método y entonces la sección no se pinta. `eventDate` decide el estado
          vacío: sin ella, un combate recién terminado —con método de ESPN pero
          todavía sin el desglose de ufcstats— diría que es tan antiguo que no
          se registraban asaltos. Ver `estadoDesglose`.
          Y el mismo guard que la película justo encima: una cancelada no pinta
          desglose aunque le queden filas de asaltos. Hoy no hay ninguna
          cancelada con método, así que no se dispara — pero el día que la haya,
          el sitio no va a contar el asalto a asalto de un combate que no se
          celebró. */}
      {!isCancelled ? (
        <RoundByRound
          rounds={roundStats}
          redId={fight.red.id}
          blueId={fight.blue.id}
          redName={fight.red.name}
          blueName={fight.blue.name}
          method={fight.method}
          endRound={fight.endRound}
          endTime={fight.endTime}
          eventDate={fight.eventDate}
        />
      ) : null}
      </div>

      {/* final/pelea.html §6: the odds of a finished or cancelled fight, one
          line at the very bottom, «Favorito de las casas». An upcoming bout has
          them in its model block, at the top. */}
      {!isUpcoming ? (
        <FightOddsLine
          redName={fight.red.name}
          blueName={fight.blue.name}
          redId={fight.red.id}
          blueId={fight.blue.id}
          oddsRed={fight.oddsRed}
          oddsBlue={fight.oddsBlue}
          winnerId={fight.winnerId}
          cancelled={isCancelled}
        />
      ) : null}
    </div>
  );
}
