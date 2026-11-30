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
