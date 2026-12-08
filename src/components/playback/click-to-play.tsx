"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

import {
  POSTER_FOCUS_CLASS,
  TurnSlot,
  usePlaybackTurn,
} from "@/components/playback/playback-turn-provider";
import { PosterArt, type PosterArtTone } from "@/components/playback/poster-art";
import { PosterLink, useKeyboardStartFocus } from "@/components/playback/poster-link";
import { clipEmbedUrl, clipWatchUrl } from "@/lib/playback-turn";
import { cn } from "@/lib/utils";

// A click-to-play YouTube player INSIDE the turn manager: our own poster, and
// nothing from Google but the video's thumbnail (i.ytimg.com, the owner, 2-dic)
// until the visitor taps it. Then the player mounts here, as the visitor's, and the
// turn manager takes away whatever else was playing: one player at a time.
//
// The pieces are the turn's own (the hero short is the same idea): TurnSlot
// renders the poster or the iframe, PosterLink is a real link to YouTube that
// becomes a ▶ button once React runs, useKeyboardStartFocus sends the focus
// into the player after Enter or Space.
//
// Used by the Hall of Fame's fight wing and by the videos modal
// (video-modal.tsx: the home's «Noticias y vídeos», /videos, /tendencias),
// which mounts it with `startOnMount`: the tap that opened the modal is the
// start, and the poster only stays if the turn manager refused it. Then it is
// a plain link to the video on YouTube, announced as one (playsHere false): a
// tap on it can only open YouTube. Also the event page's «Vídeos de la velada»
// (evento/event-videos.tsx, [d-6]: the face-off, press conference and weigh-in,
// with its own `poster`, sddefault with hqdefault as the fallback).
//
// 🪤 Two traps, both measured:
//   · A useTurnBlocker around it refuses every start, the visitor's too
//     ("blocked", turn-controller.ts userStart), and the ▶ would do nothing.
//     A modal that must block (VideoModal) passes its blocker's name as
//     `ownBlocker`: a player that puts up its own blocker sits above the
//     page, and no blocker refuses its start (the open menu neither).
//   · The box needs min-h-[202px]: inside a 360 px phone's modal 16:9 alone
//     gives ~157 px, under the 200x200 minimum, and the turn manager answers
//     "too-small" (the link then opens YouTube instead of playing here).

export type ClickToPlayTone = PosterArtTone;

export function ClickToPlay({
  videoId,
  start,
  end,
  title,
  label,
  hint = "Toca para ver",
  linkLabel,
  note,
  poster,
  tone = "brand",
  startOnMount = false,
  ownBlocker,
  className,
}: {
  // An 11-character YouTube id (check it with isYouTubeVideoId first).
  videoId: string;
  // Whole seconds; the clip of a marathon upload.
  start?: number | null;
  end?: number | null;
  // The iframe's accessible name.
  title: string;
  // What the poster says it plays («Ver combate · UFC 52»).
  label: string;
  hint?: string;
  // The poster's accessible name. Defaults to «hint. label».
  linkLabel?: string;
  // A small line under the hint (the channel, «Pelea completa»…).
  note?: string;
  // Replaces the drawn poster's inside (a thumbnail). It goes INSIDE the link:
  // no links of its own.
  poster?: ReactNode;
  tone?: ClickToPlayTone;
  // Start as the visitor's as soon as it mounts: for a player mounted BY a
  // tap (the videos modal), never for one that is just on the page.
  startOnMount?: boolean;
  // The blocker the surrounding modal puts up, which must not stop this one.
  ownBlocker?: string;
  className?: string;
}) {
  // Unique per mount: two of these on a page are two players for the turn.
  const id = `clip-${useId()}`;
  const { view, userStart } = usePlaybackTurn(id);
  const focusPlayer = useKeyboardStartFocus(view);
  const range = { start, end };

  // A start on mount the turn manager refused ("too-small"): the poster is
  // then only a link to YouTube.
  const [refused, setRefused] = useState(false);

  // After TurnSlot's own effect (a child's effects run first): it is
  // registered by now. A refused start leaves the poster, a link to YouTube.
  useEffect(() => {
    if (!startOnMount) return;
    const result = userStart();
    // The turn manager's answer to a start made once, when it mounts: there is
    // nothing to render it from before the effect (as in use-live-now.ts).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (result !== "started") setRefused(true);
  }, [startOnMount, userStart]);

  // The video's thumbnail with the label over it (poster-art.tsx). A
  // `poster` of its own (the Shorts' monitor) replaces it.
  const drawn = <PosterArt videoId={videoId} label={label} hint={note ? `${hint} · ${note}` : hint} tone={tone} />;

  const posterLink = (
    <PosterLink
      href={clipWatchUrl(videoId, range)}
      label={linkLabel ?? `${hint}. ${label}`}
      playsHere={!refused}
      onStart={userStart}
      onKeyboardStart={focusPlayer}
      className={cn(
        "group absolute inset-0 isolate flex flex-col items-center justify-center gap-3 overflow-hidden bg-brand-ink text-brand-ink-foreground",
        POSTER_FOCUS_CLASS,
      )}
    >
      {poster ?? drawn}
    </PosterLink>
  );

  return (
    <TurnSlot
      id={id}
      src={clipEmbedUrl(videoId, range)}
      title={title}
      poster={posterLink}
      ownBlocker={ownBlocker}
      className={cn("aspect-video min-h-[202px] w-full overflow-hidden bg-black", className)}
    />
  );
}
