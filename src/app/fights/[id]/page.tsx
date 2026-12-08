import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Rotulo } from "@/components/broadcast/rotulo";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import { FightPageFaceOff, showsModelBlock } from "@/components/fight/fight-face-off";
import { FightKeyBand } from "@/components/fight/fight-key-band";
import { FightOddsLine } from "@/components/fight/fight-odds";
import { FightGrip } from "@/components/fight/fight-grip";
import { FightOfficials } from "@/components/fight/officials";
import { FightFilm } from "@/components/fight/fight-film";
import { RoundByRound } from "@/components/fight/round-by-round";
import { SkillRadar } from "@/components/fight/skill-radar";
import {
  FightPredictionProvider,
  FrozenForecastBand,
  MarketModelComparison,
} from "@/components/market-model-comparison";
import { buildFightGripView } from "@/lib/fight-grip-view";
import { buildCareerFightKey, buildPastFightKey } from "@/lib/fight-key";
import { buildFightTimeline } from "@/lib/fight-timeline";
import { frozenForecastFor, frozenModelForClient } from "@/lib/frozen-forecast";
import { lastKnownPass } from "@/lib/live-event";
import { marketFavorite } from "@/lib/odds";
import { getFightPreview, previewForClient, shouldAskPreview } from "@/lib/previews";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import { getFightGripStats } from "@/lib/queries/fight-grip";
import { getFightKeyCareer } from "@/lib/queries/fight-key-career";
import { getFightForecastRows } from "@/lib/queries/fight-forecast";
import { getFightDetail, getFightRoundStats } from "@/lib/queries/fights";
import { getFightSampleSeries, getLiveFightStats } from "@/lib/queries/live";
import { getMainFightFigures } from "@/lib/queries/main-fight-figures";
import { getSkillRadarEntries } from "@/lib/queries/skill-radar";
import { parseId } from "@/lib/route-params";
import { buildFightRadar } from "@/lib/skill-radar";
import { buildFightStatRows, skillRadarNotice } from "@/lib/tale-tape";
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
  const [fight, roundStats, radarEntries, sampleSeries, gripStats, forecastRows] =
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
      // [prox-1] The forecast frozen before the night (fight_forecasts): its
      // own 5-minute cache, never null-throwing; null on a failure.
      getFightForecastRows(fightId),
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
  // [fights] Without a result it may be on NOW (fight 22143, 5-dic-2026: the
  // header said «Aún no se ha disputado» while the film drew three rounds).
  // Its live_fight_stats row turns the header into «En curso» (the rule of
  // /en-vivo: lib/fight-live.ts). Only asked here, so the ~8.800 finished
  // fights pay no extra query; it degrades to «no row» on any error and it is
  // not cached (getFightDetail keeps its 60 s, on purpose).
  // «La clave» (hueco 2, mock-up A of 8-dic-2026): a finished fight reads its
  // official record (else the last live sample) through getMainFightFigures
  // (5 min, its own cache); an upcoming one reads both careers (30 min). Both
  // never throw and run beside the live row; getFightDetail keeps its 60 s.
  const keyRawRequest = !isUpcoming && !isCancelled ? getMainFightFigures(fightId) : Promise.resolve(null);
  const keyCareerRequest =
    isUpcoming && fight.red.id != null && fight.blue.id != null
      ? getFightKeyCareer(fight.red.id, fight.blue.id)
      : Promise.resolve(null);
  const live = isUpcoming ? ((await getLiveFightStats([fightId])).get(fightId) ?? null) : null;
  const [keyRaw, keyCareer] = await Promise.all([keyRawRequest, keyCareerRequest]);
  const fightKey = keyRaw
    ? buildPastFightKey({
        redId: fight.red.id,
        blueId: fight.blue.id,
        redName: fight.red.name,
        blueName: fight.blue.name,
        winnerId: fight.winnerId,
        method: fight.method,
        endRound: fight.endRound,
        endTime: fight.endTime,
        scheduledRounds: fight.scheduledRounds,
        raw: keyRaw,
      })
    : keyCareer
      ? buildCareerFightKey({ red: keyCareer.red, blue: keyCareer.blue, mode: "upcoming" })
      : null;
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

  // [prox-1] (owner, 4-dic-2026: «Casas y modelo» was empty until a button was
  // pressed). The forecast frozen before the night, for TODAY's corners (null
  // for another pair). A cancelled fight shows none.
  const frozen = isCancelled ? null : frozenForecastFor(forecastRows ?? [], fight.red.id, fight.blue.id);
  // Without the upcoming block (a fight with a result, or with no odds today),
  // a frozen model forecast gets its own band at the bottom, in place of the
  // odds line (it carries the odds as they were stored).
  const frozenBand = !showComparison && frozen?.model != null && fight.red.id != null && fight.blue.id != null;
  // [pro] The model pieces are client components: what they get travels to the
  // browser even where <ProOnly> draws the notice. With the switch on, only
  // what is free crosses (lib/frozen-forecast.ts, frozenModelForClient).
  const clientModel = frozen?.model ? frozenModelForClient(frozen.model, PRO_GATE_ENABLED) : null;
  // [prox-1] (8-dic-2026) With nothing frozen, this morning's PROVISIONAL
  // forecast (fight_previews, lib/previews.ts) is drawn by itself in the same
  // places. Only asked for an upcoming bout with its model block (odds and both
  // corners): the ~8.800 finished fights pay no extra query. It never throws,
  // and it goes through the same Pro trim as the frozen one (previewForClient).
  // Not when the frozen read failed (review of 8-dic): a frozen one may exist.
  const preview = shouldAskPreview({
    showComparison,
    forecastRead: forecastRows !== null,
    frozenModel: frozen?.model,
    redId: fight.red.id,
    blueId: fight.blue.id,
  })
    ? await getFightPreview(fightId, fight.red.id, fight.blue.id)
    : null;
  const clientPreview = preview ? previewForClient(preview) : null;
  const winnerCorner =
    fight.winnerId == null
      ? null
      : fight.winnerId === fight.red.id
        ? "red"
        : fight.winnerId === fight.blue.id
          ? "blue"
          : null;

  // Fight stats as mirrored rows: only finished fights with a record (6.16).
  const statRows =
    !isUpcoming && !isCancelled && fight.redStats && fight.blueStats
      ? buildFightStatRows(fight.redStats, fight.blueStats)
      : [];
  const hasRadarData = radar.red != null || radar.blue != null;

  // h-8, option B (owner, 3-dic-2026): the film and the grip share ONE band.
  // The page asks the same pure functions the two components ask, so the band
  // (and its heading) only exists when there is something to draw in it. A
  // cancelled fight never draws either (orphan samples or rows can remain).
  const filmSamples = sampleSeries.get(fightId) ?? [];
  const hasFilm =
    !isCancelled && buildFightTimeline(filmSamples, fight.red.id, fight.blue.id) != null;
  const gripInput = {
    redControlSeconds: gripStats.redControlSeconds,
    blueControlSeconds: gripStats.blueControlSeconds,
    rounds: gripStats.rounds,
    // 🪤 Los nombres, del join con `fighters` (fight.red.name), NUNCA de
    // fights.fighter_red_name: esa columna está a NULL en 8.694 de las 8.852
    // filas y el bloque desaparecería en el 98 % de las fichas.
    redName: fight.red.name,
    blueName: fight.blue.name,
    redId: fight.red.id,
    blueId: fight.blue.id,
    winnerId: fight.winnerId,
    method: fight.method,
    endRound: fight.endRound,
    endTime: fight.endTime,
  };
  const hasGrip = !isCancelled && buildFightGripView(gripInput) != null;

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
        <FightPredictionProvider
          fightId={fightId}
          redFighterId={fight.red.id}
          blueFighterId={fight.blue.id}
          frozen={clientModel}
          // A frozen forecast is compared with the odds frozen with it (review of 7-dic).
          frozenCasas={frozen?.casas ?? null}
          preview={clientPreview}
        >
          {/* One line: fight-page-en-curso.test.ts reads this tag from the source. */}
          <FightPageFaceOff fight={fight} live={live} frozenForecast={frozen?.model != null} previewForecast={clientPreview != null} />
          {/* Hueco 2 · «La clave», right under the face-off. */}
          <FightKeyBand fightKey={fightKey} />
          <MarketModelComparison
            redName={fight.red.name}
            blueName={fight.blue.name}
            market={favorite}
            // A failed read (null) is not «nothing stored» (review of 7-dic).
            forecastUnreadable={forecastRows === null}
          />
        </FightPredictionProvider>
      ) : (
        // An upcoming bout without odds today but with its frozen forecast
        // points to its band at the bottom instead of «Predecir esta pelea».
        <>
          <FightPageFaceOff fight={fight} live={live} frozenForecast={frozenBand} />
          {/* Hueco 2 · «La clave», right under the face-off. */}
          <FightKeyBand fightKey={fightKey} />
        </>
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
              <VideoBand brand="Vídeo del combate" title={null}>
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

      {/* h-8, option B (final/maqueta-h8): the film and the grip in ONE band,
          right under the result. On a wide screen side by side, the grip with
          every round in sight; on the phone the grip right under the chart.
          Without a film (most fights: it only exists since jul-2026) the grip
          takes the whole width under its own heading. Neither → no band. */}
      {hasFilm || hasGrip ? (
        <section className="band" id="pelicula" aria-labelledby="pe-t">
          <div className="wrap">
            <Rotulo
              id="pe-t"
              title={hasFilm ? "La película del combate" : "Agarrados o de pie"}
              meta={
                hasFilm ? (
                  <>
                    <b>Golpes y agarre</b> · minuto a minuto
                  </>
                ) : (
                  <>
                    <b>Acta oficial</b> · UFCStats
                  </>
                )
              }
            />
            <div className={hasFilm && hasGrip ? "pelea-film pelea-film--dos" : "pelea-film"}>
              {hasFilm ? (
                // d-14: the film of v2/directo.html (fight-film.tsx). The old
                // FightTimeline was retired on 6-dic-2026.
                <FightFilm
                  samples={filmSamples}
                  red={fight.red}
                  blue={fight.blue}
                  scheduledRounds={fight.scheduledRounds}
                  weightClass={fight.weightClass}
                  endRound={fight.endRound}
                  endTime={fight.endTime}
                  beside={hasGrip}
                  // [b-acta] the bars per round use the official record when it is whole
                  acta={roundStats}
                  // [e-ko-mitad] a held «End» is measured no later than the writer's last pass;
                  // without the live row (dropped after 30 min), no later than the last sample.
                  // Only where the row was asked for (isUpcoming); a fight with a result keeps «now».
                  lastPass={isUpcoming ? lastKnownPass(live?.updatedAt ?? null, filmSamples) : null}
                />
              ) : null}
              {/* Sale del acta de ufcstats, no del directo, así que se pinta en
                  casi todas las fichas. Tubería propia (getFightGripStats): los
                  asaltos SIN ACTA llegan como null, no como 0. */}
              {hasGrip ? <FightGrip {...gripInput} /> : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* BE4 + fase 9: el desglose por asaltos (h-8: justo después de la
          película y antes de las estadísticas). El componente pinta su propia
          banda, #asaltos, y devuelve null cuando no hay nada que contar. El
          método y el final marcan el asalto en el que se acabó; `eventDate`
          decide el estado vacío (ver `estadoDesglose`). Una cancelada no pinta
          desglose aunque le queden filas de asaltos. */}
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
          {/* d-4: the .rdr block (final/pelea.html §17): pentagon + mirrored
              table from the same figures, the percentile in plain words and
              what each axis measures. */}
          {hasRadarData ? (
            <SkillRadar radar={radar} redName={fight.red.name} blueName={fight.blue.name} />
          ) : null}
          {!radar.red || !radar.blue ? (
            <p className="mir__note" data-radar-notice>
              {skillRadarNotice(radar, fight.red, fight.blue)}
            </p>
          ) : null}
        </div>
      </section>

      {/* final/pelea.html §6: the odds of a finished or cancelled fight, one
          line at the very bottom, «Favorito de las casas». An upcoming bout has
          them in its model block, at the top. */}
      {frozenBand && clientModel && fight.red.id != null && fight.blue.id != null ? (
        <FrozenForecastBand
          redName={fight.red.name}
          blueName={fight.blue.name}
          model={clientModel}
          casas={frozen?.casas ?? null}
          closing={favorite}
          winner={winnerCorner}
        />
      ) : !isUpcoming ? (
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
