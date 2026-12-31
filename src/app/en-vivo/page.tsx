import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { ShortsSlot } from "@/components/broadcast/shorts-slot";
import { EventLiveEmbed } from "@/components/event-live-embed";
import { EventWeighInsSection } from "@/components/event-weigh-ins";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import { LiveBoutRow } from "@/components/live/live-bout-row";
import { LiveDuel, LivePrediction, openerNoOddsNote } from "@/components/live/live-duel";
import { LiveFilm } from "@/components/live/live-film";
import { LiveLineRow } from "@/components/live/live-line-row";
import { LiveHead, LiveTicker, RoundsLegendLine, type LiveHeadEvent } from "@/components/live/live-head";
import { LiveWhy } from "@/components/live/live-why";
import { LiveIdle } from "@/components/live/live-idle";
import { IdleRefresh } from "@/components/live/idle-refresh";
import { LiveNight } from "@/components/live/live-night";
import { LiveStatsBand, type SlotTimes } from "@/components/live/live-stats-band";
import { ResultDrop } from "@/components/live/result-drop";
import { mainBoutOf } from "@/lib/event-card";
import { EARLY_PRELIMS_LABEL } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import { cardHeading } from "@/lib/live-card-heading";
import type { LiveFightStats } from "@/lib/live-stats";
import { idleWakeAt } from "@/lib/idle-refresh";
import { liveClock } from "@/lib/live-clock";
import { loadLiveExtras } from "@/lib/live-extras";
import { closedRoundCalls, closedThrough } from "@/lib/live-round-winner";
import { modelWhyFor } from "@/lib/live-why";
import { LIVE_PLAYER_COLUMN } from "@/lib/live-player-column";
import { enVivoShorts, loadLiveSnapshot, withFixtureSignal } from "@/lib/live-snapshot";
import { alignForecasts } from "@/lib/model-tally";
import { getModelForecasts } from "@/lib/queries/model-forecasts";
import { buildLiveView, liveSegmentAt, screenOff, type ScreenOffReason } from "@/lib/live-view";
import type { LiveRow, LiveView } from "@/lib/live-view-types";
import { getLivePick, needsLiveDetection, resolveEventVideo } from "@/lib/ufc-tv";
import { getUfcShorts } from "@/lib/ufc-shorts";
import { diasHastaLaVelada } from "@/lib/ufc-today";

// Route CSS of /en-vivo, all under .dir (amendment 3 of plan-t6b; guarded by
// src/lib/directo-css.test.ts). The same list in loading.tsx and error.tsx.
// [d-20] No longer the home's portada-resultados.css: «La sala» draws no .hres.
import "./directo-cabecera.css";
import "./directo-duelo.css";
import "./directo-pelicula.css";
import "./directo-fila.css";
import "./directo-bandas.css";
import "./directo-sin.css";
import "./directo-cae.css";
import "./directo-pagina.css";
import "./directo-revive.css";

// /en-vivo, the night of the event (tanda 6b, piece B12; final/v2/directo.html).
// One chain, all on the server: loadLiveSnapshot (the reads) → buildLiveView
// (the seven states: lib/live-view.ts) → loadLiveExtras (photos, next/last
// event) → the blocks of components/live/. AutoRefresh (inside LiveHead)
// re-renders it every 20 s during the night and every 90 s before it.
//
// Rules this file keeps (plan-t6b and its amendments):
// - The broadcast player sits in ONE cell of the AHORA grid (.tvw) in every
//   state, and nothing animated is an ancestor of it (P0-4, turnero-intacto):
//   no class here animates, and «lo que cae» (ResultDrop) never marks it.
// - Whether the player shows its switched-off screen is screenOff(video, the
//   event's end, the slot on the air), NEVER the page state (P0-3): between two
//   prelims the free stream stays the same node.
// - Two live regions only (amendment 10): the p.sr below, with the state's
//   message, and AutoRefresh's connection notice.
// - The broadcast embed, the face-off and the weigh-ins stay written here as
//   they are (live-embed-callsites and video-titles-callsites read this file);
//   the face-off and the weigh-ins keep their own players (the single player is
//   postponed, d-6). s22 (the owner, 3-dic, the phone): no .more anchors to
//   them any more; from the fight on, the weigh-in folds into a closed
//   <details> (WEIGH_IN_OPEN), and its facade mounts no iframe until played.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "UFC en directo: resultados y estadísticas",
  description:
    "Sigue la velada de la UFC en directo: el combate en curso, sus estadísticas y los resultados provisionales al momento. Entre semana, revive la última.",
  alternates: { canonical: "/en-vivo" },
};

const HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const HOUR_ZONE = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "short",
});

// ── The switched-off screen ─────────────────────────────────────────────────

type OffText = { plate: string; title: string; text: string };

/**
 * What the switched-off screen says for each reason of screenOff (D4: no pay
 * platform named). `days` is diasHastaLaVelada: the pre phase opens 24 h
 * ahead, so on the Friday afternoon a bare «a las 16:00» reads as an hour gone
 * by; the day goes with it, as in the page's p.sr (previaMessage).
 */
function offText(reason: ScreenOffReason, opensAt: Date | null, days: number | null): OffText {
  switch (reason) {
    case "terminado":
      return {
        plate: "Finalizado",
        title: "La velada ha terminado",
        text: "La retransmisión en abierto ya no está en directo. Los resultados, en la cartelera de abajo.",
      };
    case "estelar":
      return {
        plate: "Fuera de emisión",
        title: "El estelar no se emite gratis",
        text: "Aquí solo sale lo que la UFC emite gratis en su canal de YouTube.",
      };
    case "previa": {
      const at = opensAt ? HOUR.format(opensAt) : null;
      const day = days === 0 ? "hoy" : days === 1 ? "mañana" : null;
      return {
        plate: at ? (day ? `${day === "hoy" ? "Hoy" : "Mañana"} a las ${at}` : `Empieza a las ${at}`) : "Por empezar",
        // 5-dic: the 1105's prelims were only on Fight Pass. With no video (that is why this screen
        // shows) nothing confirms a free stream: the hour of the night, and no promise.
        title: at ? `La velada empieza${day ? ` ${day}` : ""} a las ${at}` : "La velada aún no ha empezado",
        text: "Si la UFC abre una emisión gratis en YouTube, saldrá aquí.",
      };
    }
    default:
      return {
        plate: "Fuera de emisión",
        title: "Sin señal en abierto",
        text: "La UFC no ha abierto la retransmisión de este tramo en su canal de YouTube.",
      };
  }
}

function OffScreen({ reason, opensAt, days }: { reason: ScreenOffReason; opensAt: Date | null; days: number | null }) {
  const t = offText(reason, opensAt, days);
  return (
    <div className="screen mon" data-off={reason}>
      <div className="mon__noise" aria-hidden="true"></div>
      <span className="plate plate--dim screen__bug">{t.plate}</span>
      <div className="screen__off">
        <b>{t.title}</b>
        <span>{t.text}</span>
      </div>
    </div>
  );
}

// ── The card ────────────────────────────────────────────────────────────────

const GROUP_NAME: Record<string, string> = {
  main: "Cartelera estelar",
  prelims: "Preliminares",
  early_prelims: EARLY_PRELIMS_LABEL,
};

/**
 * `id` is the block's React key: its slot plus how many blocks of that slot
 * came before it. Never a row's fightId: a change of order or of card would
 * remount the whole block (rows, headshots, focus) on the router.refresh.
 */
type CardGroup = { key: string; id: string; name: string; at: Date | null; rows: LiveRow[] };

/** The view's rows (already in the page's order) cut into runs of the same slot. */
function cardGroups(rows: LiveRow[], slots: SlotTimes): CardGroup[] {
  const groups: CardGroup[] = [];
  const seen = new Map<string, number>();
  for (const row of rows) {
    const segment = row.bout.cardSegment ?? "";
    const key = segment in GROUP_NAME ? segment : "main";
    const tail = groups[groups.length - 1];
    if (tail && tail.key === key) {
      tail.rows.push(row);
    } else {
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      groups.push({
        key,
        id: `${key}-${nth}`,
        name: GROUP_NAME[key],
        at: slots[key as keyof SlotTimes] ?? null,
        rows: [row],
      });
    }
  }
  return groups;
}

/** The fight's significant strikes from ESPN's live row, null before both are known. */
function sigOf(row: LiveRow, stats: LiveFightStats | undefined): { red: number; blue: number } | null {
  const r = row.bout.red.id != null ? stats?.byFighter[String(row.bout.red.id)]?.ssl : null;
  const b = row.bout.blue.id != null ? stats?.byFighter[String(row.bout.blue.id)]?.ssl : null;
  return r != null && b != null ? { red: r, blue: b } : null;
}

const ON_STAGE = new Set<LiveView["state"]>(["combate", "sellando", "resultado"]);

/**
 * s22 (the owner, 3-dic): the weigh-in is open only in the previa (the night
 * before, people come for it); from the fight on it folds, so on the phone the
 * card is not followed by a screen and a half of weights. Every other state
 * that draws it (combate, sellando, resultado, entre, terminado) starts closed.
 */
const WEIGH_IN_OPEN = new Set<LiveView["state"]>(["previa"]);

/** «Ver el pesaje · 24 luchadores ▾»: what the fold holds, from the data. */
function weighInSummary(fighters: number, hasVideo: boolean): string {
  if (fighters > 0) return `Ver el pesaje · ${fighters} ${fighters === 1 ? "luchador" : "luchadores"}`;
  return hasVideo ? "Ver el pesaje · vídeo" : "Ver el pesaje";
}

export default async function LivePage() {
  // With EN_VIVO_FIXTURE=1 and its cookie (never in production) the data are
  // canned; `fixture` says which state, and is marked on the page's root so an
  // e2e can FAIL (not skip) against a real server.
  //
  // [c-t6] The ticker's «▶ Shorts», started BEFORE the reads and not awaited
  // here: the promise goes down to the <Suspense> in the ticker's slot, so
  // YouTube never holds the night back (getUfcShorts never throws; cached
  // 30 min and shared with the home: no extra quota per refresh). enVivoShorts
  // only changes it in the canned mode (the e2e's cookie, lib/live-snapshot.ts).
  const shortsPromise = enVivoShorts(getUfcShorts());
  const snap = await loadLiveSnapshot();
  const { fixture, now, candidate, event, weighIns, liveStats, sampleSeries } = snap;
  const view = buildLiveView(snap, now);
  const extras = await loadLiveExtras(view, snap);
  const fixtureMark = fixture ? { "data-en-vivo-fixture": fixture } : {};
  const message = (
    <p className="sr" aria-live="polite" id="live-msg">
      {view.srMessage}
    </p>
  );

  if (view.state === "sin" || !candidate || !event) {
    return (
      <div className="dir" {...fixtureMark}>
        <LiveIdle hero={extras.nextHero} last={extras.lastEvent} sala={extras.sala ?? null} now={now} />
        {/* [d-20] Refreshes itself cheaply (visible tab, every few minutes, and
            just after the previa / live instants): «se enciende sola» is true. */}
        <IdleRefresh wakeAt={idleWakeAt(extras.nextHero, now.getTime())} />
        {message}
      </div>
    );
  }

  // The main event fell (by result or by ESPN, past the sealing cap): the
  // page is «terminado». A main event still SEALING keeps it live.
  const over = view.state === "terminado";

  // [la-noche] The model's forecasts frozen before the night, for «La noche»
  // (lib/model-tally.ts) and [t6-4] the model against the bookmakers (AHORA's
  // bar and the rows' mark). Started now, awaited below beside YouTube's.
  // Never throws (null on a failure: no counter, no note, no model pieces).
  // Canned mode never touches the base: its made-up frozen forecasts.
  const modelForecastsP = fixture
    ? import("@/lib/__fixtures__/en-vivo-estados").then((m) => m.enVivoFixtureModel(event.bouts))
    : getModelForecasts(event.id);

  // The broadcast: the id written by hand in events.live_video_id if there is
  // one (the column rules, and 'off' switches it all off), else the live UFC TV
  // detected on YouTube for THIS event (lib/ufc-tv.ts). Asked in 'pre' and
  // 'live' (the Spanish preview starts ~1 h before the first slot), never once
  // over. The face-off and the weigh-in are never repeated as the broadcast.
  //
  // 🪤 Plain `await`, no <Suspense>: the first request of each 120 s bucket
  // waits for YouTube (3 s at most); the others read the cache (liveBucket).
  const detectedLive =
    needsLiveDetection(event.liveVideoId) && !over ? (await getLivePick(event)).evento : undefined;
  // withFixtureSignal: d-16's canned «En directo» (a no-op on the real path).
  const eventVideo = withFixtureSignal(
    resolveEventVideo(event.liveVideoId, event.liveVideoTitle, detectedLive, [
      event.faceoffVideoId,
      event.weighinVideoId,
    ]),
    snap.fixtureSignal,
  );
  const off = screenOff(eventVideo, over, liveSegmentAt(candidate, now));
  const modelForecasts = await modelForecastsP;
  // [t6-4] fight id → the model's frozen p for TODAY's red corner (swapped
  // corners and «pareja barajada» reconciled, as «La noche» counts them).
  const modelRed = alignForecasts(view.rows, modelForecasts ?? []);

  const slots: SlotTimes = {
    early_prelims: parseEventTimestamp(candidate.earlyPrelimsTime),
    prelims: parseEventTimestamp(candidate.prelimsTime),
    main: parseEventTimestamp(candidate.startTime ?? event.startTime),
  };
  const firstSlot = slots.early_prelims ?? slots.prelims ?? slots.main ?? null;
  const headEvent: LiveHeadEvent = {
    eventDate: candidate.eventDate,
    startTime: candidate.startTime,
    prelimsTime: candidate.prelimsTime,
    earlyPrelimsTime: candidate.earlyPrelimsTime,
    name: event.name,
    location: event.location,
  };

  const focus = view.focus;
  const focusStats = focus ? liveStats.get(focus.bout.fightId) : undefined;
  const period = focusStats?.period ?? null;
  // [n-20] The raw mark: focus.pause goes when the writer falls silent, and then ESPN's «End R2»
  // still means neither a break nor an end.
  const pause = focus?.confirmed ? focusStats?.pause : undefined;

  // [t6-4] Mejora 3: who landed more in each CLOSED round of the focus, for the
  // pills of the state line. Never a round half way: in combate the ones
  // before ESPN's period, and that one too from the break's first pass.
  const roundCalls = focus
    ? closedRoundCalls(
        sampleSeries.get(focus.bout.fightId) ?? [],
        focus.bout.red.id,
        focus.bout.blue.id,
        closedThrough({
          state: view.state,
          period,
          rest: !pause &&liveClock(period, focusStats?.displayClock ?? null, focusStats?.statusName ?? null).rest,
          endRound: focus.bout.endRound,
        }),
      )
    : null;

  // The odds bar: the fight in focus; in the previa, the main event (the
  // mock-up's «Favorito de las casas · estelar, 19:00»), with a note when the
  // opener has no odds.
  const mainBout = mainBoutOf(view.rows.map((r) => r.bout));
  const mainRow = view.rows.find((r) => r.bout === mainBout) ?? null;
  const prediction =
    view.state === "previa" && mainRow
      ? {
          row: mainRow,
          aside: slots.main ? `estelar, ${HOUR.format(slots.main)}` : "estelar",
          note: focus && focus !== mainRow ? openerNoOddsNote(focus) : null,
        }
      : focus
        ? { row: focus, aside: undefined, note: null }
        : null;

  // The film of the fight on, sealing or just decided (LiveFilm is null with no samples).
  const filmProps =
    focus && ON_STAGE.has(view.state)
      ? {
          fightId: focus.bout.fightId,
          samples: sampleSeries.get(focus.bout.fightId) ?? [],
          bodies: extras.bodies,
          red: focus.bout.red,
          blue: focus.bout.blue,
          scheduledRounds: focus.bout.scheduledRounds,
          live: view.state === "combate",
          weightClass: focus.bout.weightClass,
          // [crece-6] how it ends, once ESPN gives it: «KO, gana Vera»
          method: focus.bout.method,
          winnerId: focus.bout.winnerId,
          // [reloj] once over, the film's clock is the record's, as the scoreboard
          endRound: focus.bout.endRound,
          endTime: focus.bout.endTime,
          // [e-ko-mitad] the view's time, so the film and the scoreboard agree on a held «End»
          now,
          lastPass: focusStats?.updatedAt ?? null,
          pause,
        }
      : null;
  const film = filmProps ? <LiveFilm {...filmProps} /> : null;
  // [t6-4] Mejora 1: why the model goes with someone, from the factors frozen with its pick
  // (same read and cache as «La noche»; never /api/predict). The bar's fight, whichever state.
  const predictionWhy = prediction
    ? modelWhyFor(view.rows, modelForecasts ?? [], prediction.row.bout)
    : null;
  // [t6-4] At ≤ 900 px the pills' line goes under the player (no room above it): on phones in the
  // strip, from 601 px in a row of its own ([n-18] .rd-under; CSS shows one of the copies).
  const underLegend =
    focus && roundCalls && roundCalls.length > 0 ? (
      <RoundsLegendLine calls={roundCalls} redName={focus.bout.red.name} blueName={focus.bout.blue.name} />
    ) : null;

  const groups = cardGroups(view.rows, slots);
  const hasWeighIns = weighIns.length > 0 || Boolean(event.weighinVideoId);
  // The previa: it is the card, not «Resultados» (lib/live-card-heading.ts).
  const heading = cardHeading(view);

  return (
    <div className="dir" {...fixtureMark}>
      {/* [c-t6] With «▶ Shorts», as the mock-up's ticker. The open monitor
          hangs over the broadcast's column (coversPlayers): while it is open
          the broadcast waits on its poster, nothing plays behind it, and it
          comes back, muted, when the monitor closes. A short played in it is
          the visitor's player: the turn manager never has it and the broadcast
          on at once. The face-off and the weigh-in below are outside the turn;
          the monitor stops them when it opens, and their ▶ or the
          broadcast's closes it (e2e/en-vivo-shorts.spec.ts). Between THEM and
          the broadcast nothing is settled yet: they can play at once. */}
      <LiveTicker
        view={view}
        event={headEvent}
        now={now}
        slot={
          <Suspense fallback={null}>
            <ShortsSlot shorts={shortsPromise} coversPlayers />
          </Suspense>
        }
      />

      {/* AHORA: the event, the state line, the duel, the player and the odds. */}
      <section className="ahora air" aria-labelledby="ev-h">
        <div className="wrap ahora__g">
          <LiveHead view={view} event={headEvent} now={now} period={period} rounds={roundCalls} />
          {focus ? (
            <LiveDuel
              fase={view.state}
              row={focus}
              bodies={extras.bodies}
              sig={sigOf(focus, focusStats)}
              startsAt={firstSlot}
              now={now}
              upNext={view.upNext ?? null}
            />
          ) : null}
          <div className="tvw">
            {off == null && eventVideo && eventVideo !== "off" ? (
              <EventLiveEmbed
                videoId={eventVideo.videoId}
                videoTitle={eventVideo.title}
                channel={eventVideo.channel}
                state={eventVideo.state}
                eventName={event.name}
                // 🪤 WITHOUT THIS THE PAGE CONTRADICTS ITSELF: the head says
                // «Finalizado» and the embed went on with «Retransmisión
                // oficial» over «UFC 330 | Previa del Evento ¡EN VIVO!» for 2-4 h
                // on the night of UFC 330 (15-ago-2026). screenOff already
                // switches the screen off once over; this is the embed's own gate.
                eventOver={over}
              />
            ) : (
              // The player's own column, as EventLiveEmbed and the skeleton's
              // monitor (loading.tsx): at 769-900 px .tvw bleeds to the edges,
              // and without it the screen was 900 × 506 against 768 × 432.
              <div className={`mx-auto w-full ${LIVE_PLAYER_COLUMN.page}`}>
                <OffScreen reason={off ?? "sin-senal"} opensAt={firstSlot} days={diasHastaLaVelada(candidate, now)} />
              </div>
            )}
          </div>
          {/* Option D (s22, 3-dic): on phones (≤ 600 px) the film's score and chart
              as a strip right UNDER the player and before the odds; CSS hides it
              wider and, on phones, hides the same two in «Combate a combate»,
              whose legend and note stay there. Below the player on purpose: it
              grows and shrinks with the fight and must never push it (P0-4). */}
          {filmProps ? <LiveFilm {...filmProps} part="strip" roundsLegend={underLegend} /> : null}
          {underLegend ? <div className="rd-under">{underLegend}</div> : null}
          {prediction ? (
            <LivePrediction
              fase={view.state}
              row={prediction.row}
              aside={prediction.aside}
              note={prediction.note}
              model={modelRed.get(prediction.row.bout.fightId) ?? null}
              why={predictionWhy ? <LiveWhy why={predictionWhy} /> : null}
            />
          ) : null}
        </div>
      </section>

      <LiveStatsBand view={view} film={film} stats={focusStats ?? null} slots={slots} now={now} />
      <LiveNight view={view} slots={slots} model={modelForecasts} />

      {/* The card: LiveBoutRow, one link per fight to its page. No fold (D3). */}
      <section className="band band--2" aria-labelledby="card-t">
        <div className="wrap">
          <Rotulo
            major
            title={heading.title}
            id="card-t"
            meta={
              <>
                <b>{heading.count}</b>
                {over ? null : " · en el orden de la noche"}
              </>
            }
          />
          {groups.length > 0 ? (
            groups.map((group) => (
              <div key={group.id} className="cl">
                <p className="cl__g lbl">
                  <b>{group.name}</b>
                  {group.at ? ` · ${HOUR_ZONE.format(group.at)}` : null}
                </p>
                <ol className="board board--dir">
                  {group.rows.map((row) =>
                    // [n-20] a finished fight, in one line until the night is over
                    !over && row.state === "finished" ? (
                      <LiveLineRow key={row.bout.fightId} row={row} />
                    ) : (
                      <LiveBoutRow
                        key={row.bout.fightId}
                        row={row}
                        round={row.confirmed ? (liveStats.get(row.bout.fightId)?.period ?? null) : null}
                        model={modelRed.get(row.bout.fightId) ?? null}
                      />
                    ),
                  )}
                </ol>
              </div>
            ))
          ) : (
            <p className="card__none">Cartelera por confirmar.</p>
          )}
          <div className="card__foot">
            <p>
              Los resultados de esta noche son <b>provisionales</b>: llegan de ESPN, como las tarjetas de los
              jueces. Mañana los confirma UFCStats.
            </p>
            <Link className="btn btn--line" href={`/eventos/${event.id}`}>
              Ficha del evento
              <ArrowRight className="ico" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* The face-off, its own player (P1-9). «Careo oficial» names the SECTION;
          what the video is, its REAL title says under the player (migration
          029): the 17 s short that slipped into UFC 331 went out as «Careo
          oficial» with nothing to say otherwise. */}
      {event.faceoffVideoId ? (
        <section className="band dir-vid" id="careo" aria-labelledby="careo-t">
          <div className="wrap">
            <Rotulo title="Careo oficial" id="careo-t" />
            <div className="dir-vid__p">
              {/* t1/careo-marco: the live player's frame and band (VideoBand). */}
              <VideoBand brand="Careo oficial" title={event.faceoffVideoTitle}>
                <FightVideoPlayer
                  videoId={event.faceoffVideoId}
                  title={event.faceoffVideoTitle ?? `Careo · ${event.name}`}
                  label="Careo oficial"
                />
              </VideoBand>
            </div>
          </div>
        </section>
      ) : null}

      {/* The official weigh-in (the owner wants it here too: this is where people
          are on the night). It hides itself with no rows and no video. s22: in
          a <details>, open in the previa only (WEIGH_IN_OPEN). Its player is a
          facade (YouTubeFacade, in-place): no iframe until it is played, and it
          is not in the playback turn: played, it sounds along with the
          broadcast (only the «▶ Shorts» monitor stops it). */}
      {hasWeighIns ? (
        <div className="band dir-wi" id="pesaje">
          <div className="wrap">
            <details className="dir-wi__d" open={WEIGH_IN_OPEN.has(view.state)}>
              <summary className="dir-wi__s">
                <span>{weighInSummary(weighIns.length, Boolean(event.weighinVideoId))}</span>
                <ChevronDown className="ico dir-wi__chev" aria-hidden="true" />
              </summary>
              <EventWeighInsSection
                weighIns={weighIns}
                bouts={event.bouts}
                videoId={event.weighinVideoId}
                videoTitle={event.weighinVideoTitle}
                eventName={event.name}
              />
            </details>
          </div>
        </div>
      ) : null}

      {message}
      <ResultDrop
        rows={view.rows.map((r) => ({ fightId: r.bout.fightId, state: r.state }))}
        focusId={focus?.bout.fightId ?? null}
      />
    </div>
  );
}
