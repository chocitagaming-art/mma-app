import { groupBoutsBySegment } from "@/lib/event-sections";
import { firstSegmentStart } from "@/lib/live-event";
import { previaView } from "@/lib/live-sala";
import type { SalaExtras } from "@/lib/live-view-types";
import { resolveEventVideo } from "@/lib/ufc-tv";

// [d-20] «Listo para el sábado» (maqueta-envivo, the room's head, class .listo):
// what of Saturday's live page is ALREADY in place, said only when the data the
// app holds proves it. Each item, and what it truthfully means:
//
//   · «Marcador»: OUR side of the live scoreboard is set. On the night the ESPN
//     loop (mma-ingesta, espn_live_results) writes each fight's live row by
//     matching ESPN's fighters to OUR fight (find_fight_id_by_fighters), and
//     /en-vivo orders the night by bout_order and lights up at the first
//     segment's time. So: every fight of the card has both fighters linked to
//     the base, every fight has its place in the running order, and the night
//     has a start time. It does NOT say ESPN has published the card: the app
//     keeps no link to ESPN before the night (that check is mma-ingesta's
//     scripts/event_readiness.py, run by hand).
//   · «Vídeo»: the broadcast is fixed by hand in events.live_video_id with a
//     real YouTube id (resolveEventVideo, the same rule /en-vivo uses: 'off'
//     or an id with no YouTube shape is NOT a video). The automatic detection
//     only runs on the night, so before it nothing else can be verified.
//   · «Modelo»: the model has a figure for EVERY fight of the card, frozen
//     (fight_forecasts) or this morning's preview (fight_previews), exactly the
//     rows previaView draws. Only the word leaves the server, never a % (the
//     Pro switch, lib/pro.ts, has nothing to trim here).
//
// Only the «semana» phase draws it (components/live/live-idle.tsx), and only
// the items that are ready, in this order; none ready, nothing.

export type SalaReadyItem = "Marcador" | "Vídeo" | "Modelo";

export function salaReady(next: NonNullable<SalaExtras["next"]>): SalaReadyItem[] {
  const { event, forecasts, previews } = next;
  const bouts = event.bouts;
  if (bouts.length === 0) return [];
  const out: SalaReadyItem[] = [];
  const linked = bouts.every((b) => b.red.id != null && b.blue.id != null && b.boutOrder != null);
  if (linked && firstSegmentStart(event) != null) out.push("Marcador");
  const video = resolveEventVideo(event.liveVideoId, event.liveVideoTitle, null);
  if (video != null && video !== "off") out.push("Vídeo");
  // `pro` true: only the count of rows matters here, and no figure is computed for it.
  const view = previaView(groupBoutsBySegment(bouts), forecasts, previews, true);
  const covered = view ? view.sections.reduce((n, s) => n + s.rows.length, 0) : 0;
  if (covered === bouts.length) out.push("Modelo");
  return out;
}
