import { describe, expect, it } from "vitest";

import { parseRosterParams, rosterApiHref, rosterHref } from "@/lib/roster-view";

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
