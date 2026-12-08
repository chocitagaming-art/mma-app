import { describe, expect, it } from "vitest";

import { fighterRankLabel, fighterRankNote, rankPlate } from "@/lib/fighter-rank";
import type { DivisionRanking, RankingEntry, RankingsResult } from "@/lib/types";

// s22, tanda 4 «cara-a-cara»: the plate «Esquina roja · #9» of the fighter
// page's face-off (final/ficha.html §2). Until 29-nov FaceOffFighter.rank
// existed but nobody filled it, so the mock-up's «· #9» never showed.

function entry(fighterId: number, rankPosition: number, isChampion = false): RankingEntry {
  return {
    rankPosition,
    isChampion,
    rankChange: null,
    fighterId,
    fighterName: `F${fighterId}`,
    headshotUrl: null,
    nationality: null,
    nickname: null,
    wins: null,
    losses: null,
    draws: null,
  };
}

function division(slug: string, champion: RankingEntry | null, ranked: RankingEntry[]): DivisionRanking {
  return { division: slug, label: slug, champion, ranked };
}

const RANKINGS: RankingsResult = {
  snapshotDate: "2026-11-25",
  divisions: [
    division("mens_pound_for_pound", null, [entry(1, 3)]),
    division("middleweight", entry(1, 0, true), [entry(2, 9), entry(3, 14)]),
    division("light_heavyweight", null, [entry(2, 12)]),
    division("womens_strawweight", null, [entry(4, 5)]),
  ],
};

describe("fighterRankLabel", () => {
  it("«C» for a champion and «#N» for a ranked fighter, never the pound-for-pound place", () => {
    expect(fighterRankLabel(RANKINGS, 1, "Middleweight")).toBe("C");
    expect(fighterRankLabel(RANKINGS, 3, "Middleweight")).toBe("#14");
  });

  it("the division of the bout wins over his other divisions", () => {
    expect(fighterRankLabel(RANKINGS, 2, "Middleweight")).toBe("#9");
    expect(fighterRankLabel(RANKINGS, 2, "Light Heavyweight")).toBe("#12");
    expect(fighterRankLabel(RANKINGS, 4, "Women's Strawweight")).toBe("#5");
  });

  it("without a matching division, his first divisional rank (catchweight bouts)", () => {
    expect(fighterRankLabel(RANKINGS, 2, "Catch Weight")).toBe("#9");
    expect(fighterRankLabel(RANKINGS, 2, null)).toBe("#9");
  });

  it("nothing for an unranked fighter, a TBD rival or empty rankings", () => {
    expect(fighterRankLabel(RANKINGS, 99, "Middleweight")).toBeNull();
    expect(fighterRankLabel(RANKINGS, null, "Middleweight")).toBeNull();
    expect(fighterRankLabel({ snapshotDate: null, divisions: [] }, 1, "Middleweight")).toBeNull();
  });
});

describe("rankPlate (a stored rank number → the same plate)", () => {
  it("0 is the champion «C», N is «#N», none is null", () => {
    expect(rankPlate(0)).toBe("C");
    expect(rankPlate(9)).toBe("#9");
    expect(rankPlate(null)).toBeNull();
    expect(rankPlate(undefined)).toBeNull();
  });
});

// Mock-up A of the fight page (8-dic-2026): the rank in words after the record,
// «Brasil · 37-11-0 · N.º 3 ligero», with the division it belongs to (Lopes,
// up from featherweight: «N.º 2 pluma»).
describe("fighterRankNote", () => {
  it("«N.º N <división>» for a ranked fighter, in the division where he is ranked", () => {
    expect(fighterRankNote(RANKINGS, 3, "Middleweight")).toBe("N.º 14 medio");
    expect(fighterRankNote(RANKINGS, 2, "Light Heavyweight")).toBe("N.º 12 semipesado");
    expect(fighterRankNote(RANKINGS, 2, "Catch Weight")).toBe("N.º 9 medio");
  });

  it("«Campeón del peso …» for a champion", () => {
    expect(fighterRankNote(RANKINGS, 1, "Middleweight")).toBe("Campeón del peso medio");
  });

  it("nothing for an unranked fighter, a TBD rival or empty rankings", () => {
    expect(fighterRankNote(RANKINGS, 99, "Middleweight")).toBeNull();
    expect(fighterRankNote(RANKINGS, null, "Middleweight")).toBeNull();
    expect(fighterRankNote({ snapshotDate: null, divisions: [] }, 1, "Middleweight")).toBeNull();
  });
});
