import { describe, expect, it } from "vitest";

import { countChampions, rosterRankings } from "@/lib/roster-rankings";
import type { DivisionRanking, RankingEntry } from "@/lib/types";

const e = (fighterId: number | null, rankPosition: number): RankingEntry => ({
  rankPosition,
  isChampion: false,
  rankChange: null,
  fighterId,
  fighterName: "x",
  headshotUrl: null,
  nationality: null,
  nickname: null,
  wins: null,
  losses: null,
  draws: null,
});
const d = (division: string, label: string, champion: RankingEntry | null, ranked: RankingEntry[]): DivisionRanking => ({
  division,
  label,
  champion,
  ranked,
});

describe("rosterRankings", () => {
  it("keeps each fighter's best weight-class position, short label, and ignores P4P and unlinked rows", () => {
    const map = rosterRankings([
      d("mens_pound_for_pound", "Libra por libra", null, [e(7, 1)]),
      d("lightweight", "Peso Ligero", e(1, 1), [e(7, 9), e(null, 2)]),
      d("welterweight", "Peso Wélter", null, [e(7, 4)]),
      d("womens_flyweight", "Peso Mosca (F)", null, [e(8, 3)]),
    ]);
    expect(map.get(7)).toEqual({ rank: 4, division: "Wélter" });
    expect(map.get(8)).toEqual({ rank: 3, division: "Mosca (F)" });
    expect(map.has(1)).toBe(false); // the champion has the gold plate instead
    expect(map.size).toBe(2);
  });
});

describe("countChampions", () => {
  it("counts each belt holder once and only in weight classes", () => {
    expect(
      countChampions([
        d("mens_pound_for_pound", "Libra por libra", e(9, 1), []),
        d("lightweight", "Peso Ligero", e(1, 1), []),
        d("welterweight", "Peso Wélter", e(1, 1), []),
        d("flyweight", "Peso Mosca", e(2, 1), []),
        d("heavyweight", "Peso Pesado", null, []),
      ]),
    ).toBe(2);
  });
});

// luchadores-a (7-dic-2026): the champion's gold plate says the division too
// («Campeón · Medio»), like the grey one says «#1 · Gallo».
describe("rosterTitles", () => {
  it("the short label of each champion's division, P4P ignored, a double champion keeps the first", async () => {
    const { rosterTitles } = await import("@/lib/roster-rankings");
    const map = rosterTitles([
      d("mens_pound_for_pound", "Libra por libra", e(9, 1), []),
      d("lightweight", "Peso Ligero", e(1, 1), []),
      d("welterweight", "Peso Wélter", e(1, 1), []),
      d("womens_flyweight", "Peso Mosca (F)", e(3, 1), []),
      d("heavyweight", "Peso Pesado", null, []),
      d("flyweight", "Peso Mosca", e(null, 1), []),
    ]);
    expect([...map.entries()]).toEqual([
      [1, "Ligero"],
      [3, "Mosca (F)"],
    ]);
  });
});
