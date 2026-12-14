"use client";

import { useSyncExternalStore } from "react";

import {
  POSTER_FOCUS_CLASS,
  TurnSlot,
  usePlaybackTurn,
} from "@/components/playback/playback-turn-provider";
import { PosterArt } from "@/components/playback/poster-art";
import { PosterLink, useKeyboardStartFocus } from "@/components/playback/poster-link";
import { cn } from "@/lib/utils";
import { embedVideoId } from "@/lib/youtube-thumbnail";

// The 16:9 player of UFC TV (components/home/ufc-tv.tsx) and of the event's
// live broadcast (components/event-live-embed.tsx: home, /en-vivo and the
// event page). ONE component for both on purpose: the home slot must not
// change size when it goes from UFC TV's loop to the event's broadcast, and
// with a single frame it cannot.
//
// It is only the client half: the server wrappers keep the data, the labels
// and the column, and hand over a finished youtube-nocookie URL built by the
// tested builders of lib/ufc-tv.ts (liveEmbedUrl / loopEmbedUrl). This file
// never writes a YouTube URL of its own.
//
// The <iframe> is TurnSlot's (playback-turn-provider.tsx), so it obeys the
// same turn manager as the hero short (ported from the owner's
// mockup, maqueta-shorts/index.html #tv-media and escena.js). These two are
// the only players that start on their own (autoStart); the hero short only
// plays when the visitor starts it (the owner's decision, 30-sep-2026):
//   · It mounts on its own only when MORE than half of it is visible below
//     the sticky header for 400 ms and nobody else holds the turn; it is
//     removed (back to the poster) when it drops to half or less. Before
//     this, UFC TV played muted 700-850 px below the fold (measured on
//     29-sep-2026), which YouTube's policies forbid.
//   · If the visitor puts a short on, it makes way (one player at a time),
//     and it does not start again while that short is theirs, until the
//     visitor scrolls on from the short down to this one: then the short
//     makes way and this one starts on its own, muted (the owner, 21-oct-
//     2026: «se pare el vídeo de arriba y se ponga el directo sin pulsar»).
//     Not where the visitor tapped the short, nor with it in full screen.
//     The rule and its guards are lib/playback-turn.ts's, not this file's.
//   · prefers-reduced-motion: nothing starts on its own; the poster's ▶ does.
//     (The event's broadcast did not honour it until now.)
//   · A tap on the poster, or inside the automatic player, makes it the
//     visitor's: it stays out of view (PiP), with the tab hidden and with the
//     menu open, until they start another player (DECISIONS.md, 30-sep-2026).
//     The automatic one goes back to its poster in all of those.
//   · The poster is a real link to the video on YouTube (poster-link.tsx):
//     without the page's JavaScript it opens it there; with it, the click is
//     intercepted and the player mounts here. Started with the keyboard, the
//     focus goes into the player (it used to fall on <body>).
//   · The same URL for every mount, automatic or the visitor's: autoplay=1,
//     mute=1 (without it nothing starts on its own, measured), playsinline=1.
//     So a tap on the poster starts it MUTED too (measured on 30-sep-2026 in
//     Chromium and WebKit): the sound is YouTube's speaker, inside.
//
// No postMessage, no iframe_api, no enablejsapi (DECISIONS.md, 29-sep-2026).

export type LiveEmbedId = "evento" | "tv-directo" | "tv-bucle";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function LiveEmbedPlayer({
  id,
  src,
  title,
  label,
  plate = false,
  watchUrl,
}: {
  // The turn manager's id: it also sets the tie-break (PRIORITY in
  // lib/playback-turn.ts). One per page.
  id: LiveEmbedId;
  // youtube-nocookie URL from lib/ufc-tv.ts, with autoplay=1&mute=1&playsinline=1.
  src: string;
  // The iframe's accessible name.
  title: string;
  // What the poster says the player is («UFC TV · Peleas completas»…).
  label: string;
  // UFC TV: that label on a plate in the corner, with no «Toca para ver» under it (poster-art.tsx).
  plate?: boolean;
  // youtube.com (youtubeWatchUrl): the poster's link. It is what a visitor
  // without the page's JavaScript gets, and what a tap opens when the box is
  // under 200x200 (no legal inline player there; with the 202 px minimum
  // height, a screen under ~232 px wide).
  watchUrl: string;
}) {
  const { view, userStart } = usePlaybackTurn(id);
  const focusPlayer = useKeyboardStartFocus(view);
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );

  const hint = reducedMotion ? "Toca para reproducir" : "Toca para ver";

  const poster = (
    <PosterLink
      href={watchUrl}
      label={`${hint}. ${label}`}
      onStart={userStart}
      onKeyboardStart={focusPlayer}
      className={cn(
        "group absolute inset-0 isolate flex flex-col items-center justify-center gap-3 overflow-hidden bg-brand-ink text-brand-ink-foreground",
        POSTER_FOCUS_CLASS,
      )}
    >
      {/* The video's thumbnail (its id is in the embed URL) with the
          label over it: poster-art.tsx, shared with ClickToPlay. */}
      <PosterArt videoId={embedVideoId(src)} label={label} hint={hint} size="sm" plate={plate} />
    </PosterLink>
  );

  // The box is what the turn manager measures, so it carries the final size:
  // the column's width, 16:9, and at least 200 px high (min-h-[202px], as when
  // it had a 1 px border: the off screen and the /en-vivo skeleton reserve the
  // same 202; on a 360 px phone 16:9 alone gave 183). The iframe fills the
  // inside (TurnSlot: absolute inset-0, no border of its own).
  //
  // Square corners and nothing over the player, as in the mockup. No border
  // since h-7 (2-dic): both users frame it with the broadcast band under it
  // (broadcast-band.tsx), «the video clean» of the owner's option 2.
  return (
    <TurnSlot
      id={id}
      autoStart
      src={src}
      title={title}
      poster={poster}
      className="aspect-video min-h-[202px] w-full overflow-hidden bg-muted"
    />
  );
}
