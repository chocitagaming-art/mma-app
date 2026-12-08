// «La película» of /en-vivo (B6, tanda 6b): what the film draws besides the two
// lines — the marks (knockdown ring, takedown chevrons, submission padlock),
// the clock, the axis and the totals of its accessible label.
//
// It lives in lib and not in live-film.tsx because vitest runs in node: React
// keys never reach the markup, so «ids estables» (critica-plan-t6 P2-14) can
// only be checked here, like fight-timeline-markers.ts does for /fights.
//
// 🪤 THE IDS ARE THE REACT KEYS, and they must not change when a sample
// arrives: a mark that keeps its key stays mounted (no animation), a new one
// mounts and fades in once. The id is corner + kind + the index of the point
// in its corner's series, and points are append-only (buildCornerSeries never
// rewrites an earlier point when a later sample comes in), so it is stable.
// Never key by position in the returned array.

import {
  ROUND_SECONDS,
  periodForSeconds,
  timelineElapsed,
  type FightTimeline,
  type FightTimelineSample,
  type TimelinePoint,
} from "@/lib/fight-timeline";
import { endedWords, liveClock, REST_WORD } from "@/lib/live-clock";

export type FilmCorner = "red" | "blue";
export type FilmMarkKind = "kd" | "td" | "sub";

export type FilmMark = {
  /** Stable React key: `${corner}-${kind}-${pointIndex}`. */
  id: string;
  corner: FilmCorner;
  kind: FilmMarkKind;
  /** How many arrived in this sample («×n» when > 1). */
  count: number;
  /** Where it sits: the point of the sample that brought it. */
  seconds: number;
  value: number;
  /** «R1 2:10»: elapsed time of the round, the results convention. */
  clock: string;
  /** Takedowns and padlocks stack AWAY from the other line; the KD ring sits on the point. */
  side: "up" | "down";
  /** 0 for the ring (on the point), 1, 2… for the stacked glyphs of one sample. */
  level: number;
};

const KIND_ORDER: { kind: FilmMarkKind; key: "kdDelta" | "tdDelta" | "subDelta" }[] = [
  { kind: "kd", key: "kdDelta" },
  { kind: "td", key: "tdDelta" },
  { kind: "sub", key: "subDelta" },
];

/** m:ss */
export function filmMmss(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The fight clock at a second of the fight: the round and the time elapsed in
 * it. The cut (300, 600…) belongs to the round that ends: «R1 5:00», never
 * «R2 0:00» (same rule as periodForSeconds).
 */
export function filmClock(seconds: number): { round: number; clock: string; label: string } {
  const round = periodForSeconds(seconds);
  const clock = filmMmss(Math.max(0, seconds - (round - 1) * ROUND_SECONDS));
  return { round, clock, label: `R${round} ${clock}` };
}

/**
 * [reloj] The clock as the TV and ESPN say it: the round and the time LEFT in
 * it (the owner's pick, directo-3-reloj.html option 1, 6-dic-2026). The
 * scoreboard of /en-vivo copies ESPN's display_clock, which counts down; the
 * film said the time played, so at 16:03:12Z of the 1105 one said 1:48 and the
 * other 3:12. Same cut as filmClock: 300 s is «R1 0:00», never «R2 5:00».
 * `label` is for words (marks, aria): «R3, quedan 1:48».
 */
export function filmClockLeft(seconds: number): { round: number; clock: string; label: string } {
  const round = periodForSeconds(seconds);
  const clock = filmMmss(Math.max(0, round * ROUND_SECONDS - seconds));
  return { round, clock, label: `R${round}, quedan ${clock}` };
}

/** What the film's clock shows when there is no running clock to show. */
export const FILM_NO_CLOCK = "—";

/**
 * [reloj] The film's clock while the fight is ON, from ESPN's last sample:
 * with a running clock, the time left (filmClockLeft, `left: true`, «quedan»);
 * in the break, ESPN's clock is the text «-», and the scoreboard says «Asalto N»
 * and «—»: so does the film, «R{period} —», `left: false`, never «0:00 quedan»
 * (fix 6-dic: 240 of 1957 live passes of six nights had the two clocks apart).
 *
 * Fix 7-dic (Codex): the round and the clock are the last sample's own, not
 * the X axis'. The first sample of a round often comes with ESPN's clock still
 * at «5:00» (12895, 23-ago 02:48:45Z: period 5, «5:00»): on the axis that is
 * the cut, which belongs to the round that ends, and the film said «R4, quedan
 * 0:00» under a scoreboard that said «Asalto 5 · 5:00».
 */
export function filmClockOn(
  last: {
    period: number;
    displayClock: string | null;
    /** [b-descanso] ESPN's status: «End of round» at the bell is the break, «R1 Descanso». */
    statusName?: string | null;
  },
  /** Review 7-dic: the last scheduled round; at its bell the judges decide, no «Descanso» («R3 —»). */
  lastRound?: number | null,
  /** [e-ko-mitad] ESPN has held this «End» clock (lib/live-event stoppageHeld). */
  held = false,
): { round: number; clock: string; label: string; left: boolean; ended?: true } {
  // The scoreboard's own function (lib/live-clock.ts), so the two never disagree.
  const now = liveClock(last.period, last.displayClock, last.statusName ?? null, lastRound, held);
  if (now.left != null) {
    return { round: last.period, clock: now.left, label: `R${last.period}, quedan ${now.left}`, left: true };
  }
  if (now.rest) return { round: last.period, clock: REST_WORD, label: `R${last.period}, descanso`, left: false };
  // [e-ko-mitad] a round ESPN ended with time left (a KO): «Fin del R2», then «esperando a ESPN»
  if (now.ended) {
    return { round: last.period, clock: endedWords(last.period), label: `R${last.period}, fin del asalto`, left: false, ended: true };
  }
  return { round: last.period, clock: FILM_NO_CLOCK, label: `R${last.period}`, left: false };
}

/** The top of the Y axis: the next multiple of 20 (the mock-up's 0 · half · max), at least 20. */
export function filmAxisMax(maxValue: number): number {
  return Math.max(20, Math.ceil(Math.max(0, maxValue) / 20) * 20);
}

/**
 * The other corner's value at a sample: its last point from that sample or an
 * earlier one (0 before its first). Cut by SAMPLE, not by second: several
 * samples share a second (the break, the closing 'post'), and a later one must
 * not flip the side of a mark already on screen.
 */
function valueAt(points: readonly TimelinePoint[], sampleIndex: number): number {
  let value = 0;
  for (const p of points) {
    if (p.sampleIndex > sampleIndex) break;
    value = p.value;
  }
  return value;
}

/** Every mark of the film, in time order (red before blue at the same second). */
export function filmMarks(timeline: FightTimeline): FilmMark[] {
  const marks: FilmMark[] = [];
  for (const corner of ["red", "blue"] as const) {
    const other = timeline[corner === "red" ? "blue" : "red"].points;
    timeline[corner].points.forEach((point, index) => {
      const side = point.value >= valueAt(other, point.sampleIndex) ? "up" : "down";
      const { label } = filmClock(point.seconds);
      let level = 0;
      for (const { kind, key } of KIND_ORDER) {
        const count = point[key];
        if (count <= 0) continue;
        marks.push({
          id: `${corner}-${kind}-${index}`,
          corner,
          kind,
          count,
          seconds: point.seconds,
          value: point.value,
          clock: label,
          side,
          level: kind === "kd" ? 0 : ++level,
        });
      }
    });
  }
  // Stable sort: same second keeps red before blue, and kd/td/sub in order.
  return marks.sort((a, b) => a.seconds - b.seconds);
}

export type FilmCornerTotals = { ssl: number; td: number; sub: number; kd: number; ctrl: number };

/**
 * The figures the film says in words (aria-label) and in its header, per
 * corner. Strikes, takedowns and control are ESPN's LAST figure (tdTotal keeps
 * a takedown ESPN withdrew out of the count; control is not monotonic, its last
 * value is the official one); knockdowns and attempts are what the marks show.
 */
export function filmTotals(
  samples: readonly FightTimelineSample[],
  redId: number | null,
  blueId: number | null,
  timeline: FightTimeline,
): { red: FilmCornerTotals; blue: FilmCornerTotals } {
  const lastCtrl = (id: number | null) => {
    if (id == null) return 0;
    for (let i = samples.length - 1; i >= 0; i--) {
      const ctrl = samples[i].byFighter[String(id)]?.ctrl;
      if (ctrl != null) return ctrl;
    }
    return 0;
  };
  const corner = (key: FilmCorner, id: number | null): FilmCornerTotals => {
    const series = timeline[key];
    const last = series.points[series.points.length - 1];
    return {
      ssl: series.final ?? 0,
      td: series.tdTotal,
      sub: last?.subTotal ?? 0,
      kd: series.points.reduce((sum, p) => sum + p.kdDelta, 0),
      ctrl: lastCtrl(id),
    };
  };
  return { red: corner("red", redId), blue: corner("blue", blueId) };
}

/**
 * [t6-4] review 8-dic: the first seconds of a round still belong to the one
 * before. ESPN does not always drop a round's burst in the break: in 21254 of
 * the 1105 Osmanli's R2 burst (+6 sig., +6 total) came 4 s INTO the R3, after
 * two break samples and before 31 s with no change; counted in the R2 his R2
 * is 17, the official record's.
 */
export const FILM_LATE_BURST_SECONDS = 10;

/** The night of the bars: up to ESPN's FIRST 'post' sample (the re-count hours later never counts). */
function filmNight(samples: readonly FightTimelineSample[]): readonly FightTimelineSample[] {
  const firstPost = samples.findIndex((s) => s.state === "post");
  return firstPost < 0 ? samples : samples.slice(0, firstPost + 1);
}

/**
 * The round each sample's cumulative figures close, on the film's own X axis
 * (timelineElapsed): its round, or the one before within the first
 * FILM_LATE_BURST_SECONDS of a round. Never the 'post' sample: a KO 5 s into a
 * round is that round's. Shared by the bars, the pills and their tie-breaks,
 * so they never disagree.
 */
function filmSampleRounds(night: readonly FightTimelineSample[], elapsed: readonly number[]): number[] {
  return night.map((sample, i) => {
    const p = periodForSeconds(elapsed[i]);
    if (p <= 1 || sample.state === "post") return p;
    return elapsed[i] - (p - 1) * ROUND_SECONDS <= FILM_LATE_BURST_SECONDS ? p - 1 : p;
  });
}

export type FilmRoundCorner = {
  /** Significant strikes landed in the round. */
  ssl: number;
  /** All strikes landed in the round; null when ESPN never sent them for this corner. */
  tsl: number | null;
};
export type FilmRound = { round: number; red: FilmRoundCorner; blue: FilmRoundCorner };

/**
 * [pelicula] The bars per round under the chart (directo-2-pelicula.html,
 * option 2 WITHOUT the faint line of total strikes: the owner, 6-dic-2026,
 * «son demasiadas líneas y puede confundir»). Per round and corner, what ESPN's
 * cumulative count grew in it: the count at the LAST sample of the round minus
 * the one at the last sample of the round before. Rounds are cut on the film's
 * own X axis (timelineElapsed), so the break sample (clock «-», on period·300)
 * closes its round: ESPN drops a round's strikes in a burst when it ends (1105,
 * end of R1: Osmanli 1 → 17) and they belong to that round. [t6-4] So do the
 * first FILM_LATE_BURST_SECONDS of the next round (filmSampleRounds): the burst
 * sometimes comes there.
 *
 * Only the rounds already started (live, the row of the round on grows). A
 * correction that lowers the count gives 0 in that round, never a negative bar.
 *
 * Fix 6-dic (review): the series stops at ESPN's FIRST 'post' sample (kept: it
 * may bring the round's last burst). ESPN re-counts hours later (21254: 18:18Z,
 * 37|42 → 34|41; 18724: 202 → 142 sig.), and dumped on the last round that gave
 * R3 3/10 · 13/37, or «0» for a fighter who landed 60 live. The mock-up and
 * directo.md leave the re-count out. 🪤 So on /fights the bars may add up to
 * the live count, not to the big figure (which keeps ESPN's last word).
 *
 * Totals equal to the significant ones in every round of both corners are no
 * totals (ESPN sometimes sends tsl = ssl live: 18724, 22/22): tsl null, so the
 * bars and the legend do not promise a light bar that never shows.
 */
export function filmRoundStrikes(
  samples: readonly FightTimelineSample[],
  redId: number | null,
  blueId: number | null,
): FilmRound[] {
  const night = filmNight(samples);
  if (night.length === 0) return [];
  const elapsed = timelineElapsed(night);
  // the rounds started (the row of the round on shows from its first sample)
  const rounds = Math.max(...elapsed.map((s) => periodForSeconds(s)));
  const cut = filmSampleRounds(night, elapsed);
  const corner = (id: number | null): FilmRoundCorner[] => {
    const key = id == null ? null : String(id);
    const ssl: (number | null)[] = Array(rounds + 1).fill(null);
    const tsl: (number | null)[] = Array(rounds + 1).fill(null);
    let anyTsl = false;
    night.forEach((sample, i) => {
      const side = key == null ? undefined : sample.byFighter[key];
      if (!side) return;
      const p = cut[i];
      if (side.ssl != null) ssl[p] = side.ssl;
      if (side.tsl != null) {
        tsl[p] = side.tsl;
        anyTsl = true;
      }
    });
    const out: FilmRoundCorner[] = [];
    let prevSsl = 0;
    let prevTsl = 0;
    for (let p = 1; p <= rounds; p++) {
      // a round with no sample of its own carries the count of the one before
      const curSsl = ssl[p] ?? prevSsl;
      const curTsl = tsl[p] ?? prevTsl;
      out.push({ ssl: Math.max(0, curSsl - prevSsl), tsl: anyTsl ? Math.max(0, curTsl - prevTsl) : null });
      prevSsl = curSsl;
      prevTsl = curTsl;
    }
    return out;
  };
  const red = corner(redId);
  const blue = corner(blueId);
  const fake = [...red, ...blue].every((c) => c.tsl == null || c.tsl === c.ssl);
  const plain = (c: FilmRoundCorner): FilmRoundCorner => (fake ? { ssl: c.ssl, tsl: null } : c);
  return red.map((r, i) => ({ round: i + 1, red: plain(r), blue: plain(blue[i]) }));
}

/**
 * [t6-4] One cumulative ESPN figure of one fighter, cut per round 1..rounds with
 * filmRoundStrikes' cut: the film's own X axis (the break sample closes its
 * round), the series stopping at ESPN's FIRST 'post' (the re-count hours later
 * never counts). A round with no sample of its own carries the count of the
 * one before (0 in it); a correction that lowers the count gives 0, never a
 * negative.
 */
function perRound(
  samples: readonly FightTimelineSample[],
  fighterId: number | null,
  rounds: number,
  pick: (side: { tdl: number | null; ctrl: number | null }) => number | null,
): number[] {
  const night = filmNight(samples);
  const atEnd: (number | null)[] = Array(rounds + 1).fill(null);
  if (fighterId != null && night.length > 0) {
    const cut = filmSampleRounds(night, timelineElapsed(night));
    night.forEach((sample, i) => {
      const side = sample.byFighter[String(fighterId)];
      const value = side ? pick(side) : null;
      const p = cut[i];
      if (value != null && p <= rounds) atEnd[p] = value;
    });
  }
  const out: number[] = [];
  let prev = 0;
  for (let p = 1; p <= rounds; p++) {
    const cur = atEnd[p] ?? prev;
    out.push(Math.max(0, cur - prev));
    prev = cur;
  }
  return out;
}

/**
 * [t6-4] Whether each round 1..rounds has at least one sample of this fighter
 * with his strikes (same cut). The ingestion keeps, each pass, only the corners
 * ESPN served (mma-ingesta espn_live_stats.collect_fight_stats): a round with
 * none would read 0 for him, and the next one would carry both rounds.
 */
export function filmRoundSampled(samples: readonly FightTimelineSample[], fighterId: number | null, rounds: number): boolean[] {
  const seen: boolean[] = Array(rounds).fill(false);
  if (fighterId == null) return seen;
  const night = filmNight(samples);
  if (night.length === 0) return seen;
  const cut = filmSampleRounds(night, timelineElapsed(night));
  night.forEach((sample, i) => {
    const p = cut[i];
    if (p <= rounds && sample.byFighter[String(fighterId)]?.ssl != null) seen[p - 1] = true;
  });
  return seen;
}

/** [t6-4] Takedowns landed in each round 1..rounds, from ESPN's cumulative `tdl`. */
export function filmRoundTakedowns(samples: readonly FightTimelineSample[], fighterId: number | null, rounds: number): number[] {
  return perRound(samples, fighterId, rounds, (s) => s.tdl);
}

/** [t6-4] Seconds of control in each round 1..rounds, from ESPN's cumulative `ctrl`. */
export function filmRoundControl(samples: readonly FightTimelineSample[], fighterId: number | null, rounds: number): number[] {
  return perRound(samples, fighterId, rounds, (s) => s.ctrl);
}
