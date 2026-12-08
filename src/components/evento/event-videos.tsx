"use client";

import { useState } from "react";

import { FightVideoPlayer } from "@/components/fight-video-player";
import { VideoBand } from "@/components/playback/broadcast-band";
import type { EventVideoKind, EventVideos } from "@/lib/event-videos";

// [d-6] (8-dic-2026) «Vídeos de la velada» (maqueta-d-6, final/v2 §3): ONE
// player and the list of the night's videos beside it; pressing an entry swaps
// the video. The list comes built from lib/event-videos.ts (publication order,
// the last published on first); this only keeps which one is on.
//
// One FightVideoPlayer, mounted with key = the video id: a swap is a fresh
// facade (the new poster and ▶), never the old iframe playing under a new
// title. The band under it (VideoBand) says what the block is and the video's
// REAL title, so a wrong video gives itself away (the UFC 331 short).
//
// 🪤 Out of the turn manager, as the face-off, press conference and weigh-in
// sections it replaces (BACKLOG task 8).

function Icon({ kind }: { kind: EventVideoKind }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === "careo" ? (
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
  const playable = sources.filter((s) => s.videoId != null);
  const current = playable.find((s) => s.kind === on) ?? playable[0];
  if (!current?.videoId) return null;

  return (
    <div className="evv__vw">
      <div className="evv__screen">
        <VideoBand brand={current.label} title={current.title}>
          <FightVideoPlayer
            key={current.videoId}
            videoId={current.videoId}
            title={current.title ?? current.fallbackTitle}
            label={current.label}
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
                  onClick={() => setOn(s.kind)}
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
