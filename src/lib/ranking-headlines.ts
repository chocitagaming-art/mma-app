// The /clasificacion headlines (Retransmisión, s22): each one states a fact
// read from the rankings, never a label (DESIGN.md, «titular»). Pure, so the
// page renders them on the server and the rules are unit-tested here.
//
// A headline is three pieces: the text before the figure, the figure (in <b>)
// and the text after it, plus the lede under it (<small>).

import { divisionGroup, divisionJump } from "@/lib/ranking-jumps";
import { formatRecord } from "@/lib/format";
import type { DivisionRanking, RankingEntry } from "@/lib/types";

export type RankingHeadline = { before: string; figure: string; after: string; lede: string | null };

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

/** The page's headline: the biggest climb of the last update, with the whole movement in the lede. */
export function movementHeadline(divisions: DivisionRanking[]): RankingHeadline | null {
  const weightClasses = divisions.filter((d) => divisionGroup(d.division) !== "p4p");
  if (weightClasses.length === 0) return null;
  let best: { entry: RankingEntry; rank: number; division: DivisionRanking } | null = null;
  let ups = 0;
  let downs = 0;
  const news: string[] = [];
  for (const division of weightClasses) {
    division.ranked.forEach((entry, index) => {
      const change = entry.rankChange ?? 0;
      if (change >= NEW_ENTRY) news.push(entry.fighterName);
      else if (change > 0) {
        ups += 1;
        // Ties: the first in page order (the lighter division, the higher rank).
        if (!best || change > (best.entry.rankChange ?? 0)) best = { entry, rank: index + 1, division };
      } else if (change < 0) downs += 1;
    });
  }
  const total = weightClasses.length;
  if (!best) {
    return {
      before: "",
      figure: String(total),
      after: ` ${plural(total, "división", "divisiones")}, sin cambios en la última actualización`,
      lede: news.length > 0 ? `Solo ${plural(news.length, "entra", "entran")} en el top 15 ${joinNames(news)}.` : null,
    };
  }
  const top = best as { entry: RankingEntry; rank: number; division: DivisionRanking };
  const change = top.entry.rankChange ?? 0;
  const parts = [`${ups} ${plural(ups, "sube", "suben")}`, `${downs} ${plural(downs, "baja", "bajan")}`];
  if (news.length > 0) {
    const names = news.length <= 3 ? ` (${joinNames(news.map(lastName))})` : "";
    parts.push(`${news.length} ${plural(news.length, "entra", "entran")} en el top 15${names}`);
  }
  const lede = `En la última actualización, ${joinNames(parts)}`;
  return {
    before: `${lastName(top.entry.fighterName)} sube `,
    figure: String(change),
    after: ` ${plural(change, "puesto", "puestos")}, hasta el #${top.rank} del ${divisionInSentence(top.division)}`,
    lede: `${lede}.`,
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
    const firstRecord = recordOf(first);
    sentences.push(`El número 1 es ${first.fighterName}${firstRecord ? `, con ${firstRecord}` : ""}.`);
  }
  const queen = men && women ? women.ranked[0] : undefined;
  if (queen) {
    const r = recordOf(queen);
    sentences.push(`En el femenino manda ${queen.fighterName}${r ? `, con ${r}` : ""}.`);
  }
  const lede = sentences.join(" ");
  if (run && run.exception) {
    return { before: "", figure: String(run.belts), after: ` de los ${run.size} primeros llevan cinturón`, lede };
  }
  if (run && run.size < lead.ranked.length) {
    return { before: "Los ", figure: String(run.size), after: " primeros llevan cinturón", lede };
  }
  const belts = lead.ranked.filter(holds).length;
  return {
    before: "",
    figure: String(belts),
    after: ` de los ${lead.ranked.length} ${plural(belts, "lleva", "llevan")} cinturón`,
    lede,
  };
}

/** A group of weight classes: the contenders still unbeaten (no losses, at least one win). */
export function unbeatenHeadline(divisions: DivisionRanking[], female: boolean): RankingHeadline | null {
  const unbeaten: string[] = [];
  for (const division of divisions) {
    division.ranked.forEach((entry, index) => {
      if (entry.losses === 0 && (entry.wins ?? 0) > 0) {
        unbeaten.push(`${entry.fighterName} (${recordOf(entry)}, #${index + 1} del ${divisionInSentence(division)})`);
      }
    });
  }
  if (unbeaten.length === 0) return null;
  const n = unbeaten.length;
  const word = female ? plural(n, "invicta", "invictas") : plural(n, "invicto", "invictos");
  return {
    before: "",
    figure: String(n),
    after: ` ${plural(n, "aspirante sigue", "aspirantes siguen")} ${word}`,
    lede: n <= 4 ? `${joinNames(unbeaten)}.` : null,
  };
}
