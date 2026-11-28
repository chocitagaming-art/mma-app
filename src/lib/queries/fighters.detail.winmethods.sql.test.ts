import { beforeEach, describe, expect, it, vi } from "vitest";

// i7 (B603) — «Victorias por método» never counted a decision.
//
// The chart's SQL put a win in «Decisión» only when its method held the WORD
// «decision», and the database writes «U-DEC» (3,220 wins), «S-DEC» (821) and
// «M-DEC» (66): every one of them fell into «Otro», on 1,438 pages. Now the
// query hands over the method of each win and countWinMethods (the same rule as
// isDecisionMethod and classifyFinish) buckets them.
//
// ⚠️ RED WITH THE OLD CODE: the old query aggregated in SQL, so the mock below
// (which answers with the methods, the way the new query asks for them) left
// every bucket at 0.
//
// Same technique as espn-history.sql.test.ts: `sql()` answers by the TEXT of
// the query.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFighterDetail } from "@/lib/queries/fighters";

const sqlMock = vi.mocked(sql);

const FIGHTER = 6493;
const WIN_METHODS = ["U-DEC", "S-DEC", "M-DEC", "KO/TKO - Punch", "SUB - Heel Hook", "SUB - Rear Naked Choke", "DQ"];

const isFighterQuery = (query: string) => /from fighters f\s+where f\.id = \$1/.test(query);
const isWinMethodQuery = (query: string) => /fi\.winner_id = \$1/.test(query) && /\bmethod\b/.test(query);

beforeEach(() => {
  sqlMock.mockReset();
  sqlMock.mockImplementation(((query: string) => {
    if (isFighterQuery(query)) {
      return Promise.resolve([{ id: FIGHTER, name: "Charles Oliveira", wins: 37, losses: 11, draws: 0, ufc_fight_count: "0" }]);
    }
    if (isWinMethodQuery(query)) {
      return Promise.resolve(WIN_METHODS.map((method) => ({ method })));
    }
    return Promise.resolve([]);
  }) as never);
});

describe("getFighterDetail → winMethods", () => {
  it("U-DEC, S-DEC and M-DEC are decisions, SUB - Heel Hook a submission, DQ «Otro»", async () => {
    const detail = await getFighterDetail(FIGHTER);
    expect(detail?.winMethods).toEqual({ koTko: 1, submission: 2, decision: 3, other: 1, total: 7 });
  });

  it("the query asks for the method of each win of THIS fighter, nothing aggregated in SQL", async () => {
    await getFighterDetail(FIGHTER);
    const query = sqlMock.mock.calls.map(([text]) => String(text)).find(isWinMethodQuery);
    expect(query, "no win-method query reached the database").toBeDefined();
    expect(query).not.toMatch(/decision/i);
  });
});
