import { beforeEach, describe, expect, it, vi } from "vitest";

// banderas (6-dic): the /fighters «Nacionalidad» filter offers each country once
// (countryOptions), so choosing «Estados Unidos» (value «USA») must bring the
// 1,040 «United States» too. BEFORE: `f.nationality = $n`, «USA» only (338).
// Same technique as homonyms.sql.test.ts: `sql()` answers by the query's text.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFighters } from "@/lib/queries/fighters";

const sqlMock = vi.mocked(sql);
const calls: { query: string; params: unknown[] }[] = [];

beforeEach(() => {
  calls.length = 0;
  sqlMock.mockReset();
  sqlMock.mockImplementation(((query: string, params: unknown[] = []) => {
    calls.push({ query, params });
    if (/select distinct nationality/.test(query)) {
      return Promise.resolve([{ nationality: "Brazil" }, { nationality: "England" }, { nationality: "USA" }, { nationality: "United States" }]);
    }
    return Promise.resolve([]);
  }) as never);
});

describe("getFighters: el filtro de país junta las grafías de la base", () => {
  it("«USA» filters by «USA» and «United States»", async () => {
    await getFighters({ nationality: "USA" });
    const list = calls.find((c) => /from fighters f/.test(c.query) && /f\.nationality = any\(\$\d+::text\[\]\)/.test(c.query));
    expect(list, "the list query does not filter by a list of nationalities").toBeDefined();
    expect(list!.params).toContainEqual(["USA", "United States"]);
  });

  it("England stays England (not the United Kingdom)", async () => {
    await getFighters({ nationality: "England" });
    const list = calls.find((c) => /f\.nationality = any/.test(c.query));
    expect(list!.params).toContainEqual(["England"]);
  });
});
