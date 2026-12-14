"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";

import { POSTER_FOCUS_CLASS, useOutsidePlayer } from "@/components/playback/playback-turn-provider";
import { PosterArt } from "@/components/playback/poster-art";
import { VideoModal } from "@/components/video-modal";
import { stopOnFold } from "@/lib/stop-on-fold";
import { cn } from "@/lib/utils";
import { isYouTubePlaceholder } from "@/lib/youtube-thumbnail";

// Shared "facade": render the thumbnail + play button first and only mount the
// player after the user clicks (keeps pages fast, no 3rd-party player scripts
// until intent).
//
// Two play modes:
//  - in-place (default): the youtube-nocookie iframe replaces the thumbnail in
//    the same slot. Used by the fight pages and by /en-vivo's face-off and
//    weigh-in. Outside the turn manager, except for /en-vivo's «▶ Shorts»
//    monitor: it stops this player, and this ▶ closes it (useOutsidePlayer).
//  - lightbox: clicking opens a large centered <VideoModal> overlay; the
//    thumbnail stays in place. Used by /videos, /tendencias and the home's
//    «Noticias y vídeos». The modal's player is in the turn manager.
//
// Two looks:
//  - default (t1/careo-marco, 3-dic): the frame of the live player and UFC TV
//    (h-7, the owner's option 2): square corners, no border, the video's real
//    thumbnail darkened with the label and the SQUARE white ▶ over it
//    (playback/poster-art.tsx, the same component), and the caller puts the
//    broadcast band under it (playback/broadcast-band.tsx). It replaced the
//    old rounded box with the round red ▶ that the face-off, the weigh-in,
//    the press conference and a fight's video still had.
//  - monitor: the small players of /tendencias (below).

// The ▶'s accessible name (WCAG 2.5.3 «Label in Name», Codex's review after
// the 3-dic deploy): it STARTS with the words painted on it (the default
// look's label, the monitor's «Ver») and then says which video. It used to be
// «Reproducir: <title>», a word the poster never shows. A title that already
// starts with the label («Rueda de prensa · UFC 333») is not repeated; a
// whole word only («Ver» is not the start of «Verónica»).
export function facadePlayName(visible: string, title: string): string {
  const head = title.slice(0, visible.length).toLocaleLowerCase("es");
  const next = title.charAt(visible.length);
  return head === visible.toLocaleLowerCase("es") && !/[\p{L}\p{N}]/u.test(next)
    ? title
    : `${visible}: ${title}`;
}

export function YouTubeFacade({
  videoId,
  title,
  thumbnail,
  fallbackThumbnail,
  sizes = "(max-width:768px) 100vw, 768px",
  priority = false,
  lightbox = false,
  look = "default",
  label = "Ver vídeo",
}: {
  videoId: string;
  title: string;
  thumbnail: string;
  // Painted instead of `thumbnail` when that one fails or loads as YouTube's
  // grey 120×90 placeholder (a size the video does not have).
  fallbackThumbnail?: string;
  sizes?: string;
  priority?: boolean;
  lightbox?: boolean;
  // "monitor" (s22, /tendencias, final/tendencias.html): no rounded frame, the
  // thumbnail toned down and the «▶ Ver» corner tab as the play mark (h-10,
  // 2-dic: it was an octagon), for the SMALL players. Styled by the page (.vm
  // in tendencias.css); the behaviour (lightbox, focus) is the same.
  look?: "default" | "monitor";
  // The default look's poster label («Careo oficial»…), under the ▶.
  label?: string;
}) {
  const [playing, setPlaying] = useState(false);
  // The thumbnail that failed, so a new one (another video) starts over.
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const src =
    fallbackThumbnail && failedThumbnail === thumbnail ? fallbackThumbnail : thumbnail;
  const switchToFallback = () => {
    if (fallbackThumbnail && failedThumbnail !== thumbnail) setFailedThumbnail(thumbnail);
  };
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Lightbox: the focus goes back to this ▶ when the modal closes. After the
  // modal has unmounted, not in its onClose: while it is open the rest of the
  // page is `inert` (video-modal.tsx), and an inert button refuses the focus.
  const returnFocus = useRef(false);

  // In-place mode: move focus to the iframe so keyboard / screen-reader users
  // don't lose context when the trigger button unmounts.
  useEffect(() => {
    if (playing && !lightbox) {
      iframeRef.current?.focus();
    }
  }, [playing, lightbox]);

  // In-place mode inside a <details> (the weigh-in on /en-vivo, folded from the
  // fight on): a closed <details> only hides the iframe, which kept SOUNDING.
  // Folding it takes the player back to the poster (Codex, 3-dic).
  useEffect(() => {
    if (!playing || lightbox) return;
    return stopOnFold(iframeRef.current, () => setPlaying(false));
  }, [playing, lightbox]);

  // The default look's thumbnail is a plain <img> (PosterArt) server-rendered:
  // an error or YouTube's grey placeholder that arrived BEFORE hydration
  // fired no React handler, so look at it once mounted.
  useEffect(() => {
    if (look !== "default" || !fallbackThumbnail) return;
    const img = buttonRef.current?.querySelector<HTMLImageElement>("img[data-poster-thumb]");
    if (img?.complete && (img.naturalWidth === 0 || isYouTubePlaceholder(img.naturalWidth))) {
      setFailedThumbnail(thumbnail);
    }
  }, [look, fallbackThumbnail, thumbnail]);

  const stop = useCallback(() => setPlaying(false), []);
  const closeShortsMonitor = useOutsidePlayer(playing && !lightbox, stop);

  useEffect(() => {
    if (!playing && returnFocus.current) {
      returnFocus.current = false;
      buttonRef.current?.focus();
    }
  }, [playing]);

  if (playing && !lightbox) {
    return (
      <iframe
        ref={iframeRef}
        src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
        title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        className="block aspect-video w-full bg-black"
      />
    );
  }

  const monitor = look === "monitor";
  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => {
          setPlaying(true);
          if (!lightbox) closeShortsMonitor();
        }}
        aria-label={facadePlayName(monitor ? "Ver" : label, title)}
        // The tests' handle (the e2e used to find the ▶ by «Reproducir: …»).
        data-facade-play=""
        // Lightbox: the focus ring is drawn by an ::after ON TOP of the
        // thumbnail. On the home and on /tendencias the button is as wide as its
        // card, whose overflow-hidden cut the global outline (2 px outside) down
        // to a line; an outline pulled inside is painted UNDER the positioned
        // next/image fill, so it did not show at all (18-oct QA, 0 px changed).
        // Default look: PosterArt's layers sit at -z-10 inside this isolated
        // box, so the inset outline of the live poster (POSTER_FOCUS_CLASS)
        // paints over them.
        className={cn(
          monitor
            ? "vm group"
            : cn(
                "group relative isolate flex aspect-video w-full flex-col items-center justify-center gap-3 overflow-hidden bg-brand-ink text-brand-ink-foreground",
                POSTER_FOCUS_CLASS,
              ),
          monitor &&
            lightbox &&
            "focus-visible:outline-none after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-ring",
        )}
      >
        {monitor ? (
          <>
            <Image
              src={src}
              alt=""
              fill
              sizes={sizes}
              preload={priority || undefined}
              // next/image re-sets the src after hydration when onError is given,
              // so an error that happened before React attached it is not lost.
              onError={fallbackThumbnail ? switchToFallback : undefined}
              onLoad={
                fallbackThumbnail
                  ? (event) => {
                      if (isYouTubePlaceholder(event.currentTarget.naturalWidth)) switchToFallback();
                    }
                  : undefined
              }
              className="vm__img"
            />
            <span className="vm__shade" aria-hidden="true" />
            {/* h-10 (the owner, 2-dic, option 3 «Pestaña en la esquina»): no
                octagon. A white tab in the bottom-left corner, «▶ Ver», with
                the plates' diagonal cut; the centre of the picture stays free.
                Decorative: the button's name is its aria-label. */}
            <span className="vm__play" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
              <span>Ver</span>
            </span>
          </>
        ) : (
          <PosterArt
            videoId={videoId}
            src={src}
            label={label}
            hint="Toca para ver"
            size="sm"
            onThumbError={fallbackThumbnail ? switchToFallback : undefined}
            onThumbLoad={
              fallbackThumbnail
                ? (width) => {
                    if (isYouTubePlaceholder(width)) switchToFallback();
                  }
                : undefined
            }
          />
        )}
      </button>
      {playing && lightbox && (
        <VideoModal
          videoId={videoId}
          title={title}
          onClose={() => {
            returnFocus.current = true;
            setPlaying(false);
          }}
        />
      )}
    </>
  );
}
