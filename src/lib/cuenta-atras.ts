// The countdown of the header strip, the live chip and the footer (remodelación
// s22). Its own module, apart from volvemos.ts: the header and the chip are in
// the root layout's JavaScript, and volvemos.ts carries the month and weekday
// names only the footer needs (Lighthouse, 30-nov: «0 KB of new JS in the root
// layout»). A pure function of (target, now), pinned by volvemos.test.ts.

/** Time left until `target`, floored at zero. */
export function cuentaAtras(target: number, now: number): { days: number; hours: number; minutes: number } {
  const total = Math.max(0, Math.floor((target - now) / 60_000));
  return { days: Math.floor(total / 1440), hours: Math.floor((total % 1440) / 60), minutes: total % 60 };
}

/** The menu's badge: «33d 02h», and from the last day on only what is left, «21h» or «45m» (never «0d 21h»). */
export function cuentaCorta(target: number, now: number): [figure: string, unit: string][] {
  const { days, hours, minutes } = cuentaAtras(target, now);
  if (days > 0) return [[String(days), "d"], [String(hours).padStart(2, "0"), "h"]];
  return hours > 0 ? [[String(hours), "h"]] : [[String(minutes), "m"]];
}
