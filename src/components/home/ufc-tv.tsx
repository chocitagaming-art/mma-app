import { LiveEmbedPlayer } from "@/components/playback/live-embed-player";
import {
  isRealLive,
  isYouTubeVideoId,
  liveEmbedUrl,
  loopEmbedUrl,
  youtubeWatchUrl,
  type LiveCandidate,
  type UfcChannel,
} from "@/lib/ufc-tv";

// UFC TV: el reproductor siempre encendido de la portada, en «Vídeos», después
// de las noticias. Qué pintar lo decide HomeLiveSlot; esto solo lo enmarca.
//
// ⚠️ ESTA WEB NO RETRANSMITE NADA, igual que en event-live-embed.tsx: es el
// reproductor de los canales oficiales de la UFC en YouTube, servido por
// YouTube. Si un vídeo cae, se ve el aviso del propio YouTube dentro del marco.
//
// 🪤 LOS RÓTULOS NO SE INVENTAN (misma filosofía que el bloque del evento):
//   · En directo se pinta el TÍTULO REAL del vídeo y de qué canal es. «EN
//     DIRECTO» solo si de verdad lo es (duración P0D); un estreno de YouTube se
//     rotula «Estreno», que es lo que es: un vídeo grabado emitiéndose a una hora.
//   · En bucle NO se dice qué combate suena: el servidor solo sabe la lista y el
//     orden, y el que está en pantalla en este segundo lo sabe el reproductor.
//     Por eso el texto describe el bucle, no el vídeo.
//
// The frame (portada-vids, 1-dic-2026, final/v2/portada.html §6): a TV,
// .tv.tv--live, always dark (.air) over the cage photo. Its plate (.tv__bug,
// the h3 of the block) says the same as the poster: «UFC TV · Peleas
// completas», «UFC TV · En directo» or «UFC TV · Estreno» (the mock-up's «En
// emisión / Fuera de emisión» would invent a state). It goes in a strip ABOVE
// the player, never laid over it: YouTube's rules, nothing in front of the
// player. The TV takes its cell's width in the «Vídeos» grid (1.6fr next to
// the channel's card, ~740 px at 1280): no LIVE_PLAYER_COLUMN any more (the
// card's live broadcast, EventLiveEmbed, still uses the home column). CSS in
// app/portada-feed.css, under .hvids.
//
// Componente de SERVIDOR, sin estado. The player (poster or iframe) is the
// client LiveEmbedPlayer (components/playback/live-embed-player.tsx), the SAME
// component EventLiveEmbed uses. It mounts the iframe only when the turn
// manager gives it the turn (in view, one player at a time).

type UfcTvProps =
  | { mode: "live"; video: LiveCandidate; className?: string }
  | { mode: "loop"; ids: string[]; channels: UfcChannel[]; className?: string };

const CHANNEL_SOURCE: Record<UfcChannel, string> = {
  ufc: "Canal oficial de la UFC (fuente YouTube)",
  "ufc-es": "Canal oficial de UFC Español (fuente YouTube)",
};

function loopSource(channels: UfcChannel[]): string {
  const en = channels.includes("ufc");
  const es = channels.includes("ufc-es");
  if (en && es) {
    return "Peleas completas de los canales oficiales de la UFC y de UFC Español, en bucle (fuente YouTube)";
  }
  return es
    ? "Peleas completas del canal oficial de UFC Español, en bucle (fuente YouTube)"
    : "Peleas completas del canal oficial de la UFC, en bucle (fuente YouTube)";
}

function TvIcon() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="1" />
      <path d="m9 3 3 3 3-3" />
    </svg>
  );
}

export function UfcTv(props: UfcTvProps) {
  // Las URLs salen SIEMPRE de los dos constructores de lib/ufc-tv.ts, que
  // llevan el acuerdo «arranca solo y mudo» y devuelven null para cualquier id
  // que no sea de YouTube ('off' incluido). Sin URL no hay bloque.
  const src = props.mode === "live" ? liveEmbedUrl(props.video.videoId) : loopEmbedUrl(props.ids);
  // For a tap under 200x200: the video on youtube.com. The loop's is the one
  // it starts with, the first valid id (the one loopEmbedUrl puts in the path).
  const watchUrl = youtubeWatchUrl(
    props.mode === "live" ? props.video.videoId : (props.ids.find(isYouTubeVideoId) ?? ""),
  );
  if (!src || !watchUrl) {
    return null;
  }

  const live = props.mode === "live";
  const premiere = live && !isRealLive(props.video);
  // The plate and the poster name the block, never the fight (in the loop
  // only the player knows which one is on), and «En directo» only when it
  // really is.
  const label = !live ? "UFC TV · Peleas completas" : premiere ? "UFC TV · Estreno" : "UFC TV · En directo";

  return (
    <section
      className={props.className ? `tv tv--live air ${props.className}` : "tv tv--live air"}
      data-ufc-tv={props.mode}
    >
      <div className="tv__head">
        <div className="tv__plates">
          <h3 className="plate plate--dim tv__bug">
            <TvIcon />
            {label}
          </h3>
          {/* 🪤 EL DISTINTIVO ES EL CHIP «EN VIVO» DE LA CABECERA, clase por
              clase: texto --primary sobre un 5 % de --primary, sin hover de
              fondo (lib/contrast.test.ts lee este fichero: si alguien sube el
              tinte, cae). On the TV it is the pulsing light only: the plate
              already says «En directo» / «Estreno», so the chip does not say it
              twice (aria-hidden). On this always-dark surface --primary is the
              on-air red (--tally-hot, 6.2:1 on black: app/portada-feed.css). */}
          {live ? (
            <span
              aria-hidden
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-primary/5 px-2.5 py-1 font-display text-xs font-bold uppercase tracking-wide text-primary"
            >
              <span className="live-dot inline-block size-1.5 rounded-full bg-primary shadow-[0_0_8px_1px_var(--primary)]" />
            </span>
          ) : null}
        </div>

        {props.mode === "live" ? (
          <>
            <p className="tv__title">{props.video.title}</p>
            <p className="tv__src">{CHANNEL_SOURCE[props.video.channel]}</p>
          </>
        ) : (
          <p className="tv__src">{loopSource(props.channels)}</p>
        )}
      </div>

      {/* The player is a client component under the turn manager; the frame
          is the one EventLiveEmbed uses. It fills the TV's width. */}
      <div className="tv__screen">
        <LiveEmbedPlayer
          id={live ? "tv-directo" : "tv-bucle"}
          src={src}
          watchUrl={watchUrl}
          title={
            props.mode === "live" ? `${props.video.title} · UFC TV` : "UFC TV · Peleas completas en bucle"
          }
          label={label}
        />
      </div>
    </section>
  );
}
