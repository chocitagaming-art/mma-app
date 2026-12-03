import type { LiveCandidate } from "@/lib/ufc-tv";
import { parseIsoDuration } from "@/lib/youtube";

// h-7 (the owner's choice, 2-dic: «Rótulo de retransmisión», option 2): the
// band under UFC TV and the event's broadcast carries the video's STATE on a
// tag. RED ONLY FOR A REAL LIVE: a premiere, a replay or a plain video get the
// grey tag (components/playback/broadcast-band.tsx).
//
// 🪤 THE LABEL IS NEVER INVENTED (event-live-embed.tsx, ufc-tv.tsx). Only
// YouTube knows a video is live, and only for what UFC TV DETECTED: a live
// with a P0D duration (isRealLive). An id written by hand in
// events.live_video_id says nothing about it, and its title may well say
// «¡EN VIVO!» hours after the end. So a hand-written video is never «En
// directo»: «Repetición» when its title says so, «Vídeo» otherwise.

export type BroadcastState = "live" | "premiere" | "replay" | "video";

export const BROADCAST_STATE_LABEL: Record<BroadcastState, string> = {
  live: "En directo",
  premiere: "Estreno",
  replay: "Repetición",
  video: "Vídeo",
};

/** A video UFC TV detected on YouTube: live only when it is on air AND has no duration (P0D). */
export function candidateBroadcastState(
  candidate: Pick<LiveCandidate, "liveBroadcastContent" | "duration">,
): BroadcastState {
  if (candidate.liveBroadcastContent !== "live") return "video";
  // On air with a duration of its own: a recorded video premiering at an hour.
  return parseIsoDuration(candidate.duration) === 0 ? "live" : "premiere";
}

/** A video written by hand: its title is all there is, and it can only say «replay». */
export function manualBroadcastState(title: string | null | undefined): BroadcastState {
  return title && /repetici[oó]n/i.test(title) ? "replay" : "video";
}

/**
 * The title as the band shows it: a « · En directo» or « · Repetición» piece
 * (with an optional «(…)», as in «En directo (repetición)») is cut ONLY when
 * the tag already says it (the maqueta did the same). When the tag does not
 * say it, the title keeps it: a live pinned by hand gets the grey «Vídeo» tag,
 * and its « · En directo» is then the only thing on the band that tells it is
 * live. The rest of the title is YouTube's or the owner's, untouched.
 *
 * Only that piece goes: what follows it stays (Codex, 3-dic: the old `.*$`
 * also ate « · Preliminares en español» after it). Never the first piece.
 */
export function bandTitle(title: string, state: BroadcastState): string {
  const piece =
    state === "live"
      ? /^en directo(?:\s*\([^)]*\))?$/i
      : state === "replay"
        ? /^(?:en directo|repetici[oó]n)(?:\s*\([^)]*\))?$/i
        : null;
  if (!piece) return title.trim();
  const pieces = title.trim().split(/\s*·\s*/);
  const kept = pieces.filter((p, i) => i === 0 || !piece.test(p));
  if (kept.length === pieces.length) return title.trim();
  const cut = kept.join(" · ").trim();
  return cut || title.trim();
}
