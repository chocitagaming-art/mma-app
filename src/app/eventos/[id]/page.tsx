import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BackLink } from "@/components/broadcast/back-link";
import { ShareButton } from "@/components/share-button";
import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { EventBoutRow } from "@/components/event-bout-row";
import { EventLiveEmbed } from "@/components/event-live-embed";
import { EventScheduleLine, EventSectionTime } from "@/components/event-schedule";
import { EventStartTime } from "@/components/event-start-time";
import { EventWatchOptions } from "@/components/event-watch-options";
import { BonusPlate, EventCardRow } from "@/components/evento/card-row";
import { MainFightFiguresPanel, NightFiguresPanel } from "@/components/evento/event-figures";
import { EventNav } from "@/components/evento/event-nav";
import { EventRecap } from "@/components/evento/event-recap";
import { FavoriteTallyBox } from "@/components/evento/favorite-tally";
import { ForecastHistoryBand } from "@/components/evento/forecast-history";
import { ForecastsBlock } from "@/components/evento/forecasts-block";
import { EventVideosBand } from "@/components/evento/event-videos-band";
import { EventMainFaceOff } from "@/components/fight/fight-face-off";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import {
  bonusSummary,
  cardHeadline,
  cardHeadlineNoOdds,
  eventHeaderTitle,
  favoriteTally,
  mainBoutOf,
  mainResultHeadline,
  splitEventName,
  upcomingMainHeadline,
} from "@/lib/event-card";
import { buildMainFigures, buildNightFigures } from "@/lib/event-figures";
import { buildEventRecap } from "@/lib/event-recap";
import { buildEventVideos, madridToday } from "@/lib/event-videos";
import { buildForecastBlock, type ForecastBlock } from "@/lib/forecasts";
import { cardCount, groupBoutsBySegment } from "@/lib/event-sections";
import { listEs } from "@/lib/ficha-view";
import { formatDate, formatMethod } from "@/lib/format";
import { rankPlate } from "@/lib/fighter-rank";
import { isMainEventFinished, resolveLivePhase } from "@/lib/live-event";
import { isCancelledLiveStatus, type LiveFightStats } from "@/lib/live-stats";
import { getEventForm, getFighterBody } from "@/lib/queries/event-form";
import { getEventRecapFacts } from "@/lib/queries/event-recap";
import { getEventDetail, getEventNeighbours, getEventWeighIns } from "@/lib/queries/events";
import { getFightDetail } from "@/lib/queries/fights";
import { getLiveFightStats } from "@/lib/queries/live";
import { getMainFightFigures } from "@/lib/queries/main-fight-figures";
import { getEventForecasts, getForecastHistory } from "@/lib/queries/model-forecasts";
import { parseId } from "@/lib/route-params";
import { eventMeta } from "@/lib/seo-meta";
import { buildEventJsonLd, serializeJsonLd } from "@/lib/structured-data";
import { getLivePick, needsLiveDetection, resolveEventVideo } from "@/lib/ufc-tv";
import { fightsLabel } from "@/lib/eventos-lista";
import { eventBadge } from "@/lib/eventos-lista";
import { sedeEs } from "@/lib/sede";
import { pastDayText, veladaWhen, veladaWhenText } from "@/lib/velada-when";

import "./evento.css";

type EventDetailPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: EventDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const eventId = parseId(id);
  const event = eventId != null ? await getEventDetail(eventId) : null;

  // Sin evento la página es un "no encontrado" que Next ya marca con noindex:
  // ponerle canónica sería decirle a Google que ESA es la versión buena de algo
  // que no existe.
  if (!event) {
    return { title: "Evento" };
  }

  return {
    ...eventMeta(event, new Date()),
    // Canónica con el id NUMÉRICO ya parseado, no con el texto de la ruta:
    // /eventos/0357 sirve el mismo evento con un 200, y sin esto Google ve dos
    // páginas idénticas compitiendo. Relativa a propósito: el metadataBase del
    // layout compone la absoluta a partir de SITE_URL.
    alternates: { canonical: `/eventos/${eventId}` },
  };
}

export default async function EventDetailPage({ params }: EventDetailPageProps) {
  const { id } = await params;
  const eventId = parseId(id);

  if (eventId == null) {
    notFound();
  }

  const event = await getEventDetail(eventId);

  if (!event) {
    notFound();
  }

  // "Pasado" se decide por FECHA (igual que la lista de Pasados), no solo por status:
  // un evento puede seguir en status 'upcoming' uno o dos días tras celebrarse, hasta
  // que el scraper lo complete. Si su fecha ya pasó, mostramos la cartelera con resultados.
  const todayIso = new Date().toISOString().slice(0, 10);
  const isUpcoming =
    event.status === "upcoming" &&
    (event.eventDate == null || event.eventDate >= todayIso);
  const sections = groupBoutsBySegment(event.bouts);

  // T3-A (pedido del dueño): si ESTE evento está en marcha o arranca en <24 h,
  // CTA "Ver en directo" → /en-vivo. Se calcula en servidor (la página ya es
  // dinámica) con los horarios del propio evento: vale para cualquier evento
  // futuro sin tocar nada. OJO: no depende de isUpcoming — pasada la medianoche
  // UTC el evento sigue EN VIVO aunque su fecha ya sea "ayer".
  const livePhase = resolveLivePhase(
    {
      eventDate: event.eventDate,
      startTime: event.startTime,
      prelimsTime: event.prelimsTime,
      earlyPrelimsTime: event.earlyPrelimsTime,
    },
    new Date(),
  );
  // F7: en fase 'live' pedimos las filas vivas para construir liveFinishedIds
  // (ESPN state='post'), la ÚNICA señal que marca un estelar en EMPATE/NC —
  // que el pipeline no escribe en fights.method hasta el backfill tardío de
  // ufcstats. Sin esto, un estelar en empate/NC dentro de la ventana 'live'
  // (main+8h) seguía ofreciendo "Ver en directo". Espejo de /en-vivo y la home.
  const liveStats =
    livePhase === "live"
      ? await getLiveFightStats(event.bouts.map((bout) => bout.fightId))
      : new Map<number, LiveFightStats>();
  const liveFinishedIds = new Set(
    [...liveStats.values()]
      .filter(
        (stats) =>
          stats.state === "post" && !isCancelledLiveStatus(stats.statusName),
      )
      .map((stats) => stats.fightId),
  );
  // Evento ya terminado (estelar con resultado O ESPN 'post'): NO ofrecer "Ver
  // en directo" aunque la ventana horaria 'live' (main+8h) siga abierta — misma
  // señal que apaga el modo directo en la home y en /en-vivo.
  const eventOver = isMainEventFinished(event.bouts, liveFinishedIds);

  // El vídeo del bloque «Retransmisión oficial»: el escrito a mano en
  // events.live_video_id si lo hay (la columna manda, y 'off' lo apaga todo) y,
  // si no, el directo de la velada que haya detectado UFC TV en YouTube para
  // ESTE evento. Ver resolveEventVideo en lib/ufc-tv.ts.
  //
  // Solo se pregunta a YouTube con la ventana abierta (fase 'pre' o 'live') y
  // el evento sin terminar: la ficha se abre en cualquier evento del
  // histórico, y en uno de hace meses no hay nada que detectar. Y no se repite
  // un vídeo que la ficha ya enseña más abajo como careo, rueda de prensa o
  // pesaje.
  //
  // 🪤 Va con `await` directo, sin <Suspense>: la primera petición de cada
  // tramo de 120 s espera a YouTube (como mucho 3 s: son dos tandas de dos
  // llamadas en paralelo, ~0,2 s cada una medida el 28-sep); las
  // demás del tramo leen la caché. Ver liveBucket en lib/ufc-tv.ts.
  const liveWindowOpen = livePhase !== "none" && !eventOver && event.status !== "completed";
  const detectedLive =
    needsLiveDetection(event.liveVideoId) && liveWindowOpen
      ? (await getLivePick(event)).evento
      : undefined;
  const eventVideo = resolveEventVideo(event.liveVideoId, event.liveVideoTitle, detectedLive, [
    event.faceoffVideoId,
    event.pressVideoId,
    event.weighinVideoId,
    event.countdownVideoId,
  ]);

  // FE5b: hora de inicio de cada segmento para su encabezado de sección.
  const sectionTimes: Record<string, string | null> = {
    main: event.startTime,
    prelims: event.prelimsTime,
    early_prelims: event.earlyPrelimsTime,
    // No card_segment on any bout: one «Cartelera» group for the whole card,
    // which starts with its first segment. A past event has no schedule line
    // (5.4), so without this it lost its start time.
    cartelera: event.earlyPrelimsTime ?? event.prelimsTime ?? event.startTime,
  };

  // BE2: el pesaje solo existe en la semana del evento (se celebra la víspera)
  // o cuando ya pasó; en eventos lejanos ahorramos la query. La sección se
  // pinta únicamente si hay filas registradas. Comparación de strings ISO,
  // igual que isUpcoming/todayIso.
  const weekAhead = new Date();
  weekAhead.setUTCDate(weekAhead.getUTCDate() + 7);
  const weekAheadIso = weekAhead.toISOString().slice(0, 10);
  const isEventWeek =
    event.eventDate != null && event.eventDate.slice(0, 10) <= weekAheadIso;
  const weighIns =
    !isUpcoming || isEventWeek ? await getEventWeighIns(event.id) : [];

  // Datos estructurados: el único marcado de la fase 6 que Google puede
  // convertir en resultado enriquecido. Va sin nonce a propósito (ver el
  // encabezado de structured-data.ts). Las canceladas quedan fuera del cartel a
  // propósito: `bouts` ya las excluye.
  const jsonLd = serializeJsonLd(
    buildEventJsonLd({
      id: event.id,
      name: event.name,
      eventDate: event.eventDate,
      location: event.location,
      status: event.status,
      startTime: event.startTime,
      prelimsTime: event.prelimsTime,
      earlyPrelimsTime: event.earlyPrelimsTime,
      imageUrl: event.imageUrl,
      tagline: event.tagline,
      bouts: event.bouts.map((bout) => ({
        fightId: bout.fightId,
        red: { id: bout.red.id, name: bout.red.name },
        blue: { id: bout.blue.id, name: bout.blue.name },
      })),
    }),
  );

  // s22, tanda 4, «evento» (final/v2): the series goes to the rótulo and the
  // fight to the h1 («UFC Fight Night» · «Prochazka vs. Stirling»); the h1
  // still SAYS the whole name (the series in .sr), as Google and a screen
  // reader read it. The English tagline from ufc.com («Don't Miss A Moment
  // Of…») is no longer drawn (ajustes.md §5, DESIGN.md): it stays in the JSON-LD.
  const { series, title } = splitEventName(event.name);
  // [fecha-velada] Still to come, or on now: the two days of its night in Spain
  // and its hour, as the home writes them. 🪤 After 00:00 UTC an American card is
  // no longer isUpcoming with its fights still to be fought: it keeps its date.
  const toCome = isUpcoming || (livePhase !== "none" && !eventOver);
  const when = toCome ? veladaWhen(event) : null;
  const dateLabel = (toCome
    ? veladaWhenText(event)
    : // [juez-15] «Sáb 21 nov 2026»: the venue's own date, with its weekday.
      pastDayText(event.eventDate)) ??
    formatDate(event.eventDate);
  // Only a KNOWN main event writes a headline or gets the face-off: with every
  // bout_order NULL the first bout by id is not the main event in 42 of 331
  // past cards with a title fight (UFC 48 titled «Shamrock tumba a Leopoldo»).
  const mainBout = mainBoutOf(event.bouts);
  // While the event is LIVE the card is the scoreboard's row, drawn the same
  // as today (plan «evento-en-directo-intacto»: the live part is tanda 6).
  // 🪤 After 00:00 UTC an American card's date is already «yesterday», so
  // isUpcoming is false while the fights go on: no «Favorito de las casas»
  // box then (the fights to go are not results).
  const liveCard = livePhase === "live" && !eventOver;
  const headline = !isUpcoming && mainBout ? mainResultHeadline(mainBout) : null;
  const tally = !isUpcoming && !liveCard ? favoriteTally(sections.flatMap((section) => section.bouts)) : null;
  const bonuses = !isUpcoming ? bonusSummary(event.bouts) : null;
  const winner =
    headline?.winnerCorner && mainBout
      ? headline.winnerCorner === "red"
        ? mainBout.red
        : mainBout.blue
      : null;
  const fighterIds = [
    ...new Set(
      event.bouts.flatMap((bout) => [bout.red.id, bout.blue.id]).filter((id): id is number => id != null),
    ),
  ];
  // An upcoming card with a known main event and both corners named: that
  // bout is the face-off on top (final/v2/evento-proximo.html §1).
  const faceOffBout =
    isUpcoming && mainBout && mainBout.red.id != null && mainBout.blue.id != null ? mainBout : null;
  // t1/estelar-cifras (mock-up A, 6-dic): a past event's figures under the
  // headline. Not on the air: the live sample is not the final word yet.
  const withFigures = !isUpcoming && !liveCard;
  const [form, winnerBody, mainFight, mainRaw, frozen, forecastHistory, neighbours, recapFacts] = await Promise.all([
    liveCard && !faceOffBout ? Promise.resolve(null) : getEventForm(event.id, fighterIds),
    winner?.id != null ? getFighterBody(winner.id) : Promise.resolve(null),
    faceOffBout ? getFightDetail(faceOffBout.fightId) : Promise.resolve(null),
    // Never throws: it degrades to empty (one rejection here takes the page down).
    withFigures && mainBout ? getMainFightFigures(mainBout.fightId) : Promise.resolve(null),
    // [p-2] The frozen forecasts. It never throws (null on a failure), and the
    // catch is the owner's rule anyway (1-dic): the block can never take the
    // page down. Not on the air: the live card is the scoreboard's (tanda 6).
    liveCard ? Promise.resolve(null) : getEventForecasts(event.id).catch(() => null),
    // [p-5] The history band under it (cached 5 min, one read for every event).
    liveCard ? Promise.resolve(null) : getForecastHistory().catch(() => null),
    // [n-30] «Otras veladas». It never throws, and it goes here and not in its
    // own <Suspense>: arriving later it would push the footer down.
    liveCard ? Promise.resolve(null) : getEventNeighbours(event.id),
    // [crece-3] «La velada, contada». It never throws.
    withFigures && mainBout?.boutOrder != null ? getEventRecapFacts(event.id) : Promise.resolve(null),
  ]);
  let forecastBlock: ForecastBlock | null = null;
  if (frozen) {
    try {
      forecastBlock = buildForecastBlock(sections, frozen);
    } catch (error) {
      console.error(`forecast block of event ${event.id} skipped:`, (error as { message?: string })?.message);
    }
  }
  const historyBand = forecastBlock && forecastHistory && forecastHistory.rows.length > 0 ? forecastHistory : null;
  const mainFigures =
    mainBout && mainRaw
      ? buildMainFigures({ bout: mainBout, raw: mainRaw, eventDate: event.eventDate, now: new Date() })
      : null;
  const nightFigures = withFigures ? buildNightFigures(event.bouts) : null;
  const figures = mainFigures != null || nightFigures != null;
  const recap = withFigures
    ? buildEventRecap({ bouts: event.bouts, facts: recapFacts, eventDate: event.eventDate, now: new Date() })
    : null;
  const withFaceOff = faceOffBout != null && mainFight != null;
  const nextHeadline = withFaceOff ? upcomingMainHeadline(faceOffBout, form) : null;
  // [b-esqueleto] (7-dic): with no odds yet the card still gets its headline
  // (the day and the bouts): loading.tsx always reserves one, and without it the
  // card rose ~160 px when the page replaced the skeleton.
  const cardTitular =
    isUpcoming && !liveCard
      ? (cardHeadline(event.bouts) ?? cardHeadlineNoOdds(event.bouts, event))
      : null;
  const count = cardCount(sections);
  const oneGroup = !liveCard && sections.length === 1 && sections[0].key === "cartelera";
  const formCutoff = !isUpcoming && event.eventDate ? formatDate(event.eventDate) : null;
  const showActions = isUpcoming || (livePhase !== "none" && !eventOver);

  // [ev-10] No poster yet: the list's lettered badge in its place.
  const badge = isUpcoming && !event.imageUrl ? eventBadge(event.name) : null;
  const actions = showActions ? (
    <div className={isUpcoming ? "ev-act" : "ev-act ev-act--noposter"}>
      {/* 5.2 (the owner, 28-nov): the official poster inside the event,
          beside the buttons (under the face-off's tape when there is one). */}
      {event.imageUrl && isUpcoming ? (
        <figure className="ev-poster">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={event.imageUrl}
            alt={`Póster de ${event.name}`}
            width={1280}
            height={720}
            // Eager in the first screen; under the face-off it is
            // a screen down and the photos are the LCP.
            loading={withFaceOff ? "lazy" : "eager"}
            fetchPriority={withFaceOff ? "auto" : "high"}
          />
          <figcaption>Póster oficial de la UFC para esta velada.</figcaption>
        </figure>
      ) : null}
      {badge ? (
        <span className={badge.numbered ? "ev-badge ev-badge--ppv" : "ev-badge"} aria-hidden="true">
          <b>{badge.code}</b>
          <small>{badge.label}</small>
        </span>
      ) : null}
      <div>
        <div className="ev-when">
          {/* The main card's local time (FE5a) and each segment's (FE5b). */}
          {/* With prelims the segment line already says the main
              card's time: the lone start time would repeat it. */}
          {event.prelimsTime || event.earlyPrelimsTime ? (
            <EventScheduleLine
              earlyPrelimsTime={event.earlyPrelimsTime}
              prelimsTime={event.prelimsTime}
              startTime={event.startTime}
              className="ev-sched"
              timeClassName="ev-sched__t"
            />
          ) : (
            <EventStartTime startTime={event.startTime} />
          )}
        </div>
        <div className="ev-act__btns">
          {/* final/v2/evento-proximo.html: «Predecir esta pelea» for the
              main event (the same /enfrentamiento as the fighter page). Before
              the event only: on the air the mock-up leaves «Ver en directo». */}
          {withFaceOff && livePhase !== "live" ? (
            <Link
              className="btn btn--go"
              href={`/enfrentamiento?red=${faceOffBout.red.id}&blue=${faceOffBout.blue.id}`}
            >
              Predecir esta pelea
              <ArrowIcon />
            </Link>
          ) : null}
          {/* T3-A: in progress or < 24 h → /en-vivo; never once it is
              over. In `pre` no pulsing dot and no «directo» promise. */}
          {livePhase !== "none" && !eventOver ? (
            <Link className={livePhase === "live" ? "btn btn--go" : "btn btn--line"} href="/en-vivo">
              {livePhase === "live" ? (
                <>
                  <span className="live-dot inline-block size-1.5 rounded-full bg-white" />
                  Ver en directo
                </>
              ) : (
                "Seguir la velada"
              )}
              <ArrowIcon />
            </Link>
          ) : null}
          {/* r-7 (30-nov-2026): no «Entradas» here, by the owner's choice
              (final/v2 had it); the /eventos list keeps its ticket link. */}
          {/* S2-F, r-8: «Dónde verlo», where to watch it in Spain. */}
          {isUpcoming ? <EventWatchOptions hasEarlyPrelims={Boolean(event.earlyPrelimsTime)} /> : null}
        </div>
      </div>
    </div>
  ) : null;

  const header = (
    <div className="dh">
      <div className="volver">
        <BackLink
          href={isUpcoming ? "/eventos?view=proximos" : "/eventos?view=pasados"}
          label={isUpcoming ? "Eventos" : "Eventos pasados"}
        />
        <ShareButton path={`/eventos/${event.id}`} title={event.name} />
      </div>
      {/* With the face-off, «Próxima velada» is its centre panel's plate
          (final/v2/evento-proximo.html): the header's rótulo names the series. */}
      <Rotulo
        major={!withFaceOff}
        as="p"
        title={eventHeaderTitle({ upcoming: isUpcoming, live: liveCard, faceOff: withFaceOff, series })}
        meta={
          <>
            {series && !withFaceOff ? <b>{series}</b> : null}
            {series && !withFaceOff ? " · " : null}
            {withFaceOff ? <b>{dateLabel}</b> : dateLabel}
            {event.location ? ` · ${sedeEs(event.location)}` : null}
            {event.bouts.length > 0 ? ` · ${fightsLabel(event.bouts.length)}` : null}
          </>
        }
      />
      <h1 className="dh__h" id="h1">
        {series ? <span className="sr">{series}: </span> : null}
        {title}
      </h1>
      {bonuses ? (
        <p className="bonos" data-bonos>
          <BonusPlate long="Bonos de la noche" />
          {bonuses.fotn.length > 0 ? (
            <span>
              Pelea de la noche: <b>{bonuses.fotn.join(", ")}</b>
            </span>
          ) : null}
          {bonuses.fotn.length > 0 && bonuses.potn.length > 0 ? <span aria-hidden="true">·</span> : null}
          {bonuses.potn.length > 0 ? (
            <span>
              Actuación de la noche: <b>{listEs(bonuses.potn)}</b>
            </span>
          ) : null}
        </p>
      ) : null}
      {nextHeadline ? (
        <Titular secondary lede={nextHeadline.lede || undefined} className="ev-titular">
          {nextHeadline.pre}
          {nextHeadline.figure ? <b>{nextHeadline.figure}</b> : null}
          {nextHeadline.post}
        </Titular>
      ) : null}
    </div>
  );

  return (
    <div className="evd">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />

      {/* 1 · The header. An upcoming card with a known main event: that bout
          as the face-off (final/v2/evento-proximo.html §1), the header in its
          head and the poster and buttons in its foot. Otherwise, on the cage:
          back (5.1, >= 44 px), rótulo with the date, venue and bouts (5.4), the
          h1 and, on a past event, the bonuses of the night (5.17, only from
          fight_bonuses), the headline and the winner. */}
      {withFaceOff ? (
        <EventMainFaceOff
          fight={mainFight}
          head={header}
          after={actions}
          dateLabel={when?.day ?? dateLabel}
          ranks={{ red: rankPlate(faceOffBout.red.rank), blue: rankPlate(faceOffBout.blue.rank) }}
        />
      ) : (
        <JaulaBand className="rh" labelledBy="h1">
          {header}
          {/* On the air the buttons («Ver en directo») go right under the
              header, as before: not 800 px down under the poster. */}
          {liveCard ? actions : null}
          {!isUpcoming && (headline || tally || event.imageUrl || figures) ? (
            <div
              className={[
                "res-top",
                winner ? null : "res-top--nowin",
                figures ? "res-top--cifras" : null,
                // No main-event figures (no fight_stats, no live sample): the
                // night goes back under the headline, or the first column
                // would be empty (evento.css, 1a').
                figures && !mainFigures ? "res-top--sin-estelar" : null,
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {headline ? (
                <Titular lede={headline.lede || undefined} className="ev-titular">
                  {headline.pre}
                  {headline.figure ? <b>{headline.figure}</b> : null}
                  {headline.post}
                </Titular>
              ) : (
                <span className="res-head" />
              )}
              {winner ? (
                <figure className="rh__win" aria-labelledby="rh-win-c">
                  <FighterFullBody
                    name={winner.name}
                    fullBodyUrl={winnerBody?.fullBodyUrl ?? null}
                    standingBodyUrl={winnerBody?.standingBodyUrl ?? null}
                    headshotUrl={winner.headshotUrl}
                    division={mainBout?.weightClass ?? null}
                    preference="full-first"
                    loading="eager"
                    className="rh__ph"
                  />
                  <figcaption id="rh-win-c">
                    <span className="plate plate--tally">Gana</span>
                    <b>{winner.name}</b>
                    {/* No record: the row's is the stored one, not the one
                        the win left him with («Gana … 12-0-0» read wrong). */}
                    {mainBout?.method ? <span>{formatMethod(mainBout.method)}</span> : null}
                  </figcaption>
                </figure>
              ) : null}
              {/* Mock-up A3 (6-dic): the main event's figures under the
                  headline on a desktop; on a phone under the winner's photo
                  and before the bookmakers' box (the grid's areas in
                  evento.css: the DOM order is the phone's). */}
              {mainFigures ? <MainFightFiguresPanel figures={mainFigures} /> : null}
              <div className="res-side">
                {tally ? <FavoriteTallyBox tally={tally} sections={sections} /> : null}
                {/* 5.2: the official poster stays inside a past event too, under
                    the bookmakers' box (lazy: on a phone it is below the fold). */}
                {event.imageUrl ? (
                  <figure className="ev-poster">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={event.imageUrl}
                      alt={`Póster de ${event.name}`}
                      width={1280}
                      height={720}
                      loading="lazy"
                      decoding="async"
                    />
                    <figcaption>Póster oficial de la UFC para esta velada.</figcaption>
                  </figure>
                ) : null}
              </div>
              {/* «La noche, en N cifras»: a row across the three columns,
                  under them (A3); on a phone, last, after the poster. */}
              {nightFigures ? <NightFiguresPanel figures={nightFigures} /> : null}
            </div>
          ) : null}

          {liveCard ? null : actions}
        </JaulaBand>
      )}

      {/* 1b · [crece-3] «La velada, contada»: over the card (mock-up B, 2-ene-2027). */}
      {recap ? <EventRecap stories={recap} series={series} bonuses={bonuses != null} /> : null}

      {/* 2 · The card (5.10-5.21). */}
      <section className="band" aria-labelledby="card-t">
        <div className="wrap">
          {/* [ev-8] final/v2/evento-proximo.html §2: «Cartelera» and its bouts
              over the headline. On the air the scoreboard's rows go as they were. */}
          {liveCard || sections.length === 0 ? (
            <h2 className="sr" id="card-t">
              {isUpcoming ? "Cartelera" : "Cartelera con resultados"}
            </h2>
          ) : (
            <Rotulo
              id="card-t"
              title={isUpcoming ? "Cartelera" : "Cartelera con resultados"}
              meta={
                <>
                  <b>{count.total}</b>
                  {count.split ? ` · ${count.split}` : null}
                  {isUpcoming ? " · hora de España" : null}
                </>
              }
            />
          )}
          {/* final/v2/evento-proximo.html §2: the headline over the card,
              from the odds (the clearest favourite, the gaps, the closest);
              with no odds yet, the day and the bouts (b-esqueleto). */}
          {cardTitular ? (
            <div className="card-top">
              <Titular secondary lede={cardTitular.lede || undefined}>
                {cardTitular.pre}
                <b>{cardTitular.figure}</b>
                {cardTitular.post}
              </Titular>
            </div>
          ) : null}
          {sections.length > 0 ? (
            sections.map((section) => (
              <section key={section.key} aria-label={section.label}>
                <div className="grp">
                  {/* One group for the whole card (no segments yet): the rótulo
                      above already says «Cartelera» and the bouts. */}
                  <h3>{oneGroup ? "Todos los combates" : section.label}</h3>
                  <p>
                    <EventSectionTime time={sectionTimes[section.key] ?? null} className="grp__time" />
                    {sectionTimes[section.key] && !oneGroup ? " · " : null}
                    {oneGroup ? null : section.bouts.length === 1 ? "1 combate" : `${section.bouts.length} combates`}
                  </p>
                </div>
                {liveCard ? (
                  // Live: the scoreboard's row (tanda 6).
                  <div className="board">
                    {section.bouts.map((bout) => (
                      <EventBoutRow
                        key={bout.fightId}
                        bout={bout}
                        showRanks={isUpcoming}
                        eventDate={event.eventDate}
                        headshotSize="large"
                      />
                    ))}
                  </div>
                ) : (
                  <ol className={isUpcoming ? "board board--next" : "board"} aria-label={section.label}>
                    {section.bouts.map((bout) => (
                      <EventCardRow
                        key={bout.fightId}
                        bout={bout}
                        past={!isUpcoming}
                        showRanks={isUpcoming}
                        eventDate={event.eventDate}
                        form={form}
                        formCutoff={formCutoff}
                        face="bust"
                      />
                    ))}
                  </ol>
                )}
              </section>
            ))
          ) : (
            <p className="ev-empty">
              {isUpcoming ? "Cartelera por confirmar." : "No hay peleas registradas para este evento."}
            </p>
          )}

          {sections.length > 0 && !liveCard ? (
            <p className="res-foot">
              {isUpcoming
                ? "El % es lo que las casas de apuestas dan a su favorito, sacado de las cuotas: es el mercado, no el modelo. Abre cada combate con su flecha para ver cómo llega cada luchador: sus 5 últimos combates en la UFC, el más reciente a la izquierda."
                : "V = gana (placa llena) · D = pierde (placa hueca). El % es lo que las casas de apuestas daban a su favorito: es el mercado, no el modelo. Abre cada combate con su flecha para ver cómo llegaba cada luchador: sus 5 últimos combates en la UFC antes de esta velada."}
            </p>
          ) : null}

          {/* BE7 (5.21): cancelled bouts of an UPCOMING event, folded at the
              end. Small faces on purpose (the owner, 30-oct) and on a grey plate
              (14-dic): these fights will not happen. */}
          {isUpcoming && event.cancelledBouts.length > 0 ? (
            <details className="ev-cancel">
              <summary>
                <span className="ev-cancel__chev" aria-hidden="true">
                  ›
                </span>
                Peleas canceladas ({event.cancelledBouts.length})
              </summary>
              <div className="ev-cancel__rows">
                {event.cancelledBouts.map((bout) => (
                  <EventBoutRow key={bout.fightId} bout={bout} eventDate={event.eventDate} />
                ))}
              </div>
            </details>
          ) : null}
        </div>
      </section>

      {/* 3 · [p-2] «Pronósticos de la velada» (final/ideas-next-fight/
          pronosticos-v2.html): only with forecasts frozen for this event. */}
      {forecastBlock ? (
        <ForecastsBlock
          block={forecastBlock}
          past={!isUpcoming}
          // [d-12] «Predicciones pasadas»: to the history band, when there is one.
          historyHref={historyBand ? "#historial" : undefined}
        />
      ) : null}
      {/* [p-5] «Historial de aciertos»: with the block only, and only with
          some night frozen (the read failed → no band). */}
      {historyBand ? <ForecastHistoryBand history={historyBand} /> : null}

      {/* El directo de la UFC, entre las peleas y los vídeos de la velada. Va
          ANTES a propósito: el careo y el pesaje son de la víspera y esto es de
          esta noche, así que lo más actual queda arriba. Si el evento no tiene
          directo, no se pinta nada — ni un hueco ni un «no disponible». Con
          'off' en la columna, tampoco: resolveEventVideo devuelve 'off' y 'off'
          no es un vídeo. [d-6]: su columna solo se pinta con directo, para no
          dejar un hueco vacío encima de la banda. */}
      {eventVideo && eventVideo !== "off" ? (
        <div className="wrap evd__videos">
          <EventLiveEmbed
            videoId={eventVideo.videoId}
            videoTitle={eventVideo.title}
            channel={eventVideo.channel}
            state={eventVideo.state}
            eventName={event.name}
            // 🪤 NO BASTA CON isMainEventFinished, y lo cazó un control positivo:
            // se puso el vídeo en UFC 306 (2024, completed) y la sección SE PINTÓ.
            //
            // El motivo es que esa función se rinde cuando ningún combate tiene
            // `bout_order` —devuelve false porque no sabe cuál es el estelar— y en
            // el histórico eso es lo normal: los 10 combates del 357 tienen método
            // y ganador, y los 10 tienen bout_order a NULL. Está pensada para la
            // ventana del directo, donde ESPN sí lo da.
            //
            // Así que se combinan las tres señales, que cubren momentos distintos:
            //   · isMainEventFinished — la noche de la velada, cuando el estelar ya
            //     cayó pero el cron todavía no ha marcado el evento;
            //   · status 'completed'  — el estado normal de un evento pasado;
            //   · livePhase 'none'    — sin ventana de directo abierta.
            eventOver={eventOver || event.status === "completed" || livePhase === "none"}
            className="mt-8"
          />
        </div>
      ) : null}

      {/* [d-6] «Vídeos de la velada» (maqueta-d-6-reproductor-pesaje.html): the
          face-off, the press conference and the weigh-in in ONE player with
          its list (the last published on first), and the weigh-in table
          beside its headline, in a cage band. It replaces the three loose
          sections of the 768 px column. The ids and the REAL titles go in here:
          on screen the band reads the video's own title, never «Careo oficial»
          alone (the UFC 331 short, migration 029). The same id is never listed
          twice, and the press conference is set by hand only (migration 033). */}
      <EventVideosBand
        videos={buildEventVideos({
          eventName: event.name,
          eventDate: event.eventDate,
          upcoming: isUpcoming,
          countdownVideoId: event.countdownVideoId,
          countdownVideoTitle: event.countdownVideoTitle,
          faceoffVideoId: event.faceoffVideoId,
          faceoffVideoTitle: event.faceoffVideoTitle,
          pressVideoId: event.pressVideoId,
          pressVideoTitle: event.pressVideoTitle,
          weighinVideoId: event.weighinVideoId,
          weighinVideoTitle: event.weighinVideoTitle,
          today: madridToday(new Date()),
          hasWeighIns: weighIns.length > 0,
          broadcastVideoId: eventVideo && eventVideo !== "off" ? eventVideo.videoId : null,
        })}
        weighIns={weighIns}
        bouts={event.bouts}
        eventDate={event.eventDate}
        sede={sedeEs(event.location)}
      />

      {/* 4 · [n-30] The previous and the next event. Never on the air. */}
      {neighbours ? <EventNav {...neighbours} eventDate={event.eventDate} now={new Date()} /> : null}
    </div>
  );
}
