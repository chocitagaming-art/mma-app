// [crece-6] The pure model of the film of /fights/[id] (mock-up the owner picked
// on 31-dic-2026: docs/experiments/2026-12-31-pelicula-wow/index.html). No
// React, no DOM: `buildFilmModel` runs on the server and returns plain data;
// `filmFrame(model, p)` says what is on screen at second `p` of the playback,
// so any instant of the film can be tested without a browser.
//
// Two clocks. The FIGHT runs in seconds of fight; the PLAYBACK runs faster and
// stops one second at each knockdown (`stops`) and a little longer at the
// finish (`endHold`). The pulse bar uses the playback's scale, so each
// knockdown owns the second it stays on screen.
//
// Everything is placed in percentages of its box: the server paints the final
// picture at any width and nothing is measured or redrawn after hydrating.

import { ROUND_SECONDS, type ControlBandOwner, type FightTimeline } from "@/lib/fight-timeline";
import { filmClock, type FilmCorner, type FilmMark, type FilmMarkKind } from "@/lib/film-marks";

/** Glyphs, centred on 0,0: a double chevron and a padlock's shackle. */
export const FILM_TD_PATH = "M-6 -7L0 -2L6 -7M-6 0L0 5L6 0";
export const FILM_SUB_PATH = "M-2.6 -.8V-2.6a2.6 2.6 0 0 1 5.2 0V-.8";

/** Seconds of fight per second of playback, and the limits of the run. */
const PACE = 48;
const RUN_MIN = 6;
const RUN_MAX = 22;
/** Each knockdown stays on screen this long. */
export const FILM_HOLD = 1;
/** The plate of the finish; a longer word needs a wider block on the pulse. */
const END_HOLD = { ko: 1.5, other: 2.4 } as const;
/** …and never less than this share of the rest, or «DEC» does not fit its block on a phone after five rounds. */
const END_SHARE = { ko: 0.12, other: 0.18 } as const;
/** A takedown or an attempt is announced this long, without stopping the film. */
const NOTE_SECONDS = 1;
/** The light follows who landed more in the last seconds of fight; this many strikes of difference is all of it. */
const LIGHT_WINDOW = 45;
const LIGHT_FULL = 7;
/** Strikes per minute that fill half of the pulse. */
const PULSE_FULL = 36;
/** A stretch shorter than this is joined to the next: a rate over 3 s says nothing. */
const PULSE_MIN_SECONDS = 10;

export type FilmPoint = [seconds: number, value: number];
export type FilmFinishKind = "ko" | "sub" | "dec" | "other";
export type FilmFinish = { kind: FilmFinishKind; winner: FilmCorner | null; caption: string; short: string; round: number; clock: string };
export type FilmStop = { seconds: number; corner: FilmCorner; title: string; spoken: string };
export type FilmNote = { seconds: number; corner: FilmCorner; text: string };
/** Strikes per minute; null: that corner has no data (not zero). */
export type FilmBar = { from: number; to: number; red: number | null; blue: number | null };
export type FilmGrip = { from: number; to: number; owner: ControlBandOwner };
/** The glyphs one sample brought to one corner, stacked away from the other line. */
export type FilmGroup = {
  id: string;
  corner: FilmCorner;
  seconds: number;
  value: number;
  side: "up" | "down";
  glyphs: { kind: Exclude<FilmMarkKind, "kd">; count: number }[];
};

export type FilmModel = {
  names: { red: string; blue: string };
  /** The end of the axis: the official end, or the last sample. */
  total: number;
  rounds: number;
  /** The three rules of the chart (0, half and top) and the value its upper edge stands for. */
  ticks: number[];
  ymax: number;
  /** What is drawn and counted on screen: one value per second (onePerSecond). */
  points: Record<FilmCorner, FilmPoint[]>;
  /** ESPN's samples as they came, for the pulse and the light: they must not count a recount as strikes. */
  raw: Record<FilmCorner, FilmPoint[]>;
  stops: FilmStop[];
  notes: FilmNote[];
  groups: FilmGroup[];
  grips: FilmGrip[];
  bars: FilmBar[];
  finish: FilmFinish | null;
  run: number;
  endHold: number;
  /** Length of the playback in seconds. */
  duration: number;
  /** The seconds of fight the keyboard walks: every sample. */
  steps: number[];
};

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const easeOut = (x: number) => 1 - (1 - clamp(x)) ** 3;

const ORDINAL = ["", "Primera", "Segunda", "Tercera", "Cuarta", "Quinta", "Sexta", "Séptima", "Octava"];

/** What the plate says at each knockdown. With knockdowns on both sides it names who scored it. */
function stopTitles(marks: readonly FilmMark[], names: FilmModel["names"], women: boolean): FilmStop[] {
  const downs = marks.filter((m) => m.kind === "kd");
  const both = new Set(downs.map((m) => m.corner)).size > 1;
  const them = women ? "La" : "Lo";
  const seen = { red: 0, blue: 0 };
  return downs.map((m) => {
    const first = seen[m.corner] === 0;
    seen[m.corner] += m.count;
    const n = seen[m.corner];
    const title = both
      ? `${them} tumba ${names[m.corner]}`
      : m.count > 1
        ? `${m.count} caídas seguidas`
        : first
          ? `${them} tumba`
          : n === 2
            ? "Otra vez al suelo"
            : `${ORDINAL[n] ?? `${n}.ª`} caída`;
    const other = names[m.corner === "red" ? "blue" : "red"];
    return {
      seconds: m.seconds,
      corner: m.corner,
      title,
      spoken: `${names[m.corner]} tumba a ${other}${m.count > 1 ? ` ${m.count} veces` : ""}`,
    };
  });
}

/** Round figures that fit under the highest one: 83 → 0, 40, 80, and the edge a little over 83. */
export function filmAxis(maxValue: number): { ticks: number[]; ymax: number } {
  const max = Math.max(2, maxValue);
  const unit = max >= 20 ? 10 : max >= 10 ? 5 : 1;
  const half = Math.max(1, Math.floor(max / 2 / unit)) * unit;
  return { ticks: [0, half, half * 2], ymax: Math.max(max * 1.08, half * 2) };
}

function noteText(m: FilmMark, name: string): string {
  if (m.kind === "td") return m.count > 1 ? `${m.count} derribos de ${name}` : `Derribo de ${name}`;
  return m.count > 1 ? `${m.count} intentos de sumisión de ${name}` : `Intento de sumisión de ${name}`;
}

/** The value of a series at a second: straight between samples, flat after the last one. */
export function filmValueAt(points: readonly FilmPoint[], t: number): number | null {
  if (points.length === 0) return null;
  let i = -1;
  while (i + 1 < points.length && points[i + 1][0] <= t) i++;
  const a = i < 0 ? ([0, 0] as FilmPoint) : points[i];
  const b = points[i + 1];
  if (!b || b[0] <= a[0]) return a[1];
  return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
}

/**
 * The value on ARRIVING at a second. Two samples on one second are ESPN redoing
 * its count (at the bell, at the close: 18659, 25 → 41): the line jumps, but
 * nobody landed 16 strikes there, so neither the pulse nor the light counts it.
 */
function arrivingAt(points: readonly FilmPoint[], t: number): number | null {
  return points.find((p) => p[0] === t)?.[1] ?? filmValueAt(points, t);
}

function pulseBars(red: readonly FilmPoint[], blue: readonly FilmPoint[]): FilmBar[] {
  const seconds = [...new Set([...red, ...blue].map((p) => p[0]))].filter((s) => s > 0).sort((a, b) => a - b);
  // A stretch adds up sample by sample, so a recount in the middle of it is not a flurry either. What is left
  // under PULSE_MIN_SECONDS at the end is NOT drawn on purpose: that is where ESPN brings its recount in one go.
  const bars: FilmBar[] = [];
  let from = 0;
  let steps: [number, number][] = [];
  let prev = 0;
  for (const to of seconds) {
    steps.push([prev, to]);
    prev = to;
    if (to - from < PULSE_MIN_SECONDS) continue;
    const rate = (points: readonly FilmPoint[]) =>
      points.length === 0 ? null : Math.max(0, (steps.reduce((sum, [a, b]) => sum + landedIn(points, a, b), 0) * 60) / (to - from));
    bars.push({ from, to, red: rate(red), blue: rate(blue) });
    from = to;
    steps = [];
  }
  return bars;
}

/**
 * Two samples on one second in the middle of the fight are ESPN redoing its
 * count: only the good one is drawn, or the line has a step and does not reach
 * the ring of the knockdown there (the owner's mock-up draws it whole). In the
 * LAST second both stay: a big recount at the close is a jump, not a climb.
 */
function onePerSecond(points: readonly FilmPoint[]): FilmPoint[] {
  const end = points[points.length - 1]?.[0];
  return points.filter((p, i) => p[0] === end || points[i + 1]?.[0] !== p[0]);
}

const landedIn = (points: readonly FilmPoint[], from: number, to: number) =>
  (arrivingAt(points, to) ?? 0) - (filmValueAt(points, from) ?? 0);

export function buildFilmModel(input: {
  timeline: FightTimeline;
  /** Already capped for the fight page (fichaFilmMarks). */
  marks: readonly FilmMark[];
  names: { red: string; blue: string };
  domainSeconds: number;
  roundsFought: number;
  finish: FilmFinish | null;
  women?: boolean;
}): FilmModel {
  const { timeline, marks, names, finish } = input;
  const total = Math.max(1, input.domainSeconds, timeline.totalSeconds);
  const series = (corner: FilmCorner): FilmPoint[] => timeline[corner].points.map((p) => [p.seconds, p.value]);
  const raw = { red: series("red"), blue: series("blue") };
  const points = { red: onePerSecond(raw.red), blue: onePerSecond(raw.blue) };

  const groups = new Map<string, FilmGroup>();
  const notes: FilmNote[] = [];
  for (const m of marks) {
    if (m.kind === "kd") continue;
    const id = `${m.corner}-${m.seconds}-${m.side}`;
    const group = groups.get(id) ?? { id, corner: m.corner, seconds: m.seconds, value: m.value, side: m.side, glyphs: [] };
    group.glyphs.push({ kind: m.kind, count: m.count });
    groups.set(id, group);
    notes.push({ seconds: m.seconds, corner: m.corner, text: noteText(m, names[m.corner]) });
  }

  const stops = stopTitles(marks, names, input.women ?? false);
  const run = clamp(total / PACE, RUN_MIN, RUN_MAX);
  const ending = finish?.kind === "ko" ? "ko" : "other";
  const endHold = finish ? Math.max(END_HOLD[ending], END_SHARE[ending] * (run + stops.length * FILM_HOLD)) : 0;
  return {
    names,
    total,
    rounds: Math.max(1, input.roundsFought),
    ...filmAxis(timeline.maxValue),
    points,
    raw,
    stops,
    notes,
    groups: [...groups.values()],
    grips: timeline.control.map(({ from, to, owner }) => ({ from, to, owner })),
    bars: pulseBars(raw.red, raw.blue),
    finish,
    run,
    endHold,
    duration: run + stops.length * FILM_HOLD + endHold,
    steps: [...new Set([0, ...points.red.map((p) => p[0]), ...points.blue.map((p) => p[0]), total])].sort((a, b) => a - b),
  };
}

/** Second of playback at which second `t` of the fight arrives (before the stop, when it is a knockdown). */
export function playbackOf(model: FilmModel, t: number): number {
  return (t / model.total) * model.run + model.stops.filter((s) => s.seconds < t).length * FILM_HOLD;
}

/** Second of playback at which a stretch that starts at `t` begins: after the stops of that very second. */
export function playbackAfter(model: FilmModel, t: number): number {
  return (t / model.total) * model.run + model.stops.filter((s) => s.seconds <= t).length * FILM_HOLD;
}

type Instant = { t: number; stop: number; held: number; ending: boolean };

/** Playback → fight: the second of fight, the stop on screen (-1: none) and how long it has been there. */
function instantAt(model: FilmModel, p: number): Instant {
  // said outright: adding up the stretches can fall a hair short of the end, before ESPN's last recount
  if (p >= model.duration) return { t: model.total, stop: -1, held: model.endHold, ending: true };
  let left = clamp(p, 0, model.duration);
  let from = 0;
  for (let i = 0; i < model.stops.length; i++) {
    const to = Math.min(model.stops[i].seconds, model.total);
    const travel = ((to - from) / model.total) * model.run;
    if (left < travel) return { t: from + (left / travel) * (to - from), stop: -1, held: 0, ending: false };
    left -= travel;
    if (left < FILM_HOLD) return { t: to, stop: i, held: left, ending: false };
    left -= FILM_HOLD;
    from = to;
  }
  const travel = ((model.total - from) / model.total) * model.run;
  if (left < travel) return { t: from + (left / travel) * (model.total - from), stop: -1, held: 0, ending: false };
  return { t: model.total, stop: -1, held: left - travel, ending: true };
}

export type FilmFrame = {
  /** Second of the fight. */
  t: number;
  round: number;
  clock: string;
  red: number | null;
  blue: number | null;
  /** Light of the red corner, 0 (all blue) to 1 (all red); 0,5 is even. */
  light: number;
  /** 0..1: how hard the knockdown or the finish is hitting right now, and who gives it. */
  hit: number;
  hitBy: FilmCorner | null;
  caption: { title: string; when: string; corner: FilmCorner | null; opacity: number; shift: number } | null;
  note: { text: string; opacity: number; shift: number } | null;
  /** How many knockdowns have already come, and the ripple (0..1) of the one on screen. */
  downs: number;
  ripple: number;
  /** The knockdown on screen (-1: none), and whether the fight is already over. */
  stop: number;
  ended: boolean;
};

/** `still`: not playing. A plate is then whole, never half way in: the arrows land on its very first instant. */
export function filmFrame(model: FilmModel, p: number, still = false): FilmFrame {
  const now = instantAt(model, p);
  const stop = now.stop >= 0 ? model.stops[now.stop] : null;
  const finish = now.ending ? model.finish : null;
  // the last sample may come a second after the official end: scoreboard, plate and voice say the record's
  const { round, clock } = finish ?? filmClock(now.t);

  // Who is hitting more. The last sample often brings ESPN's recount in one go:
  // it is not a flurry, so the light only reads as far as the pulse does.
  const readable = model.bars.length > 0 ? model.bars[model.bars.length - 1].to : 0;
  const a = Math.min(readable, Math.max(0, now.t - LIGHT_WINDOW));
  const b = Math.min(readable, now.t);
  const landed = (corner: FilmCorner) => landedIn(model.raw[corner], a, b);
  // with one corner without data there is nothing to compare
  const known = model.points.red.length > 0 && model.points.blue.length > 0;
  let light = known ? clamp(0.5 + (landed("red") - landed("blue")) / (2 * LIGHT_FULL)) : 0.5;

  const hitBy = stop?.corner ?? finish?.winner ?? null;
  const hit = !hitBy ? 0 : still ? 1 : finish ? easeOut(now.held * 5) : Math.min(easeOut(now.held * 5), clamp((FILM_HOLD - now.held) * 5));
  light += ((hitBy === "blue" ? 0 : 1) - light) * hit;

  const when = `Asalto ${round}, minuto ${clock}`;
  const caption = stop
    ? {
        title: stop.title,
        when,
        corner: stop.corner,
        opacity: still ? 1 : Math.min(clamp(now.held * 14), clamp((FILM_HOLD - now.held) * 9)),
        shift: still ? 0 : 1 - easeOut(now.held * 4),
      }
    : finish
      ? { title: finish.caption, when, corner: finish.winner, opacity: still ? 1 : clamp(now.held * 8), shift: still ? 0 : 1 - easeOut(now.held * 4) }
      : null;

  let note: FilmFrame["note"] = null;
  if (!caption) {
    // seconds of playback since it arrived: the film's speed changes with its length
    const speed = model.total / model.run;
    const last = model.notes.filter((n) => n.seconds <= now.t && now.t < n.seconds + NOTE_SECONDS * speed).pop();
    if (last) {
      const age = (now.t - last.seconds) / speed;
      const same = model.notes.filter((n) => n.seconds === last.seconds).map((n) => n.text);
      note = {
        text: same.join(" · "),
        opacity: still ? 1 : Math.min(clamp(age * 10), clamp((NOTE_SECONDS - age) * 7)),
        shift: still ? 0 : 1 - easeOut(age * 4),
      };
    }
  }

  return {
    t: now.t,
    round,
    clock,
    red: rounded(filmValueAt(model.points.red, now.t)),
    blue: rounded(filmValueAt(model.points.blue, now.t)),
    light,
    hit,
    hitBy,
    caption,
    note,
    downs: stop ? now.stop + 1 : model.stops.filter((s) => s.seconds < now.t || now.ending).length,
    ripple: stop && !still ? now.held / FILM_HOLD : 1,
    stop: now.stop,
    ended: now.ending,
  };
}

const rounded = (v: number | null) => (v == null ? null : Math.round(v));

/** Where the keyboard stops: every sample, and each knockdown on its own even when two share a second. */
function keyStops(model: FilmModel): number[] {
  // a hair inside the stop, not on its edge
  const inside = 0.0005;
  return model.steps.flatMap((s) => {
    const downs = model.stops.filter((stop) => stop.seconds === s).map((_, i) => playbackOf(model, s) + i * FILM_HOLD + inside);
    if (s >= model.total) return [...downs, model.duration];
    return downs.length > 0 ? downs : [playbackOf(model, s)];
  });
}

/** The keyboard walks the samples; Home and End go to the ends. null = not our key. */
export function filmKeyTarget(model: FilmModel, p: number, key: string): number | null {
  if (key === "Home") return 0;
  if (key === "End") return model.duration;
  const back = key === "ArrowLeft" || key === "ArrowDown";
  if (!back && key !== "ArrowRight" && key !== "ArrowUp") return null;
  const at = keyStops(model);
  const eps = 0.001;
  return back ? (at.filter((x) => x < p - eps).pop() ?? 0) : (at.find((x) => x > p + eps) ?? model.duration);
}

/** What a screen reader hears at a point of the bar. `rest`: the scoreboard's own clock at the end («Asalto 2, 1:02 quedan»). */
export function filmSpoken(model: FilmModel, p: number, rest?: string): string {
  const f = filmFrame(model, p);
  const strikes = (corner: FilmCorner) => {
    const v = f[corner];
    return `${model.names[corner]} ${v == null ? "sin datos" : `${v} ${v === 1 ? "golpe" : "golpes"}`}`;
  };
  const near = (s: number) => Math.abs(s - f.t) < 0.5;
  const events = [
    ...(f.stop >= 0 ? [model.stops[f.stop]] : f.ended ? [] : model.stops.filter((s) => near(s.seconds))).map((s) => s.spoken),
    ...model.notes.filter((n) => near(n.seconds)).map((n) => n.text),
    ...(model.finish && f.ended ? [model.finish.caption] : []),
  ];
  const when = rest ?? `Asalto ${f.round}, ${f.clock}`;
  return `${when}: ${strikes("red")}, ${strikes("blue")}.${events.map((e) => ` ${e}.`).join("")}`;
}

/** Height of a pulse bar, 0..1 of its half. */
export function pulseHeight(rate: number): number {
  return clamp(rate / PULSE_FULL);
}

/** The rounds that start inside the axis, in seconds. */
export function roundStarts(model: FilmModel): number[] {
  return Array.from({ length: model.rounds }, (_, i) => i * ROUND_SECONDS).filter((s, i) => i === 0 || s <= model.total);
}
