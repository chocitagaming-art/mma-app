import { isWomensDivision } from "@/lib/fighter-silhouette";
import { formatDivision, formatWeightClass } from "@/lib/format";
import type { HeadSeg } from "@/lib/headline-segs";
import type { FighterHistoryItem, FighterRankingHistoryEntry } from "@/lib/types";

// «Trayectoria de ranking» of the fighter page (d-13b, final/ficha.html §6):
// the series per division, the headline per series and the milestones, written
// ONLY from the fighter's ranking rows, the dates each division was published
// (to know when he was OUT of it) and his own title fights. Pure: the server
// computes every word and the client only shows it (no Intl, no clock).

/** Division slug → the dates it was published, sorted ascending. */
export type RankSnapshots = Record<string, string[]>;

export type RankPoint = {
  date: string; // YYYY-MM-DD
  rank: number; // 0 = champion (the top of the axis)
  champion: boolean;
  /** Set when he was missing from the snapshot(s) right before this one: the first he missed. */
  outSince: string | null;
};

export type RankSeries = {
  division: string;
  label: string;
  p4p: boolean;
  women: boolean;
  points: RankPoint[];
  /** In the latest snapshot of his division; null when the snapshots are unknown. */
  current: boolean | null;
  /** Not current: the first snapshot he is missing from. */
  outSince: string | null;
  /** The division was published before his first snapshot: his first one is a real entry. */
  enteredObserved: boolean;
};

const MONTH_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const MONTH_LONG = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function parts(date: string): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) - 1, d: Number(date.slice(8, 10)) };
}

/** Days since 1970-01-01 (UTC): the real time axis. */
export function dayIndex(date: string): number {
  const { y, m, d } = parts(date);
  return Date.UTC(y, m, d) / 86_400_000;
}

/** «noviembre de 2019» */
export function monthYear(date: string): string {
  const { y, m } = parts(date);
  return `${MONTH_LONG[m]} de ${y}`;
}

/** «nov 2019» */
export function shortMonth(date: string): string {
  const { y, m } = parts(date);
  return `${MONTH_SHORT[m]} ${y}`;
}

/** «12 nov 2022» */
export function dayMonthYear(date: string): string {
  const { y, m, d } = parts(date);
  return `${d} ${MONTH_SHORT[m]} ${y}`;
}

/** «ene 25»: the month ticks of a short axis. */
export function monthTick(date: string): string {
  const { y, m } = parts(date);
  return `${MONTH_SHORT[m]} ${String(y).slice(2)}`;
}

export function isP4P(division: string): boolean {
  return division.endsWith("pound_for_pound");
}

/**
 * One series per division, its points in date order. Divisions first (the most
 * recent one first: where he fights now), the pound-for-pound lists last.
 * Without `snapshots` nothing is inferred: no gaps, «current» unknown.
 */
export function buildRankSeries(rows: FighterRankingHistoryEntry[], snapshots: RankSnapshots | null): RankSeries[] {
  const byDivision = new Map<string, Map<string, RankPoint>>();
  for (const r of rows) {
    const p4p = isP4P(r.division);
    const champion = !p4p && r.isChampion;
    const point: RankPoint = {
      date: r.snapshotDate.slice(0, 10),
      rank: champion ? 0 : r.rankPosition,
      champion,
      outSince: null,
    };
    const points = byDivision.get(r.division) ?? new Map<string, RankPoint>();
    const seen = points.get(point.date);
    if (!seen || point.rank < seen.rank) points.set(point.date, point);
    byDivision.set(r.division, points);
  }

  const series: RankSeries[] = [];
  for (const [division, byDate] of byDivision) {
    const points = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const snaps = snapshots?.[division] ?? null;
    const at = snaps ? new Map(snaps.map((d, i) => [d, i])) : null;
    if (snaps && at) {
      for (let i = 1; i < points.length; i++) {
        const a = at.get(points[i - 1].date);
        const b = at.get(points[i].date);
        if (a != null && b != null && b - a > 1) points[i].outSince = snaps[a + 1];
      }
    }
    const first = points[0];
    const last = points[points.length - 1];
    const latest = snaps && snaps.length ? snaps[snaps.length - 1] : null;
    const current = latest == null ? null : last.date >= latest;
    series.push({
      division,
      label: formatDivision(division),
      p4p: isP4P(division),
      women: isWomensDivision(division),
      points,
      current,
      outSince: current === false && snaps ? (snaps.find((d) => d > last.date) ?? null) : null,
      enteredObserved: snaps != null && snaps.length > 0 && snaps[0] < first.date,
    });
  }

  return series.sort((a, b) => {
    if (a.p4p !== b.p4p) return a.p4p ? 1 : -1;
    const la = a.points[a.points.length - 1].date;
    const lb = b.points[b.points.length - 1].date;
    if (la !== lb) return la > lb ? -1 : 1;
    return a.division < b.division ? -1 : 1;
  });
}

function champWord(s: RankSeries): string {
  return s.women ? "campeona" : "campeón";
}

function cap(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** «campeón» / «#9»: the place, as the axis and the tooltip say it. */
export function rankLabel(s: RankSeries, p: RankPoint): string {
  return p.champion ? cap(champWord(s)) : `#${p.rank}`;
}

export type RankHeadline = { segs: HeadSeg[]; lede?: string };

const RETURN_IS_NEWS_DAYS = 365;

/** The headline of one series: the fact the line tells, never a label. */
export function rankHeadline(s: RankSeries): RankHeadline {
  const pts = s.points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const c = champWord(s);
  const where = s.p4p ? " del libra por libra" : "";
  const wasChamp = pts.some((p) => p.champion);
  const best = Math.min(...pts.map((p) => p.rank));

  if (last.champion) {
    if (s.current === false) return { segs: ["Fue ", { b: c, tone: "belt" }, ` hasta ${monthYear(last.date)}`] };
    const lostAt = pts.findIndex((p, i) => i > 0 && !p.champion && pts[i - 1].champion);
    if (lostAt >= 0) {
      const regain = pts.findIndex((p, i) => i > lostAt && p.champion);
      return {
        segs: ["De nuevo ", { b: c, tone: "belt" }],
        lede: `Recupera el título en ${monthYear(pts[regain].date)}.`,
      };
    }
    if (!first.champion) return { segs: [`Del número ${first.rank} a `, { b: c, tone: "belt" }] };
    if (pts.length === 1) return { segs: [{ b: cap(c), tone: "belt" }, ` en ${monthYear(last.date)}`] };
    // Champion in every point: «desde» only from an observed start (a return, or his entry).
    let back = pts.length - 1;
    while (back > 0 && !pts[back].outSince) back--;
    if (back > 0 || s.enteredObserved) return { segs: [{ b: cap(c), tone: "belt" }, ` desde ${monthYear(pts[back].date)}`] };
    return { segs: [{ b: cap(c), tone: "belt" }], lede: sinceFirstSnapshot(s, first) };
  }

  const out = s.current === false ? ", y fuera" : "";
  if (wasChamp) return { segs: [`De ${c} a número `, { b: String(last.rank) }, out] };

  if (s.current === true) {
    const ret = [...pts].reverse().find((p) => p.outSince);
    if (ret?.outSince && dayIndex(last.date) - dayIndex(ret.date) <= RETURN_IS_NEWS_DAYS) {
      return {
        segs: ["De vuelta en el ranking", where, ": número ", { b: String(last.rank) }],
        lede: `Fuera desde ${monthYear(ret.outSince)}, vuelve en ${monthYear(ret.date)}.`,
      };
    }
  }

  if (pts.length === 1) {
    if (s.current === false) return { segs: ["Número ", { b: String(last.rank) }, where, ` en ${monthYear(last.date)}, y fuera`] };
    if (s.enteredObserved) return { segs: [`Entra en el ranking${where} como número `, { b: String(last.rank) }] };
    return { segs: ["Número ", { b: String(last.rank) }, `${where} en ${monthYear(last.date)}`] };
  }

  if (s.current === false) {
    if (first.rank !== last.rank) {
      return { segs: [`Del número ${first.rank} al `, { b: String(last.rank) }, `${where}${out}`] };
    }
    return { segs: ["Número ", { b: String(last.rank) }, `${where} hasta ${monthYear(last.date)}`] };
  }

  if (best < last.rank) {
    // Still ranked: the headline (and so the band's big figure) is today's
    // place. A giant «#1» on a fighter who is the 3 reads as his place now.
    if (s.current === true) {
      return { segs: ["Hoy, número ", { b: String(last.rank) }, where], lede: `Su mejor puesto: número ${best}.` };
    }
    return {
      segs: [`Su mejor puesto${where}: número `, { b: String(best) }],
      lede: `En la última clasificación que tenemos, el ${last.rank}.`,
    };
  }
  if (first.rank > last.rank) return { segs: [`Del número ${first.rank} al `, { b: String(last.rank) }, where] };

  let start = pts.length - 1;
  while (start > 0 && pts[start - 1].rank === last.rank && !pts[start].outSince) start--;
  // start > 0: a real change of place or a return. start === 0: only his entry is observed.
  if (start > 0 || s.enteredObserved) {
    return { segs: ["Número ", { b: String(last.rank) }, `${where} desde ${monthYear(pts[start].date)}`] };
  }
  return { segs: ["Número ", { b: String(last.rank) }, where], lede: sinceFirstSnapshot(s, first) };
}

/** The protagonist figure of the section's «banda foco» (d-7 «A + C»). */
export type RankFocus = { figure: string; tone: "key" | "belt" };

/**
 * d-7 «A + C» (crítica A10): the band's figure is the headline's OWN figure,
 * never a second reading of the data. A number becomes «#N» (red, or its own
 * tone); the gold word of a current champion becomes a gold «C» (D8); an old
 * champion («Fue campeón hasta…») has no figure. A headline out of the ranking
 * that still names a place («Número 5 …, y fuera») keeps it.
 */
export function rankFocus(h: RankHeadline, s: RankSeries): RankFocus | undefined {
  const seg = h.segs.find((x): x is Exclude<HeadSeg, string> => typeof x !== "string");
  if (!seg) return undefined;
  const tone = seg.tone === "belt" ? "belt" : "key";
  if (/^\d+$/.test(seg.b)) return { figure: `#${seg.b}`, tone };
  if (seg.tone === "belt" && s.current !== false) return { figure: "C", tone: "belt" };
  return undefined;
}

/**
 * The lede when the same place runs from our FIRST snapshot (not an observed
 * start): he may have held it long before, so no «desde» in the headline. With
 * the snapshots known (and no gap in the run) it is in every one we have.
 */
function sinceFirstSnapshot(s: RankSeries, first: RankPoint): string {
  return s.current === null
    ? `Ya lo era en la primera clasificación que tenemos (${monthYear(first.date)}).`
    : `En cada clasificación que tenemos desde ${monthYear(first.date)}.`;
}

export type RankMilestone = {
  date: string;
  /** «nov 2019» */
  label: string;
  title: string;
  detail: string;
  /** Where it hangs on the chart: the date and the place. */
  anchor: { date: string; rank: number };
  /** He wins or regains the title: its marker is gold. */
  belt?: true;
};

type Candidate = RankMilestone & { prio: number };

// Lower = kept first when there are more than `max`.
const PRIO = { title: 1, entry: 2, move: 3, best: 4, first: 5 } as const;

/** The ranking runs a few days behind the fights: 4 at most in the belts we have. */
const RANKING_LAG_DAYS = 7;

/**
 * The title fight behind a change of belt between two snapshots, in this division.
 * First, one fought just BEFORE the older snapshot, which had not counted it yet:
 * Van beat Pantoja on 6-dic-2025, the ranking of the 8th still had him at #1, and
 * the page said he had won the belt against Taira, his first defence. If there is
 * none, the newest one in between (the interim belt is won before the real one).
 */
function titleFight(
  fights: FighterHistoryItem[],
  s: RankSeries,
  from: string,
  to: string,
  result: "win" | "loss",
): FighterHistoryItem | null {
  const matches = fights.filter((f) => {
    if (!f.isTitleFight || f.result !== result || !f.eventDate || !f.opponentName) return false;
    const d = f.eventDate.slice(0, 10);
    if (!(dayIndex(d) > dayIndex(from) - RANKING_LAG_DAYS && d <= to)) return false;
    return !f.weightClass || formatWeightClass(f.weightClass) === s.label;
  });
  const newestFirst = matches.sort((a, b) => (a.eventDate! < b.eventDate! ? 1 : -1));
  return newestFirst.find((f) => f.eventDate!.slice(0, 10) <= from) ?? newestFirst[0] ?? null;
}

/**
 * Up to `max` milestones of one series, in date order: title won / lost /
 * regained (with the real title fight when there is one between the two
 * snapshots), entry, exits and returns, best place. Only what the data shows.
 */
export function rankMilestones(s: RankSeries, fights: FighterHistoryItem[], max = 4): RankMilestone[] {
  const pts = s.points;
  const first = pts[0];
  const c = champWord(s);
  const where = s.p4p ? " del libra por libra" : "";
  const out: Candidate[] = [];
  const add = (date: string, title: string, detail: string, anchorRank: number, prio: number, belt = false) =>
    out.push({
      date,
      label: shortMonth(date),
      title,
      detail,
      anchor: { date, rank: anchorRank },
      ...(belt ? { belt } : {}),
      prio,
    });
  const place = (p: RankPoint) => (p.champion ? c : `n.º ${p.rank}`);

  if (first.champion) {
    add(
      first.date,
      cap(c),
      s.enteredObserved ? `Entra en el ranking ya como ${c}` : "La primera clasificación que tenemos",
      0,
      s.enteredObserved ? PRIO.entry : PRIO.first,
    );
  } else if (s.enteredObserved) {
    add(first.date, `Entra en el ranking${where}`, `Como n.º ${first.rank}`, first.rank, PRIO.entry);
  } else {
    add(first.date, "Primera clasificación", `N.º ${first.rank}: la más antigua que tenemos`, first.rank, PRIO.first);
  }

  let everChamp = first.champion;
  for (let i = 1; i < pts.length; i++) {
    const q = pts[i - 1];
    const p = pts[i];
    if (p.outSince) {
      add(p.outSince, "Sale del ranking", `Tras ser ${place(q)}`, q.rank, PRIO.move);
      add(p.date, "Vuelve al ranking", p.champion ? `Como ${c}` : `Como n.º ${p.rank}`, p.rank, PRIO.move);
    }
    if (!q.champion && p.champion) {
      const f = titleFight(fights, s, q.date, p.date, "win");
      add(
        p.date,
        everChamp ? "Recupera el título" : "Gana el título",
        f ? `Tras ganar a ${f.opponentName} (${dayMonthYear(f.eventDate!)})` : `Pasa del n.º ${q.rank} a ${c}`,
        0,
        PRIO.title,
        true,
      );
      everChamp = true;
    } else if (q.champion && !p.champion) {
      const f = titleFight(fights, s, q.date, p.date, "loss");
      add(
        p.date,
        "Pierde el título",
        f ? `Cae al n.º ${p.rank} tras perder con ${f.opponentName} (${dayMonthYear(f.eventDate!)})` : `Cae al n.º ${p.rank}`,
        p.rank,
        PRIO.title,
      );
    }
  }

  if (!pts.some((p) => p.champion) && pts.length > 1) {
    const best = Math.min(...pts.map((p) => p.rank));
    const bi = pts.findIndex((p) => p.rank === best);
    if (bi > 0 && best < first.rank) {
      add(pts[bi].date, `Mejor puesto: n.º ${best}`, `Sube desde el n.º ${pts[bi - 1].rank}`, best, PRIO.best);
    }
  }

  if (s.current === false && s.outSince) {
    const last = pts[pts.length - 1];
    add(
      s.outSince,
      "Sale del ranking",
      `Su última clasificación: ${place(last)} (${shortMonth(last.date)})`,
      last.rank,
      PRIO.move,
    );
  }

  const order = new Map(out.map((m, i) => [m, i]));
  return out
    .slice()
    .sort((a, b) => a.prio - b.prio || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, max)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : order.get(a)! - order.get(b)!))
    .map((m) => ({
      date: m.date,
      label: m.label,
      title: m.title,
      detail: m.detail,
      anchor: m.anchor,
      ...(m.belt ? { belt: m.belt } : {}),
    }));
}
