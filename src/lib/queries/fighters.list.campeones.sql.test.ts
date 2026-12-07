import { beforeEach, describe, expect, it, vi } from "vitest";

// luchadores-a (7-dic-2026, option A of the owner): the default /fighters view
// shows the current champions in their own band and «La plantilla» with the
// rest. The list query has to be able to bring ONLY the champions or ALL BUT
// them, in the list AND in the count (the pages are worked out from it).
// Same technique as fighters.list.pais.sql.test.ts: `sql()` answers by text.
// ⚠️ This only checks the SHAPE of the query (Codex's review, 7-dic-2026): an
// `exists` that stopped looking at the outer fighter would still pass here.
// That the base really splits them is checked against the real base, read
// only, in e2e/luchadores-mas.spec.ts («Codex 8»): it goes red with the
// predicate uncorrelated and with `exclude` not negated (both tried).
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
    if (/count\(\*\)::text as total/.test(query)) return Promise.resolve([{ total: "2893" }]);
    return Promise.resolve([]);
  }) as never);
});

const countQuery = () => calls.find((c) => /count\(\*\)::text as total/.test(c.query))!.query;
const listQuery = () => calls.find((c) => /order by/.test(c.query) && /limit \$/.test(c.query))!.query;
const flat = (s: string) => s.replace(/\s+/g, " ");

describe("getFighters: campeones aparte", () => {
  it("champions: 'exclude' quita a los campeones de la lista y del total", async () => {
    const result = await getFighters({ champions: "exclude", pageSize: 24 });
    expect(flat(countQuery())).toMatch(/where not exists \( select 1 from rankings cch_r/);
    expect(flat(listQuery())).toMatch(/where not exists \( select 1 from rankings cch_r/);
    expect(result.total).toBe(2893);
    expect(result.totalPages).toBe(121);
  });

  it("champions: 'only' trae solo a los campeones", async () => {
    await getFighters({ champions: "only", pageSize: 24 });
    expect(flat(countQuery())).toMatch(/where exists \( select 1 from rankings cch_r/);
    expect(flat(listQuery())).toMatch(/where exists \( select 1 from rankings cch_r/);
  });

  it("sin la opción, la consulta no filtra por cinturón (como hasta hoy)", async () => {
    await getFighters({ pageSize: 24 });
    expect(countQuery()).not.toMatch(/cch_r/);
    expect(flat(listQuery())).not.toMatch(/where (not )?exists \( select 1 from rankings cch_r/);
  });

  it("se combina con los demás filtros", async () => {
    await getFighters({ champions: "exclude", stance: "Southpaw", pageSize: 24 });
    expect(flat(countQuery())).toMatch(/where f\.stance = \$1 and not exists \( select 1 from rankings cch_r/);
  });
});

// Review of luchadores-a (7-dic-2026): «Cargar 24 más» glues page after page
// with OFFSET, so the order must be TOTAL. Two Bruno Silva (ids 7007 and 1807)
// tie on the name; without a final unique key Postgres may swap them between
// two queries and one would come twice and the other never.
describe("getFighters: orden total para «Cargar más»", () => {
  it.each(["relevance", "wins", "losses", "name"] as const)(
    "sort=%s termina en f.id asc (desempate único)",
    async (sort) => {
      await getFighters({ sort, pageSize: 24 });
      expect(flat(listQuery())).toMatch(/order by [^;]*, f\.id asc limit \$/);
    },
  );
});
