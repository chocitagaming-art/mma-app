"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ClickToPlay } from "@/components/playback/click-to-play";
import { VideoBand } from "@/components/playback/broadcast-band";
import { PosterArt } from "@/components/playback/poster-art";
import { facadePlayName } from "@/components/youtube-facade";
import type { EventVideoKind, EventVideos } from "@/lib/event-videos";
import { isYouTubePlaceholder, youtubeThumbnail } from "@/lib/youtube-thumbnail";

// [d-6] (8-dic-2026) «Vídeos de la velada» (maqueta-d-6, final/v2 §3): ONE
// player and the list of the night's videos beside it; pressing an entry swaps
// the video. The list comes built from lib/event-videos.ts (publication order,
// the last published on first); this only keeps which one is on.
//
// One ClickToPlay, mounted with key = the video id: a swap is a fresh poster
// (the new thumbnail and ▶), never the old iframe playing under a new title.
// The band under it (VideoBand) says what the block is and the video's REAL
// title, so a wrong video gives itself away (the UFC 331 short).
//
// IN the turn manager (Codex's review of d-6, 8-dic): the event's live
// broadcast sits right above this band and starts on its own, and the old
// in-place facade (FightVideoPlayer) left BOTH iframes sounding after a ▶ here.
// ClickToPlay mounts the player as the visitor's and the turn takes away
// whatever else plays (lib/playback-turn.ts: one player at a time). A swap in
// the list unmounts the player (its turn goes with it), and the new video
// waits behind its poster: nothing from YouTube's player loads before a ▶.
//
// The keyboard: the ▶ is BEFORE the list, so after picking a video with the
// keyboard the next Tab left the list for whatever comes after it, and the ▶
// of the video just picked was behind (Codex, 8-dic). A keyboard pick moves the
// focus to that ▶ (its name says which video it is: the pick is announced);
// Enter plays it, Tab goes back into the list. A pointer pick leaves the focus
// where it is. aria-pressed in the list still says which one is on.

// The poster's picture: sddefault, with hqdefault when YouTube has no
// sddefault (the grey 120×90 placeholder or a 404), as the facade does
// (lib/youtube-thumbnail.ts: on 30-oct-2026 hqdefault kept a stale picture for
// hours). Mounted per video (the player's key), so a new video starts over.
function EventVideoPoster({ videoId, label }: { videoId: string; label: string }) {
  const [fallback, setFallback] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  // The <img> is server-rendered: an error or the placeholder that arrived
  // BEFORE hydration fired no React handler, so look at it once mounted.
  useEffect(() => {
    const img = box.current?.querySelector<HTMLImageElement>("img[data-poster-thumb]");
    if (img?.complete && (img.naturalWidth === 0 || isYouTubePlaceholder(img.naturalWidth))) {
      setFallback(true);
    }
  }, []);

  // display: contents — PosterArt's layers stay positioned against the link.
  return (
    <span ref={box} className="contents">
      <PosterArt
        videoId={videoId}
        src={youtubeThumbnail(videoId, fallback ? "hqdefault" : "sddefault")}
        label={label}
        hint="Toca para ver"
        size="sm"
        onThumbError={() => setFallback(true)}
        onThumbLoad={(width) => {
          if (isYouTubePlaceholder(width)) setFallback(true);
        }}
      />
    </span>
  );
}

function Icon({ kind }: { kind: EventVideoKind }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === "countdown" ? (
        // [countdown] a stopwatch: the episode that counts down to the night
        <>
          <circle cx="12" cy="14" r="7" />
          <path d="M12 14V10.5M10 3h4M12 3v4M18.5 7.5l1.5-1.5" />
        </>
      ) : kind === "careo" ? (
        <>
          <circle cx="7" cy="7" r="3" />
          <circle cx="17" cy="7" r="3" />
          <path d="M2 20c0-4 2-7 5-7s4 2 5 4c1-2 2-4 5-4s5 3 5 7" />
        </>
      ) : kind === "prensa" ? (
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" />
        </>
      ) : (
        <>
          <path d="M12 3v18M5 21h14M6 7h12" />
          <path d="m6 7-3 7h6zM18 7l-3 7h6z" />
        </>
      )}
    </svg>
  );
}

export function EventVideosPlayer({ sources, defaultKind }: EventVideos) {
  const [on, setOn] = useState<EventVideoKind | null>(defaultKind);
  const screen = useRef<HTMLDivElement>(null);
  const playable = sources.filter((s) => s.videoId != null);
  const current = playable.find((s) => s.kind === on) ?? playable[0];
  if (!current?.videoId) return null;
  const title = current.title ?? current.fallbackTitle;

  // A click with detail 0 is the keyboard's (Enter or Space on the entry), or
  // an assistive technology's. The swap is committed first (flushSync), so the
  // ▶ focused is the NEW video's; if it is already playing, its iframe.
  const pick = (kind: EventVideoKind, keyboard: boolean) => {
    flushSync(() => setOn(kind));
    if (keyboard) screen.current?.querySelector<HTMLElement>("[data-turn] a, [data-turn] iframe")?.focus();
  };

  return (
    <div className="evv__vw">
      <div className="evv__screen" ref={screen}>
        <VideoBand brand={current.label} title={current.title}>
          <ClickToPlay
            key={current.videoId}
            videoId={current.videoId}
            title={title}
            label={current.label}
            linkLabel={facadePlayName(current.label, title)}
            poster={<EventVideoPoster videoId={current.videoId} label={current.label} />}
          />
        </VideoBand>
      </div>
      <ul className="srcs" aria-label="Qué ver en el reproductor">
        {sources.map((s) => {
          const note = s.soon ?? s.title;
          return (
            <li key={`${s.kind}-${s.videoId ?? "pronto"}`}>
              {s.videoId ? (
                <button
                  type="button"
                  className="src"
                  aria-pressed={s.kind === current.kind}
                  onClick={(event) => pick(s.kind, event.detail === 0)}
                >
                  <Icon kind={s.kind} />
                  <span>
                    <b>{s.label}</b>
                    {note ? <span className="src__s">{note}</span> : null}
                  </span>
                </button>
              ) : (
                <button type="button" className="src" disabled>
                  <Icon kind={s.kind} />
                  <span>
                    <b>{s.label}</b>
                    {note ? <span className="src__s">{note}</span> : null}
                  </span>
                  <span className="plate plate--dim">Pronto</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
