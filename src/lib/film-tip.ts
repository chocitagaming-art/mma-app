// d-5 · The film's label (final/pelea.html, #pel-tip): under the pointer, the
// finger or the keyboard, the fight minute and each corner's significant
// strikes at that point.
//
// Pure and dependency-free on purpose: the client island that shows the label
// (film-chart-interactive.tsx) imports this, and it must not drag
// lib/fight-timeline.ts (and live-stats behind it) into the bundle. The labels
// («R1 · 2:34») are written on the SERVER by the caller and travel in the stops.

export type FilmTipSeriesPoint = { seconds: number; value: number };

export type FilmTipStop = {
  seconds: number;
  label: string;
  // Cumulative strikes of each corner at this second; null = that corner has
  // no point yet (or no series at all). Never a made-up 0.
  red: number | null;
  blue: number | null;
  /**
   * What the film marks at this second, in words («Derribo de Sousa»). Only the
   * fight page's film (d-14) fills it; written on the server, like `label`.
   */
  events?: string[];
};

/**
 * One stop per second that either corner drew, with each corner's value as a
 * STEP: the last point at or before that second. Two points on the same second
 * (a knockdown, the closing 'post'): the last one counts.
 */
export function buildFilmTipStops(
  red: readonly FilmTipSeriesPoint[],
  blue: readonly FilmTipSeriesPoint[],
  label: (seconds: number) => string,
): FilmTipStop[] {
  const seconds = [...new Set([...red, ...blue].map((p) => p.seconds))]
    .filter((s) => Number.isFinite(s))
    .sort((a, b) => a - b);
  const valueAt = (series: readonly FilmTipSeriesPoint[], at: number) => {
    let value: number | null = null;
    for (const p of series) {
      if (p.seconds <= at) value = p.value;
    }
    return value;
  };
  return seconds.map((s) => ({
    seconds: s,
    label: label(s),
    red: valueAt(red, s),
    blue: valueAt(blue, s),
  }));
}

/**
 * Index of the stop closest to `seconds` (stops sorted by second). Before the
 * start, the first; past the end, the last; a tie goes to the EARLIER stop
 * (what already happened). -1 without stops or with a NaN second.
 */
export function nearestFilmStop(stops: readonly FilmTipStop[], seconds: number): number {
  if (stops.length === 0 || Number.isNaN(seconds)) return -1;
  let lo = 0;
  let hi = stops.length - 1;
  if (seconds <= stops[lo].seconds) return lo;
  if (seconds >= stops[hi].seconds) return hi;
  // Invariant: stops[lo].seconds < seconds < stops[hi].seconds.
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (stops[mid].seconds <= seconds) lo = mid;
    else hi = mid;
  }
  return seconds - stops[lo].seconds <= stops[hi].seconds - seconds ? lo : hi;
}

export type FilmTipGeometry = {
  width: number;
  padLeft: number;
  plotWidth: number;
  totalSeconds: number;
};

/**
 * A pointer at `fraction` (0..1) of the canvas width, as a second of the fight,
 * clamped to [0, totalSeconds]: over the axis labels it reads as the start.
 */
export function pointerToSeconds(fraction: number, geom: FilmTipGeometry): number {
  if (geom.plotWidth <= 0 || geom.totalSeconds <= 0) return 0;
  const x = fraction * geom.width;
  const t = ((x - geom.padLeft) / geom.plotWidth) * geom.totalSeconds;
  return Math.min(geom.totalSeconds, Math.max(0, t));
}

/**
 * The keyboard walks the stops: arrows one at a time, Home/End to the ends.
 * From nothing selected any arrow starts at the final result. null = the key
 * is not ours (let it through) or there is nothing to walk.
 */
export function stepFilmStop(current: number | null, key: string, count: number): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return last;
    case "ArrowLeft":
    case "ArrowDown":
      return current == null ? last : Math.max(0, current - 1);
    case "ArrowRight":
    case "ArrowUp":
      return current == null ? last : Math.min(last, current + 1);
    default:
      return null;
  }
}

/** What the label shows, and the sentence a screen reader hears. */
export function filmTipText(
  stop: FilmTipStop,
  redName: string,
  blueName: string,
): { when: string; who: string; spoken: string; events?: string } {
  const shown = (v: number | null) => (v == null ? "—" : String(v));
  const said = (v: number | null) =>
    v == null ? "sin datos" : `${v} ${v === 1 ? "golpe" : "golpes"}`;
  const base = {
    when: stop.label,
    who: `${redName} ${shown(stop.red)} · ${blueName} ${shown(stop.blue)}`,
    spoken: `${stop.label}: ${redName} ${said(stop.red)}, ${blueName} ${said(stop.blue)}.`,
  };
  const events = stop.events?.filter((e) => e.trim() !== "") ?? [];
  if (events.length === 0) return base;
  // the label shows them on a third line; the screen reader hears them after the strikes
  return { ...base, events: events.join(" · "), spoken: `${base.spoken} ${events.join("; ")}.` };
}
