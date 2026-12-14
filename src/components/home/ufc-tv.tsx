import { BroadcastBand } from "@/components/playback/broadcast-band";
import { LiveEmbedPlayer } from "@/components/playback/live-embed-player";
import { candidateBroadcastState, type BroadcastState } from "@/lib/broadcast-state";
import {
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
// .tv.tv--live, always dark (.air) over the cage photo. Since h-7 (2-dic) the
// player is on top and the broadcast band UNDER it (broadcast-band.tsx), never
// laid over it (YouTube's rules): the tag says «En directo», «Estreno» or
// «Vídeo», as the poster's label does («UFC TV · En directo»…; the mock-up's
// «En emisión / Fuera de emisión» would invent a state), and the h3 of the
// block is the band's title. The TV takes its cell's width in the «Vídeos» grid (1.6fr next to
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
  // The band's tag (lib/broadcast-state.ts): the loop is recorded fights.
  const state: BroadcastState = props.mode === "live" ? candidateBroadcastState(props.video) : "video";
  // The poster names the block, never the fight (in the loop only the player
  // knows which one is on), and «En directo» only when the tag says it too.
  const label = !live ? "UFC TV · Peleas completas" : state === "live" ? "UFC TV · En directo" : "UFC TV · Estreno";

  return (
    <section
      className={props.className ? `tv tv--live air ${props.className}` : "tv tv--live air"}
      data-ufc-tv={props.mode}
    >
      {/* h-7 (the owner, 2-dic, «Rótulo de retransmisión»): no strip above
          the player any more. Its plate, title and source are the band UNDER
          it (playback/broadcast-band.tsx), with the state on a tag: «En
          directo» in red only for a real live (P0D); a premiere is «Estreno»
          and the loop «Vídeo», both grey. The heading is the band's title,
          «UFC TV: …» for a screen reader. The player fills the TV's width. */}
      <div className="tv__screen">
        <BroadcastBand
          state={state}
          title={props.mode === "live" ? props.video.title : "Peleas completas en bucle"}
          brand="UFC TV"
          source={props.mode === "live" ? CHANNEL_SOURCE[props.video.channel] : loopSource(props.channels)}
          heading="h3"
        >
          <LiveEmbedPlayer
            id={live ? "tv-directo" : "tv-bucle"}
            src={src}
            watchUrl={watchUrl}
            title={
              props.mode === "live" ? `${props.video.title} · UFC TV` : "UFC TV · Peleas completas en bucle"
            }
            label={label}
            plate
          />
        </BroadcastBand>
      </div>
    </section>
  );
}
