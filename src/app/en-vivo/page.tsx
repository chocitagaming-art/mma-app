import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Scale, Swords } from "lucide-react";

import { Rotulo } from "@/components/broadcast/rotulo";
import { EventLiveEmbed } from "@/components/event-live-embed";
import { EventWeighInsSection } from "@/components/event-weigh-ins";
import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import { LiveBoutRow } from "@/components/live/live-bout-row";
import { LiveDuel, LivePrediction, openerNoOddsNote } from "@/components/live/live-duel";
import { LiveFilm } from "@/components/live/live-film";
import { LiveHead, LiveTicker, type LiveHeadEvent } from "@/components/live/live-head";
import { LiveIdle } from "@/components/live/live-idle";
import { LiveNight } from "@/components/live/live-night";
import { LiveStatsBand, type SlotTimes } from "@/components/live/live-stats-band";
import { ResultDrop } from "@/components/live/result-drop";
import { mainBoutOf } from "@/lib/event-card";
import { parseEventTimestamp } from "@/lib/event-time";
import { displayLastName } from "@/lib/fight-headline";
import type { LiveFightStats } from "@/lib/live-stats";
import { loadLiveExtras } from "@/lib/live-extras";
import { LIVE_PLAYER_COLUMN } from "@/lib/live-player-column";
import { loadLiveSnapshot } from "@/lib/live-snapshot";
import { buildLiveView, liveSegmentAt, screenOff, type ScreenOffReason } from "@/lib/live-view";
import type { LiveRow, LiveView } from "@/lib/live-view-types";
import { getLivePick, needsLiveDetection, resolveEventVideo } from "@/lib/ufc-tv";
import { diasHastaLaVelada } from "@/lib/ufc-today";

// Route CSS of /en-vivo, all under .dir (amendment 3 of plan-t6b; guarded by
// src/lib/directo-css.test.ts). The same list in loading.tsx and error.tsx.
// Plus the home's portada-resultados.css (h-13), only here: «Así acabó la
// última» is a .hres section and takes its winner figure (.rh__win) from it.
// All of it hangs from .hres (portada-resultados-css.test), which no other
// route draws, so loading it here leaks nothing to /eventos/[id].
import "../portada-resultados.css";
import "./directo-cabecera.css";
import "./directo-duelo.css";
import "./directo-pelicula.css";
import "./directo-fila.css";
import "./directo-bandas.css";
import "./directo-sin.css";
import "./directo-cae.css";
import "./directo-pagina.css";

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
//   postponed, d-6), and the .more anchors scroll to them.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "En directo",
  description:
    "Sigue la velada de UFC en directo: el combate en curso, sus estadísticas y los resultados provisionales al momento.",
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

const last = (name: string) => displayLastName(name) || name;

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
        text: "La UFC solo da en abierto las preliminares en su canal de YouTube.",
      };
    case "previa": {
      const at = opensAt ? HOUR.format(opensAt) : null;
      const day = days === 0 ? "hoy" : days === 1 ? "mañana" : null;
      return {
        plate: at ? (day ? `${day === "hoy" ? "Hoy" : "Mañana"} a las ${at}` : `Empieza a las ${at}`) : "Por empezar",
        title: at ? `La señal se abre${day ? ` ${day}` : ""} a las ${at}` : "La señal aún no se ha abierto",
        text: "La UFC emite gratis las preliminares en su canal de YouTube.",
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
  early_prelims: "Preliminares tempranas",
};

type CardGroup = { key: string; name: string; at: Date | null; rows: LiveRow[] };

/** The view's rows (already in the page's order) cut into runs of the same slot. */
function cardGroups(rows: LiveRow[], slots: SlotTimes): CardGroup[] {
  const groups: CardGroup[] = [];
  for (const row of rows) {
    const segment = row.bout.cardSegment ?? "";
    const key = segment in GROUP_NAME ? segment : "main";
    const tail = groups[groups.length - 1];
    if (tail && tail.key === key) {
      tail.rows.push(row);
    } else {
      groups.push({
        key,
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

export default async function LivePage() {
  // With EN_VIVO_FIXTURE=1 and its cookie (never in production) the data are
  // canned; `fixture` says which state, and is marked on the page's root so an
  // e2e can FAIL (not skip) against a real server.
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
        <LiveIdle hero={extras.nextHero} last={extras.lastEvent} lastWinnerBody={extras.lastWinnerBody} />
        {message}
      </div>
    );
  }

  // The main event fell (by result or by ESPN, past the sealing cap): the
  // page is «terminado». A main event still SEALING keeps it live.
  const over = view.state === "terminado";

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
  const eventVideo = resolveEventVideo(event.liveVideoId, event.liveVideoTitle, detectedLive, [
    event.faceoffVideoId,
    event.weighinVideoId,
  ]);
  const off = screenOff(eventVideo, over, liveSegmentAt(candidate, now));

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
          samples: sampleSeries.get(focus.bout.fightId) ?? [],
          red: focus.bout.red,
          blue: focus.bout.blue,
          scheduledRounds: focus.bout.scheduledRounds,
          live: view.state === "combate",
          weightClass: focus.bout.weightClass,
        }
      : null;
  const film = filmProps ? <LiveFilm {...filmProps} /> : null;

  const groups = cardGroups(view.rows, slots);
  const prelimsFirst = groups.length > 1 && groups[0].key !== "main";
  const hasWeighIns = weighIns.length > 0 || Boolean(event.weighinVideoId);
  const mainVs = mainBout ? `${last(mainBout.red.name)} vs. ${last(mainBout.blue.name)}` : event.name;
  // The anchors promise only what is below: on a Friday the weigh-in rows are
  // in and its video (written by hand, migration 029) usually is not.
  const weighInWhat =
    event.weighinVideoId && weighIns.length > 0 ? "el vídeo y los pesos" : event.weighinVideoId ? "el vídeo" : "los pesos";

  return (
    <div className="dir" {...fixtureMark}>
      <LiveTicker view={view} event={headEvent} now={now} />

      {/* AHORA: the event, the state line, the duel, the player and the odds. */}
      <section className="ahora air" aria-labelledby="ev-h">
        <div className="wrap ahora__g">
          <LiveHead view={view} event={headEvent} now={now} period={period} />
          {focus ? (
            <LiveDuel
              fase={view.state}
              row={focus}
              bodies={extras.bodies}
              sig={sigOf(focus, focusStats)}
              startsAt={firstSlot}
              now={now}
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
          {filmProps ? <LiveFilm {...filmProps} part="strip" /> : null}
          {prediction ? (
            <LivePrediction fase={view.state} row={prediction.row} aside={prediction.aside} note={prediction.note} />
          ) : null}
        </div>
      </section>

      <LiveStatsBand view={view} film={film} stats={focusStats ?? null} slots={slots} now={now} />
      <LiveNight view={view} slots={slots} />

      {/* The card: LiveBoutRow, one link per fight to its page. No fold (D3). */}
      <section className="band band--2" aria-labelledby="card-t">
        <div className="wrap">
          <Rotulo
            major
            title="Resultados"
            id="card-t"
            meta={
              <>
                <b>
                  {view.resolved} de {view.total}
                </b>{" "}
                ·{" "}
                {prelimsFirst
                  ? "las preliminares van primero mientras están en el aire"
                  : "en el orden del cartel oficial"}
              </>
            }
          />
          {groups.length > 0 ? (
            groups.map((group) => (
              <div key={`${group.key}-${group.rows[0].bout.fightId}`} className="cl">
                <p className="cl__g lbl">
                  <b>{group.name}</b>
                  {group.at ? ` · ${HOUR_ZONE.format(group.at)}` : null}
                </p>
                <ol className="board board--dir">
                  {group.rows.map((row) => (
                    <LiveBoutRow
                      key={row.bout.fightId}
                      row={row}
                      round={row.confirmed ? (liveStats.get(row.bout.fightId)?.period ?? null) : null}
                    />
                  ))}
                </ol>
              </div>
            ))
          ) : (
            <p className="card__none">Cartelera por confirmar.</p>
          )}
          <div className="card__foot">
            <p>
              Los resultados de esta noche son <b>provisionales</b>: llegan de ESPN. Si la decisión fue unánime o
              dividida, y las tarjetas de los jueces, se confirman mañana con UFCStats.
            </p>
            <Link className="btn btn--line" href={`/eventos/${event.id}`}>
              Ficha del evento
              <ArrowRight className="ico" aria-hidden="true" />
            </Link>
          </div>
          {hasWeighIns || event.faceoffVideoId ? (
            <nav className="more" aria-label="Más vídeos de la velada">
              {hasWeighIns ? (
                <a className="more__a" href="#pesaje">
                  <Scale className="ico" aria-hidden="true" />
                  <span>
                    <b>Pesaje oficial</b>
                    <span>{`${mainVs} · ${weighInWhat}, más abajo`}</span>
                  </span>
                  <ArrowRight className="ico go" aria-hidden="true" />
                </a>
              ) : null}
              {event.faceoffVideoId ? (
                <a className="more__a" href="#careo">
                  <Swords className="ico" aria-hidden="true" />
                  <span>
                    <b>Careo oficial</b>
                    {/* The event, as the mock-up («Careos · UFC Doha»): the
                        face-off video may not be the main event's. */}
                    <span>{`${event.name} · el vídeo, más abajo`}</span>
                  </span>
                  <ArrowRight className="ico go" aria-hidden="true" />
                </a>
              ) : null}
            </nav>
          ) : null}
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
          are on the night). It hides itself with no rows and no video. */}
      {hasWeighIns ? (
        <div className="band dir-wi" id="pesaje">
          <div className="wrap">
            <EventWeighInsSection
              weighIns={weighIns}
              bouts={event.bouts}
              videoId={event.weighinVideoId}
              videoTitle={event.weighinVideoTitle}
              eventName={event.name}
            />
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
