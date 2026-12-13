import {
  buildRankSeries,
  dayIndex,
  dayMonthYear,
  monthTick,
  rankFocus,
  rankHeadline,
  rankLabel,
  rankMilestones,
  type RankFocus,
  type RankHeadline,
  type RankMilestone,
  type RankSeries,
  type RankSnapshots,
} from "@/lib/ranking-story";
import type { FighterHistoryItem, FighterRankingHistoryEntry } from "@/lib/types";

// The ranking chart of the fighter page (final/ficha.html §6, .chart), laid out
// on the server: a step line on a REAL time axis (x = days), the top is better
// and the champion sits on the top row. Two layouts of the same data, swapped
// by CSS (wide ≥ 600 px, narrow below), so the HTML never depends on the
// browser's width and the server and the client draw the same thing.

export type ChartLayout = "wide" | "narrow";

export type ChartMark = { n: number; x: number; y: number; cx: number; cy: number; belt?: true };

export type ChartGeometry = {
  w: number;
  h: number;
  plot: { left: number; right: number; top: number; bottom: number };
  yTicks: { y: number; label: string }[];
  xTicks: { x: number; label: string }[];
  /** The gold strip of the champion row, when he was ever champion. */
  champY: number | null;
  line: string;
  gaps: string;
  champ: string;
  /** The diamond, its label and where the label goes (clear of the marks). */
  end: { x: number; y: number; label: string; tx: number; ty: number; current: boolean };
  marks: ChartMark[];
  /** Every snapshot, for the tooltip: where it is and what it says. */
  points: { x: number; y: number; tip: string }[];
};

const SIZE = {
  wide: { w: 1000, h: 340, l: 92, r: 104, t: 22, b: 34 },
  narrow: { w: 360, h: 300, l: 40, r: 52, t: 22, b: 34 },
} as const;

const MARK = 11; // half side of a milestone square
const LABEL_CHAR = 11; // the end label (800 14px, stretched): width of a character
const LABEL_CAP = 11; // and its cap height
const LONG_AXIS_DAYS = 540; // from 18 months on, the axis counts years

const r1 = (n: number) => Math.round(n * 10) / 10;

function utcDate(t: number): string {
  return new Date(t * 86_400_000).toISOString().slice(0, 10);
}

function monthStart(y: number, m: number): number {
  return Date.UTC(y, m, 1) / 86_400_000;
}

/** Time domain and ticks (years for a long career, months for a short one), from day `a` to day `z`. */
function timeAxis(a: number, z: number, layout: ChartLayout) {
  const first = new Date(a * 86_400_000);
  const lastD = new Date(z * 86_400_000);
  const ticks: { t: number; label: string }[] = [];
  if (z - a >= LONG_AXIS_DAYS) {
    const y0 = first.getUTCFullYear();
    const y1 = lastD.getUTCFullYear();
    const t0 = monthStart(y0, 0);
    const t1 = z + 30;
    const every = layout === "narrow" && y1 - y0 > 7 ? 2 : 1;
    for (let y = y0; monthStart(y, 0) <= t1; y += every) {
      ticks.push({ t: monthStart(y, 0), label: layout === "narrow" ? `'${String(y).slice(2)}` : String(y) });
    }
    return { t0, t1, ticks };
  }
  const t0 = monthStart(first.getUTCFullYear(), first.getUTCMonth());
  const t1 = monthStart(lastD.getUTCFullYear(), lastD.getUTCMonth() + 1);
  const months = Math.round((t1 - t0) / 30.44);
  const every = Math.max(1, Math.ceil(months / (layout === "narrow" ? 3 : 7)));
  for (let k = 0; k < months; k += every) {
    const t = monthStart(first.getUTCFullYear(), first.getUTCMonth() + k);
    ticks.push({ t, label: monthTick(utcDate(t)) });
  }
  return { t0, t1, ticks };
}

export function layoutRankChart(s: RankSeries, milestones: RankMilestone[], layout: ChartLayout): ChartGeometry {
  const size = SIZE[layout];
  const pts = s.points;
  const ts = pts.map((p) => dayIndex(p.date));
  // «Sale del ranking» comes after his last snapshot (months later, when the
  // division was not published in between): the axis reaches that far.
  const lastDay = Math.max(ts[ts.length - 1], ...milestones.map((m) => dayIndex(m.anchor.date)));
  const { t0, t1, ticks } = timeAxis(ts[0], lastDay, layout);

  // Narrow: the milestone squares go in rows under the axis (the line is too
  // tight to carry them), so the box grows by the rows it needs.
  const left = size.l;
  const right = size.w - size.r;
  const iw = right - left;
  const X = (t: number) => r1(left + ((t - t0) / (t1 - t0)) * iw);
  const rows: number[][] = [];
  const rowOf = milestones.map((m) => {
    if (layout !== "narrow") return 0;
    const x = X(dayIndex(m.anchor.date));
    let row = 0;
    while ((rows[row] ?? []).some((other) => Math.abs(other - x) < 2 * MARK + 2)) row++;
    (rows[row] = rows[row] ?? []).push(x);
    return row;
  });
  const bottomPad = layout === "narrow" && milestones.length ? 56 + (rows.length - 1) * 25 : size.b;
  const h = size.h - size.b + bottomPad;
  const top = size.t;
  const bottom = h - bottomPad;
  const ih = bottom - top;

  const yTop = s.p4p ? 1 : 0;
  const yMax = Math.max(15, ...pts.map((p) => p.rank));
  const Y = (rank: number) => r1(top + ((rank - yTop) / (yMax - yTop)) * ih);

  const champWord = s.women ? "Campeona" : "Campeón";
  const tickRanks = [...(s.p4p ? [] : [0]), 1, 5, 10, 15, ...(yMax > 15 ? [yMax] : [])];
  const yTicks = tickRanks.map((r) => ({
    y: Y(r),
    label: r === 0 ? (layout === "narrow" ? "C" : champWord) : `#${r}`,
  }));
  const xTicks = ticks.map((tk) => ({ x: X(tk.t), label: tk.label }));

  let line = "";
  let gaps = "";
  let champ = "";
  pts.forEach((p, i) => {
    const x = X(ts[i]);
    const y = Y(p.rank);
    if (i === 0) {
      line = `M${x} ${y}`;
      return;
    }
    const q = pts[i - 1];
    const qx = X(ts[i - 1]);
    const qy = Y(q.rank);
    if (p.outSince) {
      gaps += `M${qx} ${qy}L${x} ${y}`;
      line += `M${x} ${y}`;
    } else {
      line += `H${x}V${y}`;
      if (q.champion) champ += `M${qx} ${Y(0)}H${x}`;
    }
  });

  const last = pts[pts.length - 1];
  const lx = X(ts[ts.length - 1]);
  const ly = Y(last.rank);
  // «Today» (current): the line runs on to a diamond just after the last
  // snapshot. Otherwise the diamond stays hollow on the last one.
  const current = s.current === true;
  const ex = current ? r1(lx + 10) : lx;
  if (current) {
    line += `H${ex}`;
    if (last.champion) champ += `M${lx} ${Y(0)}H${ex}`;
  }
  const endLabel = last.champion ? (layout === "narrow" ? "C" : champWord) : `#${last.rank}`;

  const placed: ChartMark[] = [];
  const marks = milestones.map((m, i) => {
    const x = X(dayIndex(m.anchor.date));
    const y = Y(m.anchor.rank);
    if (layout === "narrow") {
      const mark: ChartMark = { n: i + 1, x, y, cx: x, cy: bottom + 42 + rowOf[i] * 25, ...(m.belt ? { belt: m.belt } : {}) };
      placed.push(mark);
      return mark;
    }
    const nearTop = (m.anchor.rank - yTop) / (yMax - yTop) < 0.3;
    const oy = nearTop ? 26 : -26;
    let cy = y + oy;
    while (placed.some((o) => Math.abs(o.cx - x) < 2 * MARK + 2 && Math.abs(o.cy - cy) < 2 * MARK + 2)) cy += oy;
    const mark: ChartMark = { n: i + 1, x, y, cx: x, cy: r1(cy), ...(m.belt ? { belt: m.belt } : {}) };
    placed.push(mark);
    return mark;
  });

  // The label goes up and to the right of the diamond. When a mark is there
  // («Sale del ranking», days after the last snapshot), below it; with no room
  // below (#15, over the years), past the mark.
  const tw = endLabel.length * LABEL_CHAR;
  const hits = (tx: number, ty: number) =>
    marks.filter(
      (m) => m.cx + MARK > tx && m.cx - MARK < tx + tw && m.cy + MARK > ty - LABEL_CAP && m.cy - MARK < ty,
    );
  let tx = r1(ex + 10);
  let ty = r1(ly - 10);
  const inTheWay = hits(tx, ty);
  if (inTheWay.length) {
    if (ly + 20 <= bottom && !hits(tx, ly + 20).length) ty = r1(ly + 20);
    else tx = r1(Math.max(...inTheWay.map((m) => m.cx)) + MARK + 6);
  }

  return {
    w: size.w,
    h,
    plot: { left, right, top, bottom },
    yTicks,
    xTicks,
    champY: pts.some((p) => p.champion) ? Y(0) : null,
    line,
    gaps,
    champ,
    end: { x: ex, y: ly, label: endLabel, tx, ty, current },
    marks,
    points: pts.map((p, i) => ({ x: X(ts[i]), y: Y(p.rank), tip: `${dayMonthYear(p.date)} · ${rankLabel(s, p)}` })),
  };
}

/** One sentence for screen readers: span, best place and the last one. */
export function rankChartSummary(s: RankSeries): string {
  const pts = s.points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const best = pts.reduce((b, p) => (p.rank < b.rank ? p : b), first);
  const say = (p: (typeof pts)[number]) => (p.champion ? (s.women ? "campeona" : "campeón") : `número ${p.rank}`);
  const span =
    pts.length === 1
      ? `${s.label}: ${say(last)} en ${dayMonthYear(last.date)}.`
      : `${s.label}, de ${dayMonthYear(first.date)} a ${dayMonthYear(last.date)}: mejor puesto ${say(best)}; en la última clasificación, ${say(last)}.`;
  return s.current === false ? `${span} Ya no figura en este ranking.` : span;
}

export type RankTab = {
  key: string;
  label: string;
  headline: RankHeadline;
  /** The band's figure (d-7): from the headline's own <b>; none for «Fue campeón hasta…». */
  focus?: RankFocus;
  summary: string;
  milestones: RankMilestone[];
  wide: ChartGeometry;
  narrow: ChartGeometry;
  /** What the legend has to explain: only what this chart draws. */
  legend: { champion: string | null; gap: boolean; current: boolean };
};

/** Everything the section shows, per series, computed once on the server. */
export function buildRankTabs(
  rows: FighterRankingHistoryEntry[],
  fights: FighterHistoryItem[],
  snapshots: RankSnapshots | null,
): RankTab[] {
  return buildRankSeries(rows, snapshots).map((s) => {
    const milestones = rankMilestones(s, fights);
    const wide = layoutRankChart(s, milestones, "wide");
    const headline = rankHeadline(s);
    const focus = rankFocus(headline, s);
    return {
      key: s.division,
      label: s.label,
      headline,
      ...(focus ? { focus } : {}),
      summary: rankChartSummary(s),
      milestones,
      wide,
      narrow: layoutRankChart(s, milestones, "narrow"),
      legend: {
        champion: wide.champY != null ? (s.women ? "Campeona" : "Campeón") : null,
        gap: wide.gaps !== "",
        current: wide.end.current,
      },
    };
  });
}
