// t6-9: the logo's pilot blinks like a camera's «● REC» only while a card is
// live (`phase` of /api/live/now; undefined before it answers). Not in «pre».
//
// Its own module on purpose: the header is in every page's layout, and
// lib/brand-mark.ts carries the logo's letter outlines (~2 KB) that the
// header's JavaScript must not pull in (e2e/presupuesto-layout.spec.ts).
export function pilotOnAir(phase: "none" | "pre" | "live" | undefined): boolean {
  return phase === "live";
}
