// d-14 (d14-2): the PURE geometry of «La película» — no React, no DOM.
//
// Copied from live-film.tsx (the x/y scales, the lines, the heads, the stacked
// marks, the round plates, the grid and the control bands) and from the
// mock-up final/v2/directo.html (buildFilm: W = the real width of the column,
// H = W·0,52 clamped to 220-270), so that the film of /fights/[id] paints the
// same drawing as /en-vivo and as the mock-up. LiveFilm is NOT migrated to this
// module in this batch: film-geometry.test.ts renders LiveFilm and checks that
// filmScene, at LiveFilm's 440×230, gives the very same numbers. If LiveFilm
// changes one day, that test fails on purpose.
//
// 🪤 FilmScene carries two functions (x, y): it never crosses from a server
// component to a client one. Compute it inside the component that draws it,
// from plain data (timeline, marks, box).
//
// Two options exist only for the fight page (decision 3 of the owner, 3-dic):
//   · domainSeconds: the X axis ends at the official end of the fight, not at
//     the scheduled rounds, and only the rounds actually fought get a plate;
//   · hatchFuture: false → no hatched «future» (the fight is over).
// Without them the scene is exactly LiveFilm's.

import { ROUND_SECONDS, type ControlBandOwner, type FightTimeline, type TimelinePoint } from "@/lib/fight-timeline";
import { filmAxisMax, type FilmCorner, type FilmMark, type FilmMarkKind } from "@/lib/film-marks";

/** The padding of the plot inside the SVG (live-film.tsx PAD; directo.html pl/pr/pt/pb). */
export const FILM_PAD = { left: 30, right: 12, top: 30, bottom: 18 } as const;
export type FilmPad = typeof FILM_PAD;

export type FilmBox = { width: number; height: number; pad: FilmPad };

/** Glyphs of the mock-up (GLY): a double chevron and a padlock, centred on 0,0. Same strings as live-film.tsx. */
export const FILM_TD_PATH = "M-4 -4.5 0 -.5 4 -4.5M-4 .5 0 4.5 4 .5";
export const FILM_SUB_PATH = "M-2.6 -.8V-2.6a2.6 2.6 0 0 1 5.2 0V-.8";

export const FILM_KIND_NAME: Record<FilmMarkKind, string> = {
  td: "Derribo",
  sub: "Intento de sumisión",
  kd: "Caída (KD)",
};

/** The canvas for a column `w` px wide, as the mock-up sizes it: W ≥ 280, H = W·0,52 within 220-270. */
export function filmBox(w: number): FilmBox {
  const width = Math.max(280, Math.round(w));
  const height = Math.round(Math.max(220, Math.min(270, width * 0.52)));
  return { width, height, pad: FILM_PAD };
}

/**
 * The column the film sits in, as retransmision.css lays it out: `.wrap`
 * (max-width --max, padding 0 --gut, border-box) and, from 1100 px, the grip
 * BESIDE the film (`.pelea-film--dos`: minmax(0,1.85fr) minmax(0,1fr), gap
 * --s7). film-geometry.test.ts reads the stylesheet: if one changes, it fails.
 */
export const FILM_COLUMN = {
  gut: { min: 16, vw: 4, max: 56 },
  max: 1320,
  beside: { from: 1100, gap: 48, fr: [1.85, 1] },
} as const;

/**
 * The width of the film's column at a viewport (px, the width media queries
 * see). `scrollbar` is a classic scrollbar: it eats the layout width but not
 * the vw of the gutter. Below 1100 the grip goes UNDER the film.
 */
export function filmColumnWidth(viewport: number, beside: boolean, scrollbar = 0): number {
  const { gut: g, max, beside: b } = FILM_COLUMN;
  const gut = Math.min(g.max, Math.max(g.min, (viewport * g.vw) / 100));
  const content = Math.min(viewport - scrollbar, max) - 2 * gut;
  if (!beside || viewport < b.from) return content;
  return ((content - b.gap) * b.fr[0]) / (b.fr[0] + b.fr[1]);
}

/**
 * Column widths (real px of `.pfilm__chart`, the CSS container) where a server
 * canvas shows: min <= column < max (max null = no upper end). Fractional
 * columns are fine: each band starts exactly where the previous one ends.
 */
export type FilmColumnRange = { min: number; max: number | null };

export type FilmPreset = {
  /** Class suffix (`pfilm__svg--<name>`) and part of its SVG ids. */
  name: string;
  box: FilmBox;
  /** The columns where it shows (an `@container` band of retransmision.css). */
  column: FilmColumnRange;
};

const preset = (width: number, max: number | null): FilmPreset => ({
  name: `w${width}`,
  box: filmBox(width),
  column: { min: width === FILM_PRESET_WIDTHS[0] ? 0 : width, max },
});

/**
 * The canvases the server paints until the client measures the column, so that
 * the 12-unit text, stretched to the column, reads 12-15 real px BEFORE
 * hydrating (the meta of d-14). Two canvases (360 and 720) gave 9,8 px at 640
 * and 19,6 px at 639 (reviewer of d14-4).
 *
 * The CSS picks one by the width of the COLUMN (`@container` on .pfilm__chart),
 * not of the viewport: a classic scrollbar eats 17 px of the column that a
 * viewport media query still counts, and at 393 px the text came out at 11,43
 * px (Codex, 3-dic). Picked by the column, alone or with the grip beside it,
 * with or without a scrollbar, the same table holds. Each canvas covers
 * [its width, the next one's): column/width within 1-1,25, so 12-15 px; 7
 * canvases cover 288-1208 px (1,25⁶ > 1208/288). Below 288 px of column
 * (viewports under 320) the first one stretches under 12, as the measured one
 * does (filmBox never draws under 280). Ordered by width.
 */
const FILM_PRESET_WIDTHS = [288, 360, 450, 562, 702, 877, 1096] as const;

export const FILM_PRESETS: readonly FilmPreset[] = FILM_PRESET_WIDTHS.map((w, i) =>
  preset(w, FILM_PRESET_WIDTHS[i + 1] ?? null),
);

/** The server canvas the CSS shows for a column of `column` px. */
export function filmPresetForColumn(column: number): FilmPreset {
  const c = Math.max(0, column);
  const found = FILM_PRESETS.find((p) => c >= p.column.min && (p.column.max == null || c < p.column.max));
  if (!found) throw new Error(`film-geometry: no server canvas for a ${column} px column`);
  return found;
}

/**
 * The server canvas the CSS shows at a viewport (`beside`: the page has the grip
 * next to the film; `scrollbar`: a classic scrollbar's width). Just the column's.
 */
export function filmPresetFor(viewport: number, beside: boolean, scrollbar = 0): FilmPreset {
  return filmPresetForColumn(filmColumnWidth(viewport, beside, scrollbar));
}

export type FilmSceneOptions = {
  box: FilmBox;
  /** Rounds the fight is scheduled for (3 or 5): the width of the X axis. Default 3. Ignored with domainSeconds. */
  scheduledRounds?: number | null;
  /**
   * Fight page only: the X axis ends here (the official end of the fight, in
   * seconds) and only the rounds fought get a plate. Never shorter than the
   * last sample. null/undefined → LiveFilm's scheduled axis; 0, negative or
   * NaN → the last sample.
   */
  domainSeconds?: number | null;
  /**
   * Fight page only, with domainSeconds: how many round plates (the official
   * round of the record, fichaFilmRounds). The duration alone gets it wrong at
   * the edges: «R2 0:00» is 300 s but two rounds. null/undefined or not a
   * positive whole number → the rounds the domain spans.
   */
  roundsFought?: number | null;
  /** false → no hatched future (fight page). Default true, as LiveFilm. */
  hatchFuture?: boolean;
};

export type FilmPlot = { left: number; top: number; width: number; height: number; right: number; bottom: number };
export type FilmTick = { value: number; y: number };
/**
 * Fight page only: the extra gap above a stacked glyph whose «×n» sits beyond
 * it, so the next glyph of the stack clears the 12 px text.
 */
export const FILM_COUNT_ROOM = 12;
/** The width of a round plate (its rect; the «Rn» text sits at its centre). */
export const FILM_PLATE_WIDTH = 26;

export type FilmRoundPlate = {
  n: number;
  /** Where the round starts: the separator line. */
  x: number;
  /**
   * The left edge of the plate. LiveFilm's x + 4; on the fight page's official
   * axis it is clamped so the whole plate stays inside the plot (a KO at R2 0:08
   * starts R2 a few px before the right edge).
   */
  px: number;
};
export type FilmHead = { x: number; y: number };
export type FilmBandRect = {
  owner: ControlBandOwner;
  from: number;
  to: number;
  /** Measured seconds of grip in the band (its <title>). */
  seconds: number;
  x: number;
  width: number;
  opacity: number;
};
export type FilmSceneMark = FilmMark & {
  /** Where the glyph is drawn (the KD ring sits on the point; the rest stack away from the other line). */
  gx: number;
  gy: number;
  /** The y of the «×n» text, or null when there is none (count 1, or a KD ring). */
  countY: number | null;
};

export type FilmScene = {
  box: FilmBox;
  plot: FilmPlot;
  domain: number;
  ymax: number;
  /** The last second with a sample. */
  now: number;
  xNow: number;
  /** scaleX of the clip that uncovers the lines (LiveFilm's reveal). */
  revealScale: number;
  /** The three rules: 0, the half and the top. */
  ticks: FilmTick[];
  /** One per round plate (R1…); the separator line is drawn for n > 1. */
  rounds: FilmRoundPlate[];
  /** `points` of each polyline («x,y x,y…», one decimal), null when the corner has no points. */
  lines: Record<FilmCorner, string | null>;
  heads: Record<FilmCorner, FilmHead | null>;
  bands: FilmBandRect[];
  marks: FilmSceneMark[];
  /** The hatched future: translateX of a plot-wide rect. null with hatchFuture: false. */
  future: { translateX: number } | null;
  x: (seconds: number) => number;
  y: (value: number) => number;
};

export function filmScene(t: FightTimeline, marks: readonly FilmMark[], o: FilmSceneOptions): FilmScene {
  const { box } = o;
  const { pad } = box;
  const pw = box.width - pad.left - pad.right;
  const ph = box.height - pad.top - pad.bottom;
  const bottom = pad.top + ph;
  const plot: FilmPlot = { left: pad.left, top: pad.top, width: pw, height: ph, right: pad.left + pw, bottom };

  const now = t.totalSeconds;
  const official = o.domainSeconds != null;
  let domain: number;
  let starts: number[];
  if (official) {
    const d = o.domainSeconds as number;
    domain = Number.isFinite(d) && d > 0 ? Math.max(d, now) : Math.max(now, 1);
    // only the rounds fought: a fight ending at R2 5:00 (600 s) has no R3 plate on its edge
    const given = o.roundsFought;
    const fought =
      given != null && Number.isInteger(given) && given >= 1 ? given : Math.max(1, Math.ceil(domain / ROUND_SECONDS));
    starts = Array.from({ length: fought }, (_, i) => i * ROUND_SECONDS);
  } else {
    // LiveFilm, verbatim
    const rounds = Math.max(o.scheduledRounds ?? 3, t.rounds, 1);
    domain = Math.max(rounds * ROUND_SECONDS, now);
    starts = Array.from({ length: rounds }, (_, i) => i * ROUND_SECONDS).filter((s) => s <= now);
  }
  const ymax = filmAxisMax(t.maxValue);

  // Same expressions, same order as live-film.tsx: the equivalence test compares floats as strings.
  const x = (s: number) => pad.left + (pw * Math.min(Math.max(s, 0), domain)) / domain;
  const y = (v: number) => pad.top + ph * (1 - Math.min(Math.max(v, 0), ymax) / ymax);
  const xNow = x(now);

  // ESPN's counts are cumulative from zero: the line starts at the origin.
  const line = (points: readonly TimelinePoint[]) =>
    points.length === 0
      ? null
      : [{ seconds: 0, value: 0 }, ...points.filter((p, i) => i > 0 || p.seconds > 0 || p.value > 0)]
          .map((p) => `${x(p.seconds).toFixed(1)},${y(p.value).toFixed(1)}`)
          .join(" ");
  const head = (points: readonly TimelinePoint[]): FilmHead | null => {
    const last = points[points.length - 1];
    return last ? { x: x(last.seconds), y: y(last.value) } : null;
  };

  const bands = t.control.map((band): FilmBandRect => {
    const span = Math.max(1, band.to - band.from);
    const share = Math.min(1, band.seconds / span);
    return {
      owner: band.owner,
      from: band.from,
      to: band.to,
      seconds: band.seconds,
      x: x(band.from),
      width: Math.max(0, x(band.to) - x(band.from)),
      opacity: 0.05 + 0.14 * share,
    };
  });

  // Fight page only: the stacked glyphs of one sample (same corner, second and
  // side) move TOGETHER when the top one would leave the plot, so they keep
  // their 14 px apart. Clamped one by one (LiveFilm, verbatim) a takedown and
  // a padlock near the top both land on pt−2 and hide each other (Codex, 3-dic).
  //
  // And a glyph with «×n» pushes the ones beyond it FILM_COUNT_ROOM px further:
  // its count sits beyond it, right where the next glyph of the stack went
  // (Codex, 3-dic: the «×2» of a takedown inside the padlock above it).
  const stackTop = new Map<string, number>();
  const stackCounted = new Map<string, Set<number>>();
  const stackKey = (m: FilmMark) => `${m.corner}|${m.seconds}|${m.side}`;
  if (official) {
    for (const m of marks) {
      if (m.kind === "kd") continue;
      const key = stackKey(m);
      stackTop.set(key, Math.max(stackTop.get(key) ?? 0, m.level));
      if (m.count > 1) stackCounted.set(key, (stackCounted.get(key) ?? new Set<number>()).add(m.level));
    }
  }
  /** How far from its point a glyph of the stack sits: LiveFilm's level·14 + 1, plus the room of the counts below it. */
  const stackOffset = (key: string, level: number) => {
    let room = 0;
    for (const counted of stackCounted.get(key) ?? []) if (counted < level) room += FILM_COUNT_ROOM;
    return level * 14 + 1 + room;
  };

  const heads = { red: head(t.red.points), blue: head(t.blue.points) };
  const lastSecond = (points: readonly TimelinePoint[]) => points[points.length - 1]?.seconds ?? null;
  const lastSeconds = { red: lastSecond(t.red.points), blue: lastSecond(t.blue.points) };

  const sceneMarks = marks.map((m): FilmSceneMark => {
    const gx = x(m.seconds);
    const my = y(m.value);
    let gy = my;
    if (m.kind !== "kd") {
      const dir = m.side === "up" ? -1 : 1;
      if (official) {
        // Fight page only: when ESPN redid the count at the close, the head of
        // the corner sits at the corrected figure, on the same second as the
        // mark (which stays at the figure of the sample that brought it). The
        // stack then starts beyond BOTH, so the head never covers a glyph
        // (Codex, 3-dic: 18726, Albazi's ● over his padlock).
        const h = heads[m.corner];
        const base = h && lastSeconds[m.corner] === m.seconds ? (dir < 0 ? Math.min(my, h.y) : Math.max(my, h.y)) : my;
        // where the farthest glyph of the stack would sit, and the shift that keeps it in
        const key = stackKey(m);
        const far = base + dir * stackOffset(key, stackTop.get(key) ?? m.level);
        const shift = dir < 0 ? Math.max(0, pad.top - 2 - far) : Math.min(0, bottom + 6 - far);
        gy = base + dir * stackOffset(key, m.level) + shift;
      } else {
        gy = Math.max(pad.top - 2, Math.min(bottom + 6, my + dir * (m.level * 14 + 1)));
      }
    }
    // the count sits beyond the mark, never beside it (the next sample is ~17 px away)
    const countY = m.count > 1 && m.kind !== "kd" ? (m.side === "up" ? gy - 8 : gy + 15) : null;
    return { ...m, gx, gy, countY };
  });

  return {
    box,
    plot,
    domain,
    ymax,
    now,
    xNow,
    revealScale: Math.max(0.0001, (xNow - pad.left + 4) / (pw + 8)),
    ticks: [0, ymax / 2, ymax].map((value) => ({ value, y: y(value) })),
    rounds: starts.map((s, i) => {
      const rx = x(s);
      // LiveFilm, verbatim, unless the official axis ends right after the round starts
      const px = official ? Math.max(plot.left, Math.min(rx + 4, plot.right - FILM_PLATE_WIDTH)) : rx + 4;
      return { n: i + 1, x: rx, px };
    }),
    lines: { red: line(t.red.points), blue: line(t.blue.points) },
    heads,
    bands,
    marks: sceneMarks,
    future: o.hatchFuture === false ? null : { translateX: xNow - pad.left },
    x,
    y,
  };
}
