import { beforeEach, describe, expect, it, vi } from "vitest";

// «La clave» of an upcoming bout: the career figures of both corners, through
// the same comparison /enfrentamiento reads, cached apart and degrading to null.
vi.mock("@/lib/queries/fighters.detail", () => ({ getFighterComparisonDetail: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { careerInputOf } from "@/lib/fight-key";
import { getFightKeyCareer } from "@/lib/queries/fight-key-career";
import { getFighterComparisonDetail } from "@/lib/queries/fighters.detail";
import type { FighterComparisonProfile } from "@/lib/types";

const mock = vi.mocked(getFighterComparisonDetail);
beforeEach(() => mock.mockReset());

function profile(id: number, name: string): FighterComparisonProfile {
  return {
    id,
    name,
    wins: 37,
    winsByKo: 10,
    winsBySubmission: 22,
    aggregateStats: {
      sigStrikesLandedPerFight: 26,
      sigStrikeAccuracy: 0.5,
      knockdownsPerFight: 0.2,
      takedownsLandedPerFight: 2.4,
      takedownAccuracy: 0.4,
      submissionAttemptsPerFight: 1,
      controlTimePerFightSeconds: 200,
      totalFightStats: 30,
    },
  } as unknown as FighterComparisonProfile;
}

describe("careerInputOf", () => {
  it("maps the profile to the piece's input", () => {
    expect(careerInputOf(profile(1, "Charles Oliveira"))).toEqual({
      name: "Charles Oliveira",
      wins: 37,
      winsByKo: 10,
      winsBySubmission: 22,
      fights: 30,
      sslPerFight: 26,
      kdPerFight: 0.2,
      tdPerFight: 2.4,
    });
  });
});

describe("getFightKeyCareer", () => {
  it("red is the first id, blue the second", async () => {
    mock.mockResolvedValueOnce({ fighterA: profile(1, "A"), fighterB: profile(2, "B"), directMatchups: [] });
    const r = await getFightKeyCareer(1, 2);
    expect(mock).toHaveBeenCalledWith(1, 2);
    expect(r?.red.name).toBe("A");
    expect(r?.blue.name).toBe("B");
  });
  it("no comparison (a fighter missing): null", async () => {
    mock.mockResolvedValueOnce(null);
    await expect(getFightKeyCareer(1, 2)).resolves.toBeNull();
  });
  it("degrades to null on a failure: the page resolves it next to others", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mock.mockRejectedValueOnce(new Error("pool exhausted"));
    await expect(getFightKeyCareer(1, 2)).resolves.toBeNull();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
