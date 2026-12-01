// Where the home's live slot paints each plan (d-1, 1-dic-2026). UFC TV went
// down to «Vídeos», after the news (final/v2/portada.html §6). The CARD's live
// broadcast on fight night does not: it stays high, right under the hero, as
// before (the review of d-1 caught it; on a Saturday the broadcast is what the
// visitor came for). Pure, so it has its own test.
export type SlotPlacement = "top" | "videos";
export type SlotPlanKind = "nada" | "evento" | "peleas" | "bucle";

export function slotPlacement(kind: SlotPlanKind): SlotPlacement {
  return kind === "evento" ? "top" : "videos";
}
