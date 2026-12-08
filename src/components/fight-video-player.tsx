"use client";

import { YouTubeFacade } from "@/components/youtube-facade";
import { youtubeThumbnail } from "@/lib/youtube-thumbnail";

// Curated fight video (#43, Fase 10): a single YouTube id (no YouTubeVideo
// object). Delegates to the shared facade so it can't drift from <YtLite>.
// Also the face-off and weigh-in of /en-vivo (the event page's went into the
// turn manager on 8-dic, [d-6]: evento/event-videos.tsx). The poster is
// sddefault with hqdefault as the fallback (lib/youtube-thumbnail.ts: YouTube
// kept serving a stale hqdefault for hours on 30-oct-2026).
//
// t1/careo-marco (3-dic): all of them are BIG players (the 768 px column), so
// all of them wear the frame of the live player and UFC TV: the facade's
// default look (square, the real thumbnail, the square white ▶) and, from the
// caller, the broadcast band under it (VideoBand, playback/broadcast-band.tsx).
// The weigh-in's «monitor» look (the «▶ Ver» tab) is for the small players
// only (h-10: /tendencias). It plays in place, out of the turn manager, as
// before (BACKLOG task 8).
export function FightVideoPlayer({
  videoId,
  title,
  label,
}: {
  videoId: string;
  title: string;
  // What the poster says under the ▶ («Careo oficial», «Pesaje oficial»…).
  label: string;
}) {
  return (
    <YouTubeFacade
      videoId={videoId}
      title={title}
      thumbnail={youtubeThumbnail(videoId, "sddefault")}
      fallbackThumbnail={youtubeThumbnail(videoId, "hqdefault")}
      label={label}
    />
  );
}
