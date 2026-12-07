import { beforeEach, describe, expect, it, vi } from "vitest";

// luchadores-a (7-dic-2026, option A of the owner): the default /fighters view
// shows the current champions in their own band and «La plantilla» with the
// rest. The list query has to be able to bring ONLY the champions or ALL BUT
// them, in the list AND in the count (the pages are worked out from it).
// Same technique as fighters.list.pais.sql.test.ts: `sql()` answers by text.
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
