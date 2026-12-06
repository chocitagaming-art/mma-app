import { beforeEach, describe, expect, it, vi } from "vitest";

// «El estelar, en cifras»: what the query asks and how it degrades. Same
// technique as event-form.sql.test.ts: `sql()` mocked, `unstable_cache` as a
// straight pass.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getMainFightFigures, MAIN_FIGHT_FIGURES_SQL } from "@/lib/queries/main-fight-figures";

const sqlMock = vi.mocked(sql);

beforeEach(() => sqlMock.mockReset());

describe("MAIN_FIGHT_FIGURES_SQL", () => {
  it("reads the official record, the LAST live sample and the cards of one fight", () => {
    expect(MAIN_FIGHT_FIGURES_SQL).toContain("from fight_stats s");
    expect(MAIN_FIGHT_FIGURES_SQL).toMatch(/from live_fight_stat_samples x\s+where x\.fight_id = \$1\s+order by x\.sampled_at desc\s+limit 1/);
    expect(MAIN_FIGHT_FIGURES_SQL).toContain("from fight_scorecards c");
  });
  it("never reads live_fight_stats: it is pruned 48 h after the event", () => {
    expect(MAIN_FIGHT_FIGURES_SQL).not.toMatch(/\blive_fight_stats\b/);
  });
});

describe("getMainFightFigures", () => {
  it("maps the row: official rows, the sample's JSON and the cards", async () => {
    sqlMock.mockResolvedValueOnce([
      {
        official: [{ fighter_id: 7090, sig_strikes_landed: 114 }],
        sample: { "7090": { ssl: 114 } },
        cards: [{ judge_name: "Mike Bell", red_score: 48, blue_score: 47 }],
      },
    ] as never);
    const raw = await getMainFightFigures(22315);
    expect(sqlMock).toHaveBeenCalledWith(MAIN_FIGHT_FIGURES_SQL, [22315]);
    expect(raw.official).toEqual([{ fighter_id: 7090, sig_strikes_landed: 114 }]);
    expect(raw.sample).toEqual({ "7090": { ssl: 114 } });
    expect(raw.scorecards).toEqual([{ judgeName: "Mike Bell", redScore: 48, blueScore: 47 }]);
  });

  it("degrades to empty on a failure: the page resolves it in a Promise.all", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    sqlMock.mockRejectedValueOnce(new Error("pool exhausted"));
    await expect(getMainFightFigures(22315)).resolves.toEqual({ official: [], sample: null, scorecards: [] });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("no row (or nulls): empty, not a crash", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    await expect(getMainFightFigures(1)).resolves.toEqual({ official: [], sample: null, scorecards: [] });
    sqlMock.mockResolvedValueOnce([{ official: null, sample: null, cards: null }] as never);
    await expect(getMainFightFigures(1)).resolves.toEqual({ official: [], sample: null, scorecards: [] });
  });
});
