import { describe, expect, it } from "vitest";

import { freshItems, parseRosterParams, rosterApiHref, rosterEntriesToDrop, rosterHref } from "@/lib/roster-view";

// luchadores-a (7-dic-2026): what /fighters and /api/fighters/roster read from
// the URL, and when the page is in its DEFAULT view (the band of champions on
// top and «La plantilla» without them).

describe("parseRosterParams", () => {
  it("sin nada: página 1, relevancia y vista por defecto", () => {
    expect(parseRosterParams({})).toEqual({
      page: 1,
      filters: { q: "", weightClass: "", stance: "", nationality: "", sort: "relevance" },
      filtered: false,
      bandView: true,
    });
  });

  it("acepta URLSearchParams (la ruta de la API) y recorta la búsqueda", () => {
    const parsed = parseRosterParams(new URLSearchParams("q=%20Topuria%20&page=3&sort=wins"));
    expect(parsed.filters.q).toBe("Topuria");
    expect(parsed.page).toBe(3);
    expect(parsed.filters.sort).toBe("wins");
    expect(parsed.filtered).toBe(true);
  });

  it("un orden desconocido es relevancia", () => {
    expect(parseRosterParams({ sort: "x" }).filters.sort).toBe("relevance");
  });

  it("la banda solo sin búsqueda, sin filtros y con el orden por defecto", () => {
    expect(parseRosterParams({ page: "2" }).bandView).toBe(true);
    expect(parseRosterParams({ q: "a" }).bandView).toBe(false);
    expect(parseRosterParams({ weightClass: "Flyweight" }).bandView).toBe(false);
    expect(parseRosterParams({ stance: "Southpaw" }).bandView).toBe(false);
    expect(parseRosterParams({ nationality: "Spain" }).bandView).toBe(false);
    expect(parseRosterParams({ sort: "name" }).bandView).toBe(false);
  });
});

describe("rosterHref / rosterApiHref", () => {
  const base = { q: "", weightClass: "", stance: "", nationality: "", sort: "relevance" as const };

  it("la página 1 sin nada es /fighters a secas", () => {
    expect(rosterHref(base)).toBe("/fighters");
    expect(rosterHref(base, 1)).toBe("/fighters");
    expect(rosterHref(base, 2)).toBe("/fighters?page=2");
  });

  it("mantiene filtros y orden, en el orden de siempre", () => {
    expect(rosterHref({ ...base, nationality: "Spain", stance: "Southpaw", sort: "wins" }, 2)).toBe(
      "/fighters?stance=Southpaw&nationality=Spain&sort=wins&page=2",
    );
  });

  it("la API lleva los mismos parámetros y siempre la página", () => {
    expect(rosterApiHref(base, 2)).toBe("/api/fighters/roster?page=2");
    expect(rosterApiHref({ ...base, q: "silva", sort: "name" }, 3)).toBe("/api/fighters/roster?q=silva&sort=name&page=3");
  });
});

// Codex's review (7-dic-2026): «Cargar 24 más» glues OFFSET pages asked at
// different moments. If the list moved in between (a new champion, new ranks),
// the next page may bring somebody already on screen: React would get two
// cards with the same key and the reader the same fighter twice.
describe("freshItems", () => {
  const item = (id: number) => ({ fighter: { id }, tag: `f${id}` });

  it("deja fuera a quien ya está en pantalla (plantilla o banda)", () => {
    expect(freshItems([item(1), item(2), item(3)], [2, 9]).map((i) => i.fighter.id)).toEqual([1, 3]);
  });

  it("y a quien viene repetido en el mismo lote", () => {
    expect(freshItems([item(4), item(4), item(5)], []).map((i) => i.fighter.id)).toEqual([4, 5]);
  });

  it("sin repetidos devuelve el lote tal cual, en su orden", () => {
    const lote = [item(7), item(6), item(8)];
    expect(freshItems(lote, new Set([1]))).toEqual(lote);
  });
});

// Second review (7-dic-2026): every visit to /fighters keeps its loaded pages in
// sessionStorage under its own key, and nothing ever removed them. A busy tab
// would reach the quota and then every setItem of the site fails.
describe("rosterEntriesToDrop", () => {
  it("se queda con las `keep` más recientes y suelta las demás", () => {
    const entries = [
      { key: "a", at: 3 },
      { key: "b", at: 1 },
      { key: "c", at: 5 },
      { key: "d", at: 2 },
    ];
    expect(rosterEntriesToDrop(entries, 2).sort()).toEqual(["b", "d"]);
  });

  it("las guardadas sin fecha (las de antes de este arreglo) son las primeras en irse", () => {
    const entries = [
      { key: "nueva", at: 10 },
      { key: "vieja", at: 0 },
    ];
    expect(rosterEntriesToDrop(entries, 1)).toEqual(["vieja"]);
  });

  it("si caben todas, no suelta ninguna", () => {
    expect(rosterEntriesToDrop([{ key: "a", at: 1 }], 10)).toEqual([]);
    expect(rosterEntriesToDrop([], 10)).toEqual([]);
  });
});
