import { beforeEach, describe, expect, it, vi } from "vitest";

// u-i6e (1-dic-2026): HOMÓNIMOS REALES. En la base hay dos Bruno Silva que son
// dos personas: 1807 «Bulldog» (peso mosca) y 7007 «Blindado» (peso medio).
// Hasta hoy searchFighters hacía `select distinct on (lower(name))` y el
// buscador global y el de /enfrentamiento enseñaban UNO solo: el otro no se
// podía buscar. Ahora salen los dos, cada uno con su categoría actual, y la
// lista /fighters y la ficha también la llevan.
//
// La técnica es la de las demás *.sql.test.ts: el mock de `sql()` guarda el
// TEXTO de la consulta y contesta como lo haría Postgres.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import {
  currentWeightClassSql,
  homonymWeightClassSql,
} from "@/lib/queries/current-weight-class";
import {
  getFighterDetail,
  getFighterSearchResultById,
  getFighters,
  searchFighters,
} from "@/lib/queries/fighters";

const sqlMock = vi.mocked(sql);

type Fila = Record<string, unknown>;

const BULLDOG = { id: 1807, name: "Bruno Silva", headshot_url: "https://a.espncdn.com/x.png", nationality: "Brazil", homonym_weight_class: "Flyweight" };
const BLINDADO = { id: 7007, name: "Bruno Silva", headshot_url: null, nationality: "Brazil", homonym_weight_class: "Middleweight" };

beforeEach(() => {
  sqlMock.mockReset();
});

describe("homonymWeightClassSql", () => {
  it("solo da categoría si OTRA ficha tiene el mismo nombre sin acentos ni mayúsculas", () => {
    const expr = homonymWeightClassSql("f");
    // Same normalisation as the search itself (f_unaccent + lower): «Ruchała»
    // and «Ruchala» are the same name.
    expect(expr).toContain("lower(f_unaccent(f.name))");
    expect(expr).toMatch(/group by 1\s+having count\(\*\) > 1/);
    // Uncorrelated IN: Postgres builds the set of repeated names ONCE per query
    // (a hashed subplan), not once per row.
    expect(expr).not.toMatch(/hwc_f\.id\s*<>\s*f\.id/);
    // The weight class is THE rule of the whole site, not a copy.
    expect(expr).toContain(currentWeightClassSql("f"));
    expect(expr.trim().startsWith("case when")).toBe(true);
    expect(expr.trim().endsWith("end")).toBe(true);
  });

  it("sin homónimo la expresión vale NULL: el case no tiene else", () => {
    // What the base returns for a name WITHOUT homonym is decided here, not by
    // the mock: a `case when … then … end` with no `else` is NULL when the name
    // is not repeated. Any fallback (an `else` with the weight class, or no
    // `case` at all) would label every fighter of the site.
    const expr = homonymWeightClassSql("f");
    const shell = expr.replace(currentWeightClassSql("f"), "<WC>").replace(/\s+/g, " ").trim();
    expect(shell).toBe(
      "case when lower(f_unaccent(f.name)) in ( select lower(f_unaccent(hwc_f.name)) from fighters hwc_f group by 1 having count(*) > 1 ) then <WC> end",
    );
  });

  it("rechaza un alias que no sea un identificador SQL", () => {
    expect(() => homonymWeightClassSql("f; drop table fighters")).toThrow();
  });
});

describe("searchFighters con homónimos", () => {
  it("devuelve los DOS Bruno Silva, cada uno con su categoría", async () => {
    sqlMock.mockResolvedValueOnce([BULLDOG, BLINDADO] as never);

    const result = await searchFighters("bruno silva", 10);

    const [query] = sqlMock.mock.calls[0] as [string, unknown[]];
    expect(query).not.toMatch(/distinct on/i);
    expect(query).toContain(`${homonymWeightClassSql("f")} as homonym_weight_class`);
    expect(result).toEqual([
      { id: 1807, name: "Bruno Silva", headshotUrl: "https://a.espncdn.com/x.png", nationality: "Brazil", homonymWeightClass: "Flyweight" },
      { id: 7007, name: "Bruno Silva", headshotUrl: null, nationality: "Brazil", homonymWeightClass: "Middleweight" },
    ]);
  });

  it("el escapado del % sigue igual: el comodín tecleado no casa toda la tabla", async () => {
    sqlMock.mockResolvedValueOnce([] as never);

    await searchFighters("100%", 5);

    const [, params] = sqlMock.mock.calls[0] as [string, unknown[]];
    expect(params).toEqual(["%100\\%%", "100%", "100\\%%", 5]);
  });

  it("una búsqueda vacía no toca la base", async () => {
    expect(await searchFighters("   ")).toEqual([]);
    expect(sqlMock).not.toHaveBeenCalled();
  });
});

describe("getFighterSearchResultById", () => {
  it("lleva la categoría del homónimo (el combobox de /enfrentamiento?red=)", async () => {
    sqlMock.mockResolvedValueOnce([BLINDADO] as never);

    const result = await getFighterSearchResultById(7007);

    const [query] = sqlMock.mock.calls[0] as [string, unknown[]];
    expect(query).toContain(`${homonymWeightClassSql("f")} as homonym_weight_class`);
    expect(result).toEqual({ id: 7007, name: "Bruno Silva", headshotUrl: null, nationality: "Brazil", homonymWeightClass: "Middleweight" });
  });
});

function filaLuchador(extra: Fila = {}): Fila {
  return {
    id: 7007,
    name: "Bruno Silva",
    nickname: "Blindado",
    headshot_url: null,
    nationality: "Brazil",
    birth_date: null,
    height_cm: null,
    reach_cm: null,
    stance: "Orthodox",
    weight_grams: null,
    wins: 23,
    losses: 13,
    draws: 0,
    updated_at: null,
    latest_weight_class: "Middleweight",
    homonym_weight_class: "Middleweight",
    ...extra,
  };
}

describe("getFighters (lista /fighters)", () => {
  it("pide la categoría del homónimo y la pasa a la tarjeta", async () => {
    sqlMock.mockImplementation((async (query: string) => {
      if (query.includes("count(*)::text as total")) return [{ total: "1" }];
      if (query.includes("select distinct weight_class")) return [];
      if (query.includes("select distinct stance")) return [];
      if (query.includes("select distinct nationality")) return [];
      return [filaLuchador()];
    }) as never);

    const result = await getFighters({ query: "bruno silva" });

    const listQuery = sqlMock.mock.calls
      .map(([q]) => q as string)
      .find((q) => q.includes("fight_counts"));
    expect(listQuery).toContain(`${homonymWeightClassSql("f")} as homonym_weight_class`);
    expect(result.fighters[0]?.homonymWeightClass).toBe("Middleweight");
  });

  it("sin homónimo la tarjeta recibe null, nunca undefined", async () => {
    sqlMock.mockImplementation((async (query: string) => {
      if (query.includes("count(*)::text as total")) return [{ total: "1" }];
      if (query.includes("select distinct")) return [];
      return [filaLuchador({ id: 6493, name: "Charles Oliveira", homonym_weight_class: null })];
    }) as never);

    const result = await getFighters({});

    expect(result.fighters[0]?.homonymWeightClass).toBeNull();
  });
});

describe("getFighterDetail (ficha: h1 y title)", () => {
  it("la consulta principal pide la categoría del homónimo y el detalle la expone", async () => {
    sqlMock.mockImplementation((async (query: string) => {
      if (query.includes("from fighters f\n    where f.id = $1")) return [filaLuchador()];
      return [];
    }) as never);

    const detail = await getFighterDetail(7007);

    const fighterQuery = sqlMock.mock.calls
      .map(([q]) => q as string)
      .find((q) => q.includes("from fighters f\n    where f.id = $1"));
    expect(fighterQuery).toContain(`${homonymWeightClassSql("f")} as homonym_weight_class`);
    expect(detail?.homonymWeightClass).toBe("Middleweight");
  });
});
