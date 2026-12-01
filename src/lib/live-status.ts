// ESPN status names that mean the fight did NOT happen as scheduled (the same
// markers as the ingest writer's is_cancelled_status). The writer already
// deletes those rows, but as a defence a cancelled row that slipped in must
// NOT read as "Final".
//
// Its own tiny module on purpose: lib/live-event.ts uses it, and live-event is
// imported by the header's live chip, in every page's layout. lib/live-stats.ts
// (which re-exports it) pulls lib/format.ts along, ~3.4 KB the layout's
// JavaScript must not carry (e2e/presupuesto-layout.spec.ts).
const CANCELLED_STATUS_MARKERS = ["CANCEL", "POSTPON", "FORFEIT", "ABANDON", "SUSPEND"];

export function isCancelledLiveStatus(statusName: string | null): boolean {
  if (!statusName) {
    return false;
  }
  const upper = statusName.toUpperCase();
  return CANCELLED_STATUS_MARKERS.some((marker) => upper.includes(marker));
}
