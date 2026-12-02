import { cache, type ReactNode } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { EventLiveEmbed } from "@/components/event-live-embed";
import { slotPlacement, type SlotPlacement } from "@/components/home/home-live-placement";
import { UfcTv } from "@/components/home/ufc-tv";
import type { NextEventHero } from "@/lib/types";
import {
  buildLoopIds,
  getFullFightPool,
  getLivePick,
  needsLiveDetection,
  planHomeSlot,
  utcDaySeed,
  type LivePick,
  type UfcChannel,
  UFC_YOUTUBE_CHANNEL_URL,
} from "@/lib/ufc-tv";

// El hueco de directos de la portada, al final de «Noticias y vídeos» (v2 §6,
// «Vídeos»; hasta el 1-dic iba justo debajo del hero). Pinta COMO
// MUCHO UN reproductor, y lo elige planHomeSlot (lib/ufc-tv.ts, con sus tests):
//
//   1. events.live_video_id = 'off'  → NADA. Es el interruptor del dueño para
//      apagar lo automático sin desplegar; apaga también UFC TV. (Sin desplegar
//      no es al instante: la columna llega aquí por getNextEventHero, cacheada
//      30 min, salvo que quien la escribe llame a /api/revalidate.)
//   2. live_video_id escrito a mano  → el directo de la velada, ese (la
//      columna manda, migración 027). Sin título, nada.
//   3. el directo de la velada DETECTADO para el próximo evento (previa,
//      pre-show, preliminares en su ventana) → el mismo bloque, con el id, el
//      título y el canal reales de YouTube.
//   4. un directo de PELEAS de los canales de la UFC → UFC TV en directo.
//   5. si no, el bucle de peleas completas del día → UFC TV en bucle.
//   6. y si YouTube falla del todo → nada: ni hueco.
//
// Es async y la portada lo mete en un <Suspense fallback={null}>: si YouTube va
// lento, el resto de la portada no le espera. Por eso tampoco va en el
// Promise.all de la página.
//
// 🪤 EL EVENTO ES EL DE getNextEventHero Y NINGÚN OTRO. Es lo que permite pintar
// el bloque del evento sin `eventOver`: esa consulta ya saca el evento con el
// estelar caído (ver live-embed-callsites.test.ts, que vigila que este fichero
// no consulte la base por su cuenta).

// «Vídeos» (final/v2/portada.html §6): the slot closes the news section, after
// the news, under its own rótulo. The rótulo goes HERE and not in the section so
// that, with nothing to paint, no orphan «Vídeos» is left. An h2, like
// «Noticias» before it (portada-news: the section's h2 is «Noticias», no longer
// «Noticias y vídeos»); UFC TV's plate is the h3 under it.
//
// portada-vids (1-dic-2026): a grid of two TVs (.vids__grid, 1.6fr / 1fr; one
// column on a phone): the player that HomeLiveSlot hands over (UFC TV, in its
// .tv--live frame) and the card of the UFC's official channel (.tv--canal, a
// link to YouTube over the arena photo). The card goes with the player, never
// alone: no player, no «Vídeos». The section sets the lane (.wrap); the CSS is
// app/portada-feed.css, under .hvids.
export function Videos({ children }: { children: ReactNode }) {
  return (
    <div data-home-videos="" className="vids hvids">
      <Rotulo
        title="Vídeos"
        meta={
          <>
            UFC TV y canales oficiales de la UFC ·{" "}
            <Link href="/tendencias?tipo=videos" className="underline underline-offset-4">
              todos en Tendencias
            </Link>
          </>
        }
      />
      <div className="vids__grid">
        {children}
        <a className="tv tv--canal air" href={UFC_YOUTUBE_CHANNEL_URL} target="_blank" rel="noopener noreferrer">
          <span className="plate plate--dim tv__bug">YouTube</span>
          <span className="tv__txt">
            <b>Canal oficial de la UFC</b>
            <span>Careos, pesajes y resúmenes de cada velada.</span>
            <span className="tv__go">
              Ver el canal
              <ArrowIcon />
            </span>
          </span>
        </a>
      </div>
    </div>
  );
}

// One plan per request: the page renders the slot twice (placement "top" and
// "videos", d-1) and only one of them paints. cache() makes both share the
// same YouTube answer instead of asking twice.
const homeSlotPlan = cache(async (nextEvent: NextEventHero | null) => {
  const manualId = nextEvent?.liveVideoId ?? null;
  // Con algo escrito a mano no hace falta preguntar a YouTube: gana siempre.
  const pick: LivePick = needsLiveDetection(manualId) ? await getLivePick(nextEvent, new Date()) : {};
  return planHomeSlot(manualId, nextEvent?.liveVideoTitle, pick);
});

export async function HomeLiveSlot({
  nextEvent,
  placement,
}: {
  nextEvent: NextEventHero | null;
  placement: SlotPlacement;
}) {
  const now = new Date();
  const plan = await homeSlotPlan(nextEvent);
  // d-1: the card's live broadcast paints at the top, under the hero; UFC TV
  // and the hidden trace, in «Vídeos». The other placement paints nothing.
  if (slotPlacement(plan.kind) !== placement) {
    return null;
  }

  if (plan.kind === "nada") {
    // 🪤 CALLARSE A PROPÓSITO DEJA RASTRO. Una marca invisible (`hidden`: ni
    // ocupa sitio ni la lee un lector de pantalla) con el motivo, para que el
    // e2e de la portada distinga «el dueño lo ha apagado» de «UFC TV se ha
    // roto» y se salte en vez de ponerse rojo por el estado de la base.
    return <div hidden data-live-slot={plan.reason} />;
  }

  if (plan.kind === "evento" && nextEvent) {
    // At the top, under the hero (no «Vídeos» rótulo: it is the night's
    // broadcast, with its own heading). Same lane as the news section.
    return (
      <div data-home-live-top="" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <EventLiveEmbed
          videoId={plan.video.videoId}
          videoTitle={plan.video.title}
          channel={plan.video.channel}
          state={plan.video.state}
          eventName={nextEvent.name}
          // La columna de la portada, la misma de UFC TV: el hueco no cambia
          // de tamaño al pasar del bucle de peleas al directo de la velada.
          column="home"
        />
      </div>
    );
  }

  if (plan.kind === "peleas") {
    return (
      <Videos>
        <UfcTv mode="live" video={plan.video} />
      </Videos>
    );
  }

  // El bucle puede LANZAR a propósito (getFullFightPool: no guarda un bucle
  // vacío 6 h). Aquí se captura: sin bucle, la portada sigue sin el hueco.
  const pool = await getFullFightPool().catch(() => null);
  if (!pool) {
    return null;
  }
  const ids = buildLoopIds(pool.videos, utcDaySeed(now));
  if (ids.length === 0) {
    return null;
  }
  const inLoop = new Set(ids);
  // Qué canales suenan DE VERDAD en el bucle de hoy (tras el tope de 50), para
  // que el texto no nombre un canal que no está.
  const channels: UfcChannel[] = [
    ...new Set(pool.videos.filter((v) => inLoop.has(v.videoId)).map((v) => v.channel)),
  ];

  return (
    <Videos>
      <UfcTv mode="loop" ids={ids} channels={channels} />
    </Videos>
  );
}
