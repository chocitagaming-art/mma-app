// The /clasificacion headlines (Retransmisión, s22): each one states a fact
// read from the rankings, never a label (DESIGN.md, «titular»). Pure, so the
// page renders them on the server and the rules are unit-tested here.
//
// A headline is its pieces (lib/headline-segs.ts: text, and the figures that go
// in <b> with their tone, «entonación» B), plus the lede under it (<small>),
// whose figures go in bold too.

import { joinSegs, type HeadSeg } from "@/lib/headline-segs";
import { divisionGroup, divisionJump } from "@/lib/ranking-jumps";
import { formatRecord } from "@/lib/format";
import type { DivisionRanking, RankingEntry } from "@/lib/types";

export type RankingHeadline = { segs: HeadSeg[]; lede: HeadSeg[] | null };

// rankChange: +N up, -N down, null/0 same, >= 900 new (lib/types.ts).
export const NEW_ENTRY = 900;

// «wélter», «paja femenino»: how a division reads inside a sentence.
export function divisionInSentence(division: DivisionRanking): string {
  const short = divisionJump(division.division, division.label).short;
  return short.replace(/\s*\(F\)$/, " femenino").toLowerCase();
}

// «W-L-D», or null for a fighter without a record (shared with the cards,
// ranking-division-card.tsx).
export function recordOf(entry: RankingEntry): string | null {
  return entry.wins != null ? formatRecord(entry.wins, entry.losses ?? 0, entry.draws ?? 0) : null;
}

// clas-2: the record inside a sentence, in one piece. Chromium breaks a line
// after a hyphen, and the lede said «(12-» at the end of one and «0-0)» on the
// next. Word joiners (U+2060) draw nothing and keep the hyphen the cards have
// (a U+2011 would come from another font).
function recordInSentence(entry: RankingEntry): string | null {
  return recordOf(entry)?.replaceAll("-", "\u2060-\u2060") ?? null;
}

// «A», «A y B», «A, B y C».
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

function lastName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? name;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

type Placed = { entry: RankingEntry; rank: number; division: DivisionRanking };

/** The page's headline: the biggest climb of the last update, with the whole movement in the lede. */
export function movementHeadline(divisions: DivisionRanking[]): RankingHeadline | null {
  return movement(divisions, false);
}

/**
 * [dat-1] The same for the «Meta» ranking (/clasificacion, «Periodistas | Meta»):
 * «del Meta» in the lede; a newcomer straight into a place at least as high as
 * the biggest climb reaches is the headline («Lopes entra directo al #1 del
 * ligero», 12-dic); and when the headline's fighter is in another division of
 * the same ranking, the lede says where («Lopes sigue, además, #2 del pluma»).
 * The journalists' headline (movementHeadline) does not change.
 */
export function metaMovementHeadline(divisions: DivisionRanking[]): RankingHeadline | null {
  return movement(divisions, true);
}

function sameFighter(a: RankingEntry, b: RankingEntry): boolean {
  return a.fighterId != null && b.fighterId != null ? a.fighterId === b.fighterId : a.fighterName === b.fighterName;
}

// «Lopes sigue, además, #2 del pluma.»: the headline's fighter in another
// division of the page, or nothing.
function alsoIn(weightClasses: DivisionRanking[], top: Placed): HeadSeg[] {
  for (const division of weightClasses) {
    if (division === top.division) continue;
    const index = division.ranked.findIndex((entry) => sameFighter(entry, top.entry));
    if (index < 0) continue;
    const isNew = (division.ranked[index].rankChange ?? 0) >= NEW_ENTRY;
    return [
      ` ${lastName(top.entry.fighterName)} ${isNew ? "entra, además, al" : "sigue, además,"} `,
      { b: `#${index + 1}` },
      ` del ${divisionInSentence(division)}.`,
    ];
  }
  return [];
}

function movement(divisions: DivisionRanking[], meta: boolean): RankingHeadline | null {
  const weightClasses = divisions.filter((d) => divisionGroup(d.division) !== "p4p");
  if (weightClasses.length === 0) return null;
  const update = meta ? "la última actualización del Meta" : "la última actualización";
  let best: Placed | null = null;
  // The newcomer who lands highest (ties: the first in page order).
  let newcomer: Placed | null = null;
  let ups = 0;
  let downs = 0;
  const news: string[] = [];
  for (const division of weightClasses) {
    division.ranked.forEach((entry, index) => {
      const change = entry.rankChange ?? 0;
      if (change >= NEW_ENTRY) {
        news.push(entry.fighterName);
        if (!newcomer || index + 1 < newcomer.rank) newcomer = { entry, rank: index + 1, division };
      } else if (change > 0) {
        ups += 1;
        // Ties: the first in page order (the lighter division, the higher rank).
        if (!best || change > (best.entry.rankChange ?? 0)) best = { entry, rank: index + 1, division };
      } else if (change < 0) downs += 1;
    });
  }
  const total = weightClasses.length;
  const climb = best as Placed | null;
  const arrival = meta ? (newcomer as Placed | null) : null;
  const headlineNew = arrival != null && (climb == null || arrival.rank <= climb.rank);
  if (!climb && !headlineNew) {
    return {
      segs: [{ b: String(total) }, ` ${plural(total, "división", "divisiones")}, sin cambios en ${update}`],
      lede: news.length > 0 ? [`Solo ${plural(news.length, "entra", "entran")} en el top 15 ${joinNames(news)}.`] : null,
    };
  }
  const parts: HeadSeg[][] = [
    [{ b: String(ups) }, ` ${plural(ups, "sube", "suben")}`],
    [{ b: String(downs) }, ` ${plural(downs, "baja", "bajan")}`],
  ];
  if (news.length > 0) {
    const names = news.length <= 3 ? ` (${joinNames(news.map(lastName))})` : "";
    parts.push([{ b: String(news.length) }, ` ${plural(news.length, "entra", "entran")} en el top 15${names}`]);
  }
  const top = (headlineNew ? arrival : climb) as Placed;
  const lede: HeadSeg[] = [`En ${update}, `, ...joinSegs(parts), "."];
  if (meta) lede.push(...alsoIn(weightClasses, top));
  if (headlineNew) {
    return {
      segs: [
        `${lastName(top.entry.fighterName)} entra directo al `,
        { b: `#${top.rank}` },
        ` del ${divisionInSentence(top.division)}`,
      ],
      lede,
    };
  }
  const change = top.entry.rankChange ?? 0;
  // Two key figures, as in the mock-up: the climb and the place it reaches.
  return {
    segs: [
      `${lastName(top.entry.fighterName)} sube `,
      { b: String(change) },
      ` ${plural(change, "puesto", "puestos")}, hasta el `,
      { b: `#${top.rank}` },
      ` del ${divisionInSentence(top.division)}`,
    ],
    lede,
  };
}

// [dat-1] The notice in the heading of /clasificacion in «Periodistas» (owner,
// 15-dic: he fears nobody presses the switch): a #1 of the Meta who is not the
// journalists' #1 of that division. Several: the most striking one, then «y N
// más». Most striking: a newcomer straight into the #1; otherwise the heavier
// division; otherwise the first on the page (the Meta's order).
export type MetaNotice = {
  fighterName: string;
  /** The division's slug. */
  division: string;
  /** «ligero», «mosca femenino». */
  inSentence: string;
  /** The card's id in the Meta (#meta-<anchor>). */
  anchor: string;
  isNew: boolean;
  /** How many other divisions have a different #1. */
  others: number;
};

// The weight limit in pounds, for «the heavier division». A division not here
// weighs 0: it only wins as the first on the page.
const WEIGHT_LB: Record<string, number> = {
  flyweight: 125,
  bantamweight: 135,
  featherweight: 145,
  lightweight: 155,
  welterweight: 170,
  middleweight: 185,
  light_heavyweight: 205,
  heavyweight: 265,
  womens_strawweight: 115,
  womens_flyweight: 125,
  womens_bantamweight: 135,
  womens_featherweight: 145,
};

function numberOne(division: DivisionRanking): RankingEntry | undefined {
  return division.ranked.find((entry) => entry.rankPosition === 1 && !entry.isChampion);
}

export function metaNumberOneNotice(media: DivisionRanking[], meta: DivisionRanking[]): MetaNotice | null {
  const found: { division: DivisionRanking; entry: RankingEntry; isNew: boolean; weight: number }[] = [];
  for (const division of meta) {
    if (divisionGroup(division.division) === "p4p") continue;
    // The #1 by its position, never the list's first: a snapshot that lacks the
    // #1 (it starts at the #2) would announce its #2 as «ya es nº1» (Codex,
    // 15-dic). The champion (0) is not in `ranked`, and is not a #1 here.
    const first = numberOne(division);
    // The journalists' same #1: without it (no division, an empty list, a
    // list without its #1) there is nothing to compare, so no news.
    const theirs = media.find((d) => d.division === division.division);
    const theirFirst = theirs ? numberOne(theirs) : undefined;
    if (!first || !theirFirst) continue;
    if (sameFighter(first, theirFirst)) continue;
    found.push({
      division,
      entry: first,
      isNew: (first.rankChange ?? 0) >= NEW_ENTRY,
      weight: WEIGHT_LB[division.division] ?? 0,
    });
  }
  if (found.length === 0) return null;
  // Stable sort: equal ones keep the page's order.
  const [top] = [...found].sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.weight - a.weight);
  return {
    fighterName: top.entry.fighterName,
    division: top.division.division,
    inSentence: divisionInSentence(top.division),
    anchor: divisionJump(top.division.division, top.division.label).anchor,
    isNew: top.isNew,
    others: found.length - 1,
  };
}

/** Every current champion's fighter id, with the division they hold. */
export function championsById(divisions: DivisionRanking[]): Map<number, DivisionRanking> {
  const map = new Map<number, DivisionRanking>();
  for (const division of divisions) {
    const id = division.champion?.fighterId;
    if (id != null && divisionGroup(division.division) !== "p4p") map.set(id, division);
  }
  return map;
}

// Pound for pound: the division each fighter is ranked in (champion or top
// 15), by fighter id, so a row without a belt says «Ligero» on a dim plate
// (final/v2/clasificacion-medio-cuerpo.html). A fighter listed in two
// divisions keeps the one where he stands higher (the champion counts as 0).
export function rankedDivisionById(divisions: DivisionRanking[]): Map<number, DivisionRanking> {
  const map = new Map<number, { division: DivisionRanking; rank: number }>();
  for (const division of divisions) {
    if (divisionGroup(division.division) === "p4p") continue;
    const entries = [
      ...(division.champion ? [{ entry: division.champion, rank: 0 }] : []),
      ...division.ranked.map((entry) => ({ entry, rank: entry.rankPosition })),
    ];
    for (const { entry, rank } of entries) {
      const id = entry.fighterId;
      if (id == null) continue;
      const held = map.get(id);
      if (!held || rank < held.rank) map.set(id, { division, rank });
    }
  }
  return new Map([...map].map(([id, { division }]) => [id, division]));
}

// The belt run from #1 (final/clasificacion.html: «5 de los 6 primeros llevan
// cinturón · La excepción: Topuria»): the longest top of the list with at most
// one fighter without a belt, cut back to its last belt holder. Null when that
// top holds fewer than two belts: there is no run to tell.
function beltRun(ranked: RankingEntry[], holds: (e: RankingEntry) => boolean) {
  let end = 0;
  let exception: RankingEntry | null = null;
  for (const entry of ranked) {
    if (!holds(entry)) {
      if (exception) break;
      exception = entry;
    }
    end += 1;
  }
  // A non-champion at the end of the run is not inside it.
  if (exception && ranked[end - 1] === exception) {
    end -= 1;
    exception = null;
  }
  const belts = exception ? end - 1 : end;
  return belts >= 2 ? { size: end, belts, exception } : null;
}

/** The pound-for-pound band: the belt run from the men's #1, or the belts in the whole top 15. */
export function poundForPoundHeadline(
  men: DivisionRanking | undefined,
  women: DivisionRanking | undefined,
  champions: Map<number, DivisionRanking>,
): RankingHeadline | null {
  const lead = men ?? women;
  if (!lead || lead.ranked.length === 0) return null;
  const holds = (e: RankingEntry) => e.fighterId != null && champions.has(e.fighterId);
  const run = beltRun(lead.ranked, holds);
  const sentences: string[] = [];
  if (run?.exception) {
    sentences.push(`La excepción: ${lastName(run.exception.fighterName)}.`);
  } else {
    const first = lead.ranked[0];
    const firstRecord = recordInSentence(first);
    sentences.push(`El número 1 es ${first.fighterName}${firstRecord ? `, con ${firstRecord}` : ""}.`);
  }
  const queen = men && women ? women.ranked[0] : undefined;
  if (queen) {
    const r = recordInSentence(queen);
    sentences.push(`En el femenino manda ${queen.fighterName}${r ? `, con ${r}` : ""}.`);
  }
  const lede = [sentences.join(" ")];
  // Belts: the figure in gold; the size of the list only frames it (plain ink).
  if (run && run.exception) {
    return {
      segs: [{ b: String(run.belts), tone: "belt" }, " de los ", { b: String(run.size), tone: "plain" }, " primeros llevan cinturón"],
      lede,
    };
  }
  if (run && run.size < lead.ranked.length) {
    return { segs: ["Los ", { b: String(run.size), tone: "belt" }, " primeros llevan cinturón"], lede };
  }
  const belts = lead.ranked.filter(holds).length;
  return {
    segs: [
      { b: String(belts), tone: "belt" },
      " de los ",
      { b: String(lead.ranked.length), tone: "plain" },
      ` ${plural(belts, "lleva", "llevan")} cinturón`,
    ],
    lede,
  };
}

/** A group of weight classes: the contenders still unbeaten (no losses, at least one win). */
export function unbeatenHeadline(divisions: DivisionRanking[], female: boolean): RankingHeadline | null {
  const unbeaten: string[] = [];
  for (const division of divisions) {
    division.ranked.forEach((entry, index) => {
      if (entry.losses === 0 && (entry.wins ?? 0) > 0) {
        unbeaten.push(`${entry.fighterName} (${recordInSentence(entry)}, #${index + 1} del ${divisionInSentence(division)})`);
      }
    });
  }
  if (unbeaten.length === 0) return null;
  const n = unbeaten.length;
  const word = female ? plural(n, "invicta", "invictas") : plural(n, "invicto", "invictos");
  return {
    segs: [{ b: String(n) }, ` ${plural(n, "aspirante sigue", "aspirantes siguen")} ${word}`],
    lede: n <= 4 ? [`${joinNames(unbeaten)}.`] : null,
  };
}
