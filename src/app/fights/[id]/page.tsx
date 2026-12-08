import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { MirrorTable } from "@/components/broadcast/mirror-table";
import { Rotulo } from "@/components/broadcast/rotulo";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import { FightClose, previewDay } from "@/components/fight/fight-close";
import { cardShortName, FightPageFaceOff, fightState, showsModelBlock } from "@/components/fight/fight-face-off";
import { FightKeyBand } from "@/components/fight/fight-key-band";
import { FightOddsLine } from "@/components/fight/fight-odds";
import { ActaFilm } from "@/components/fight/acta-film";
import { GripTable } from "@/components/fight/grip-table";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { FightFilm } from "@/components/fight/fight-film";
import { FightHeadToHead } from "@/components/fight/fight-head-to-head";
import { FightStickyBar } from "@/components/fight/fight-sticky-bar";
import { FoldOnPhone } from "@/components/fight/fold-on-phone";
import { JudgePlates } from "@/components/fight/judge-plates";
import { FightSilhouetteBand } from "@/components/fight/fight-silhouette";
import { RoundByRound } from "@/components/fight/round-by-round";
import { SkillRadar } from "@/components/fight/skill-radar";
import {
  FightPredictionProvider,
  FrozenForecastBand,
  MarketModelComparison,
} from "@/components/market-model-comparison";
import { actaGripRounds, buildActaFilm } from "@/lib/acta-film";
import { metBefore, stickyBarCorner } from "@/lib/fight-frame";
import { fightDescription } from "@/lib/fight-meta";
import { buildFightGripView } from "@/lib/fight-grip-view";
import { buildCareerFightKey, buildPastFightKey } from "@/lib/fight-key";
import { buildFightSilhouette } from "@/lib/fight-silhouette-view";
import { buildFightTimeline } from "@/lib/fight-timeline";
import { fighterRankNote } from "@/lib/fighter-rank";
import { formatRecord } from "@/lib/format";
import { frozenForecastFor, frozenModelForClient } from "@/lib/frozen-forecast";
import { firstSegmentStart, lastKnownPass } from "@/lib/live-event";
import { marketFavorite } from "@/lib/odds";
import { getFightPreview, previewForClient, shouldAskPreview } from "@/lib/previews";
import { PRO_GATE_ENABLED } from "@/lib/pro";
import { getFightGripStats } from "@/lib/queries/fight-grip";
import { getFightKeyCareer } from "@/lib/queries/fight-key-career";
import { getFightForecastRows } from "@/lib/queries/fight-forecast";
import { getDirectMatchups } from "@/lib/queries/direct-matchups";
import { getCareerStrikeZones, getFightStrikeZones } from "@/lib/queries/fight-strike-zones";
import { getFightDetail, getFightRoundStats } from "@/lib/queries/fights";
import { getFightSampleSeries, getLiveFightStats } from "@/lib/queries/live";
import { getMainFightFigures } from "@/lib/queries/main-fight-figures";
import { getRankings } from "@/lib/queries/rankings";
import { getSkillRadarEntries } from "@/lib/queries/skill-radar";
import { parseId } from "@/lib/route-params";
import { estadoDesglose } from "@/lib/round-by-round";
import { buildFightRadar } from "@/lib/skill-radar";
import { buildFightStatRows, skillRadarNotice } from "@/lib/tale-tape";
import { parseYouTubeId } from "@/lib/video";

import "../../combate-marco.css";
import "@/app/pelea-silueta.css";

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
    // [d-19] By state: an upcoming bout is a preview, not a «resultado».
    description: fightDescription(fight),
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
  const [fight, roundStats, radarEntries, sampleSeries, gripStats, forecastRows, meetings, fightStrikeZones, rankings] =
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
      // pc-orden · slot 9: the pair's fights (its own 5-minute cache, never
      // throws). Needs the corners, so it is chained on the detail (deduplicated
      // with cache(), no second read; its 60 s TTL is not touched).
      getFightDetail(fightId).then((f) =>
        f && f.red.id != null && f.blue.id != null ? getDirectMatchups(f.red.id, f.blue.id) : [],
      ),
      // d-11 «Dónde pegó»: strikes by zone of THIS fight, its own small query
      // (getFightDetail and its 60 s are not touched). null on any error.
      getFightStrikeZones(fightId),
      // Mock-up A: «N.º 3 ligero» after each record in the face-off. The
      // rankings' own 1-hour cache; without them the face-off just has no rank.
      getRankings().catch(() => null),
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
  // d-11 · hueco 6 «Dónde pegó» for an upcoming bout (or one on now): both
  // careers, started HERE beside «La clave» so it never waits in series (its
  // own 30-minute cache; never throws).
  const careerZonesRequest =
    isUpcoming && fight.red.id != null && fight.blue.id != null
      ? getCareerStrikeZones(fight.red.id, fight.blue.id)
      : Promise.resolve(null);
  // Only before the fight (mock-up A, «Combate próximo»): on a finished one
  // today's rank would read as the rank they fought with.
  const ranks = rankings && isUpcoming
    ? {
        red: fighterRankNote(rankings, fight.red.id, fight.weightClass),
        blue: fighterRankNote(rankings, fight.blue.id, fight.weightClass),
      }
    : undefined;
  const live = isUpcoming ? ((await getLiveFightStats([fightId])).get(fightId) ?? null) : null;
  const [keyRaw, keyCareer, careerZones] = await Promise.all([
    keyRawRequest,
    keyCareerRequest,
    careerZonesRequest,
  ]);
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
        weightClass: fight.weightClass,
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
  // [pc-pelicula] 8-dic-2026 · «La pelea» (slot 5, option A «Retransmisión»).
  // Without samples, «la película del acta» from the official record per round
  // (lib/acta-film.ts): hidden when the record is not whole. With samples the
  // film keeps its place and the grip goes inside it as bands (filmGrip).
  // FightGrip's flat bar is retired; its table went to the stats (GripTable).
  const actaFilm = isCancelled
    ? null
    : buildActaFilm({
        rounds: roundStats,
        grip: gripStats.rounds,
        redId: fight.red.id,
        blueId: fight.blue.id,
        redName: fight.red.name,
        blueName: fight.blue.name,
        winnerId: fight.winnerId,
        method: fight.method,
        endRound: fight.endRound,
        endTime: fight.endTime,
        scheduledRounds: fight.scheduledRounds,
      });
  const filmGrip = hasFilm
    ? actaGripRounds({
        grip: gripStats.rounds,
        redName: fight.red.name,
        blueName: fight.blue.name,
        endRound: fight.endRound,
        endTime: fight.endTime,
      })
    : [];

  // pc-orden · the slim bar on top (owner, option A, 8-dic-2026): the same
  // state as the face-off; the countdown from the card's first block.
  const barState = fightState(fight, live);
  const barStart = firstSegmentStart({
    eventDate: null,
    startTime: fight.startTime ?? null,
    prelimsTime: fight.prelimsTime ?? null,
    earlyPrelimsTime: fight.earlyPrelimsTime ?? null,
  });

  // pc-orden · slot 8 exists when there is something to fold: the round by
  // round, the totals, the judges, or the grip that has no film beside it.
  // pc-pelicula: the grip table («Agarrados o de pie») lives inside the stats.
  const hasStatsBand =
    !isUpcoming && !isCancelled && (statRows.length > 0 || fight.scorecards.length > 0 || hasGrip);
  // RoundByRound also draws an empty state for a fought bout without its record
  // (estadoDesglose): that one keeps the slot alive too.
  const hasRounds = !isCancelled && estadoDesglose(roundStats.length > 0, fight.method, fight.eventDate) !== "nada";
  // Slot 3 for a fight without the upcoming block; when it is drawn, the odds
  // line of the close (slot 10) is not (it carries the odds as they were stored).
  const showFrozenBand = frozenBand && clientModel != null && fight.red.id != null && fight.blue.id != null;

  // d-11 · hueco 6 «Dónde pegó» (mock-up option A): a fight with a result draws
  // the strikes of THAT fight; an upcoming one (or one on now), the career of
  // both. A cancelled fight, a TBD corner or no zone data at all → no band.
  const silhouette = isCancelled
    ? null
    : !isUpcoming
      ? fightStrikeZones
        ? buildFightSilhouette({
            mode: "fight",
            red: { name: fight.red.name, strikes: fightStrikeZones.red },
            blue: { name: fight.blue.name, strikes: fightStrikeZones.blue },
          })
        : null
      : careerZones
        ? buildFightSilhouette({
            mode: "career",
            red: { name: fight.red.name, ...careerZones.red },
            blue: { name: fight.blue.name, ...careerZones.blue },
            // Slot 9's list (already read): «Aún no se han enfrentado» when empty.
            // null when the read failed: «no se sabe», never «aún no se han enfrentado».
            metBefore: metBefore(meetings, fightId),
          })
        : null;

  return (
    <div>
      <FightStickyBar
        red={{
          name: fight.red.name,
          headshotUrl: fight.red.headshotUrl,
          lost: winnerCorner === "blue",
          label: stickyBarCorner({
            name: fight.red.name,
            corner: "red",
            upcoming: isUpcoming,
            record: formatRecord(fight.red.wins, fight.red.losses, fight.red.draws),
          }),
        }}
        blue={{
          name: fight.blue.name,
          headshotUrl: fight.blue.headshotUrl,
          lost: winnerCorner === "red",
          label: stickyBarCorner({
            name: fight.blue.name,
            corner: "blue",
            upcoming: isUpcoming,
            record: formatRecord(fight.blue.wins, fight.blue.losses, fight.blue.draws),
          }),
        }}
        winner={winnerCorner}
        center={{
          state: barState,
          winnerName: winnerCorner === "red" ? fight.red.name : winnerCorner === "blue" ? fight.blue.name : null,
          method: fight.method,
          endRound: fight.endRound,
          endTime: fight.endTime,
          start: barStart ? barStart.toISOString() : null,
          eventDate: fight.eventDate,
        }}
      />

      {/* ─── HUECO 1 · Cara a cara ───
          pc-orden (owner, option A «Retransmisión», 8-dic-2026): every fight
          page keeps the same slots in the same order; a slot without data
          disappears whole, it never moves (lib/fight-page-orden.test.ts).
          s22 (tanda 4, «cara-a-cara-unico»): the result and the face-off in ONE
          block, with the back link to ITS card and the page's only h1. An
          upcoming bout with a line carries slot 3 right here, inside the same
          provider: the face-off's centre panel (odds + «Predecir con el
          modelo») and the band under it share ONE /api/predict call. */}
      {showComparison && favorite && fight.red.id != null && fight.blue.id != null ? (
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
          <FightPageFaceOff fight={fight} live={live} frozenForecast={frozen?.model != null} previewForecast={clientPreview != null} ranks={ranks} />
          {/* ─── HUECO 2 · La clave ─── */}
          <FightKeyBand fightKey={fightKey} />
          {/* ─── HUECO 3 · Pronóstico (upcoming) ─── */}
          <MarketModelComparison
            redName={fight.red.name}
            blueName={fight.blue.name}
            market={favorite}
            // A failed read (null) is not «nothing stored» (review of 7-dic).
            forecastUnreadable={forecastRows === null}
          />
        </FightPredictionProvider>
      ) : (
        <>
          {/* An upcoming bout without odds today but with its frozen forecast
              points to its band (slot 3) instead of «Predecir esta pelea». */}
          <FightPageFaceOff fight={fight} live={live} frozenForecast={frozenBand} ranks={ranks} />
          {/* ─── HUECO 2 · La clave ─── */}
          <FightKeyBand fightKey={fightKey} />
          {/* ─── HUECO 3 · Pronóstico (finished, or no odds today) ───
              pc-orden: «¿Lo vimos venir?» rises from the bottom to slot 3, in
              the past fight too. Without a frozen forecast the slot vanishes
              and the odds keep their one line in the close (slot 10). */}
          {showFrozenBand && clientModel ? (
            <FrozenForecastBand
              redName={fight.red.name}
              blueName={fight.blue.name}
              model={clientModel}
              casas={frozen?.casas ?? null}
              closing={favorite}
              winner={winnerCorner}
            />
          ) : null}
        </>
      )}

      {/* ─── HUECO 4 · Vídeo ─── Official video embedded (6.9). Without one,
          the face-off's button searches YouTube (6.10). */}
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

      {/* ─── HUECO 5 · La pelea ─── (option A «Retransmisión», pc-pelicula).
          With live samples, the film (d-14) with the official grip as bands
          inside it; without them (most fights: samples only exist since
          jul-2026), «la película del acta». Neither → no band. */}
      {hasFilm ? (
        <section className="band" id="pelicula" aria-labelledby="pe-t">
          <div className="wrap">
            <Rotulo
              id="pe-t"
              title="La pelea"
              meta={
                <>
                  La película del combate · <b>golpes y agarre</b> · minuto a minuto
                </>
              }
            />
            <div className="pelea-film">
              {/* d-14: the film of v2/directo.html (fight-film.tsx). The old
                  FightTimeline was retired on 6-dic-2026. */}
              <FightFilm
                samples={filmSamples}
                red={fight.red}
                blue={fight.blue}
                scheduledRounds={fight.scheduledRounds}
                weightClass={fight.weightClass}
                endRound={fight.endRound}
                endTime={fight.endTime}
                // [b-acta] the bars per round use the official record when it is whole
                acta={roundStats}
                // [e-ko-mitad] a held «End» is measured no later than the writer's last pass;
                // without the live row (dropped after 30 min), no later than the last sample.
                // Only where the row was asked for (isUpcoming); a fight with a result keeps «now».
                lastPass={isUpcoming ? lastKnownPass(live?.updatedAt ?? null, filmSamples) : null}
                // [pc-pelicula] the official grip per round, as bands inside the film
                grip={filmGrip}
              />
            </div>
          </div>
        </section>
      ) : null}
      {!hasFilm && actaFilm ? (
        <JaulaBand id="pelicula" labelledBy="pe-t">
          <Rotulo
            id="pe-t"
            title="La pelea"
            meta={
              <>
                La película del acta · <b>acta oficial</b> · UFCStats
              </>
            }
          />
          <ActaFilm view={actaFilm} />
        </JaulaBand>
      ) : null}

      {/* ─── HUECO 6 · Dónde pegó ─── (d-11, pc-silueta) where the strikes of
          THIS fight landed (or both careers, upcoming), right after the fight. */}
      {silhouette ? <FightSilhouetteBand view={silhouette} /> : null}

      {/* ─── HUECO 7 · Radar ─── (percentiles by division, 6.17), risen from
          the bottom (pc-orden). With one side it draws that side and says what
          is missing (6.18); with none, the section stays with the explanation:
          until 25-jul it vanished without a word and the reader could not tell
          «no data» from «this site is broken». */}
      <JaulaBand id="radar" labelledBy="rd-t">
          <Rotulo
            id="rd-t"
            title="Quién es mejor en qué"
            meta={
              <>
                <b>Percentil 0–100</b> · los dos, frente {radar.divisionLabel ? `al ${radar.divisionLabel.toLowerCase()}` : "a su división"} (peleas UFC con estadísticas)
                {/* A fought bout is read with TODAY's percentiles (mock-up A, past variant). */}
                {!isUpcoming ? (
                  <>
                    {" · "}
                    <b>datos de hoy</b>
                  </>
                ) : null}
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
      </JaulaBand>

      {/* ─── HUECO 8 · Las cifras completas ─── folded on the PHONE only, open
          on a computer (owner, 8-dic-2026). Inside: round by round (BE4), the
          totals right under it (e2e/routes.spec.ts: #asaltos + #estadisticas),
          the grip table and the judges in plates. */}
      {hasRounds || hasStatsBand ? (
        <FoldOnPhone
          id="cifras"
          title="Las cifras, para los que quieren más"
          sub="Asalto a asalto, estadísticas del combate, el agarre y los jueces"
        >
          {/* El componente pinta su propia banda, #asaltos, y devuelve null
              cuando no hay nada que contar. Una cancelada no pinta desglose
              aunque le queden filas de asaltos. */}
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

          {/* Fight stats (6.16) + the judges' cards (BE8, 6.13). */}
          {hasStatsBand ? (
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
                {/* [pc-pelicula] «Agarrados o de pie», round by round and the
                    whole fight: the table that was FightGrip's <details>. */}
                {hasGrip ? <GripTable {...gripInput} /> : null}
                {/* The referee is already in the face-off panel; here, the
                    cards. Without an official winner the source does not say
                    which corner each score went to (82 fights): none is coloured. */}
                <JudgePlates scorecards={fight.scorecards} oriented={fight.winnerId != null} />
              </div>
            </section>
          ) : null}
        </FoldOnPhone>
      ) : null}

      {/* ─── HUECO 9 · Sus peleas entre ellos ─── only when they met more
          than this once (pc-orden). */}
      {fight.red.id != null && fight.blue.id != null ? (
        <FightHeadToHead
          fightId={fightId}
          red={{ id: fight.red.id, name: fight.red.name, headshotUrl: fight.red.headshotUrl }}
          blue={{ id: fight.blue.id, name: fight.blue.name, headshotUrl: fight.blue.headshotUrl }}
          current={{
            fightId,
            eventName: fight.eventName,
            eventDate: fight.eventDate,
            winnerId: fight.winnerId,
            method: fight.method,
            endRound: fight.endRound,
            endTime: fight.endTime,
            weightClass: fight.weightClass,
          }}
          meetings={meetings ?? []}
        />
      ) : null}

      {/* ─── HUECO 10 · Cierre ─── final/pelea.html §6: the odds of a finished
          or cancelled fight, one line at the very bottom, «Favorito de las
          casas», when slot 3 did not carry them. An upcoming bout has them in
          its model block, at the top. */}
      {!showFrozenBand && !isUpcoming ? (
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
      <FightClose
        eventId={fight.eventId}
        card={cardShortName(fight.eventName, fight.location, fight.eventDate)}
        redId={fight.red.id}
        blueId={fight.blue.id}
        upcoming={isUpcoming}
        // Mock-up A, upcoming variant: «Antes del domingo» and the model first
        // (not while it is on: then the night's card is the way on).
        preview={
          barState === "upcoming" && fight.red.id != null && fight.blue.id != null
            ? {
                day: previewDay(barStart),
                predictHref:
                  showComparison && favorite
                    ? "#prediccion"
                    : `/enfrentamiento?red=${fight.red.id}&blue=${fight.blue.id}`,
              }
            : null
        }
      />
    </div>
  );
}
