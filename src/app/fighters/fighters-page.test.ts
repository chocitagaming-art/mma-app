import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { FighterCardData, FighterListResult, RankingsResult } from "@/lib/types";

// /fighters in the Retransmisión design (s22, final/luchadores.html). The page
// against the real base is measured in e2e/luchadores.spec.ts and filtros.spec.ts;
// here, with a made-up roster: the one h1, the headline from the data (belts, or
// how many match the filters), the chips, «Restablecer filtros» only with
// something to reset, the plates (gold champion, grey «#2 · Mosca»), the pages
// and the empty state with its one red button.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/fighters",
}));

const data: { list: FighterListResult; rankings: RankingsResult } = {
  list: { fighters: [], total: 0, page: 1, pageSize: 24, totalPages: 1, filterOptions: { weightClasses: [], stances: [], nationalities: [] } },
  rankings: { snapshotDate: null, divisions: [] },
};
const asked: unknown[] = [];
vi.mock("@/lib/queries/fighters", () => ({
  getFighters: async (filters: unknown) => {
    asked.push(filters);
    return data.list;
  },
}));
vi.mock("@/lib/queries/rankings", () => ({ getRankings: async () => data.rankings }));

const { default: FightersPage } = await import("@/app/fighters/page");
const { default: FightersLoading } = await import("@/app/fighters/loading");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function fighter(id: number, name: string, extra: Partial<FighterCardData> = {}): FighterCardData {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: "Brazil",
    birthDate: null,
    heightCm: null,
    reachCm: null,
    stance: "Orthodox",
    weightGrams: null,
    wins: 10,
    losses: 2,
    draws: 0,
    updatedAt: null,
    fightCount: 12,
    ufcFightCount: null,
    latestWeightClass: "Flyweight",
    isChampion: false,
    ...extra,
  };
}

function entry(fighterId: number, rankPosition: number) {
  return {
    rankPosition,
    isChampion: false,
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

const RANKINGS: RankingsResult = {
  snapshotDate: "2026-11-25",
  divisions: [
    // P4P never gives the plate: #1 there is not «#1 · Libra por libra».
    { division: "mens_pound_for_pound", label: "Libra por libra", champion: null, ranked: [entry(2, 1)] },
    { division: "flyweight", label: "Peso Mosca", champion: { ...entry(1, 1), isChampion: true }, ranked: [entry(2, 2)] },
    { division: "womens_flyweight", label: "Peso Mosca (F)", champion: { ...entry(3, 1), isChampion: true }, ranked: [] },
  ],
};

async function render(params: Record<string, string>, list: Partial<FighterListResult>, rankings = RANKINGS) {
  data.list = { ...data.list, ...list };
  data.rankings = rankings;
  return renderToStaticMarkup(await FightersPage({ searchParams: Promise.resolve(params) }));
}

describe("/fighters", () => {
  it("sin filtros: un h1, «N de TOTAL llevan cinturón», las placas, 24 por página y sin «Restablecer»", async () => {
    const html = await render(
      {},
      {
        fighters: [
          fighter(1, "Joshua Van", { isChampion: true, nickname: "The Fearless" }),
          fighter(2, "Manel Kape"),
          fighter(4, "Sin Ranking"),
        ],
        total: 2904,
        totalPages: 121,
      },
    );
    const t = texto(html);
    expect(asked.at(-1)).toMatchObject({ page: 1, pageSize: 24 });
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 class="rotulo__t" id="h1">Luchadores<\/h1>/);
    expect(t).toContain("2 de 2.904 llevan cinturón");
    expect(t).toContain("Mostrando 3 de 2.904 luchadores");
    expect(html).toContain('href="/salon-de-la-fama"');
    expect(t).not.toContain("Restablecer filtros");
    expect(html).not.toContain('class="chips"');
    // Gold plate for the champion (and first in his description), grey for the
    // ranked one, an empty spacer for the rest.
    expect(html).toContain('data-champion="true"');
    // banderas review (6-dic): the country (under the name) is part of the description too
    expect(html).toMatch(/aria-describedby="roster-card-1-tag roster-card-1-nickname roster-card-1-country roster-card-1-details"/);
    expect(t).toContain("Campeón");
    expect(t).toContain("«The Fearless»");
    expect(t).toContain("#2 · Mosca");
    expect(html.match(/fc__tag--none/g)).toHaveLength(1);
    // The pages: «Siguiente» is a link, «Anterior» is not (page 1).
    expect(html).toContain('aria-label="Páginas de la plantilla"');
    expect(html).toContain('aria-label="Ir a la página siguiente"');
    expect(html).toContain('href="/fighters?page=2"');
    expect(html).not.toContain('aria-label="Ir a la página anterior"');
    expect(html).toContain('aria-label="Página 121"');
    // The disclosure of the phone, closed on arrival; native selects.
    expect(html).toContain('aria-controls="fighters-filters"');
    expect(html).toContain('data-open="false"');
    expect(html.match(/<select/g)).toHaveLength(4);
    // Every rule of fighters.css hangs from .lucha (after the photos' preload links).
    expect(html.replace(/^(<link [^>]*\/>)+/, "")).toMatch(/^<div class="lucha">/);
  });

  it("con filtros: el titular dice cuántos, los chips quitan uno y «Restablecer» vuelve a /fighters", async () => {
    const html = await render(
      { nationality: "Spain", stance: "Southpaw", sort: "wins", page: "2" },
      { fighters: [fighter(9, "Ilia Topuria", { nationality: "Spain" })], total: 8, page: 2, totalPages: 2 },
    );
    const t = texto(html);
    expect(t).toContain("8 luchadores con estos filtros");
    expect(t).not.toContain("llevan cinturón");
    // banderas (6-dic): the chip says the country in Spanish
    expect(html).toContain('aria-label="Quitar el filtro España"');
    expect(html).toContain('href="/fighters?stance=Southpaw&amp;sort=wins"');
    expect(html).toContain('aria-label="Quitar el filtro Zurda"');
    expect(html).toMatch(/<a class="linkbtn" href="\/fighters">Restablecer filtros<\/a>/);
    // The pages keep the filters.
    expect(html).toContain('href="/fighters?stance=Southpaw&amp;nationality=Spain&amp;sort=wins"');
    expect(html).toContain('aria-label="Ir a la página anterior"');
    // The selects arrive with the URL's values; the one with a value has its ink line.
    expect(html).toMatch(/<select id="filter-nationality" name="nationality" class="on">/);
    expect(t).toContain("3 activos");
  });

  it("solo con orden: sale «Restablecer filtros» y el titular sigue siendo el de los cinturones", async () => {
    const html = await render({ sort: "name" }, { fighters: [fighter(1, "A")], total: 2904, totalPages: 121 });
    expect(texto(html)).toContain("Restablecer filtros");
    expect(texto(html)).toContain("llevan cinturón");
  });

  it("sin rankings el titular cuenta la plantilla", async () => {
    const html = await render({}, { fighters: [fighter(1, "A")], total: 2904, totalPages: 121 }, { snapshotDate: null, divisions: [] });
    expect(texto(html)).toContain("2.904 luchadores en la base");
  });

  it("sin resultados: «No se encontraron luchadores» y el único botón rojo, «Ver plantilla completa»", async () => {
    const html = await render({ q: "zzzzz" }, { fighters: [], total: 0, totalPages: 1 });
    const t = texto(html);
    expect(t).toContain("No se encontraron luchadores");
    expect(t).toContain("Intenta ampliar tu búsqueda o quitar uno de los filtros activos.");
    expect(t).toContain("Mostrando 0 de 0 luchadores");
    expect(html.match(/btn--go/g)).toHaveLength(1);
    expect(html).toMatch(/<a class="btn btn--go" href="\/fighters">Ver plantilla completa/);
    expect(html).not.toContain('data-testid="roster-grid"');
    expect(html).not.toContain('aria-label="Páginas de la plantilla"');
  });

  // u-i6e (1-dic-2026): two real Bruno Silva. Their cards say which is which in
  // the name itself (also the card link's accessible name, aria-labelledby);
  // a fighter with no namesake keeps the plain name.
  it("homónimos: la tarjeta lleva «Nombre · Categoría»; sin homónimo, el nombre a secas", async () => {
    const html = await render(
      { q: "silva" },
      {
        fighters: [
          fighter(1807, "Bruno Silva", { homonymWeightClass: "Flyweight" }),
          fighter(7007, "Bruno Silva", { homonymWeightClass: "Middleweight", latestWeightClass: "Middleweight" }),
          fighter(6543, "Jafel Filho", { homonymWeightClass: null }),
        ],
        total: 3,
        totalPages: 1,
      },
    );
    expect(html).toContain('id="roster-card-1807-name">Bruno Silva · Peso Mosca</span>');
    expect(html).toContain('id="roster-card-7007-name">Bruno Silva · Peso Medio</span>');
    expect(html).toContain('id="roster-card-6543-name">Jafel Filho</span>');
  });
});

describe("/fighters: el esqueleto de carga", () => {
  it("lleva el único h1, la línea de estado y los rótulos reales, sin ol > li", () => {
    const html = renderToStaticMarkup(createElement(FightersLoading));
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('role="status"');
    expect(texto(html)).toContain("Cargando la plantilla…");
    for (const label of ["Buscar", "Categoría de peso", "Nacionalidad", "Guardia", "Ordenar por", "Filtros y orden"]) {
      expect(texto(html)).toContain(label);
    }
    expect(html).not.toMatch(/<ol[\s>]/);
    expect(html).toMatch(/^<div class="lucha"/);
  });
});

// banderas (the owner, 6-dic, option 1 of banderas.html): on /fighters each card
// shows the flag AND the country in Spanish (before, the flag and the country in
// English only for the screen reader), and the «Nacionalidad» filter lists each
// country once, in Spanish (before: «USA» and «United States», in English).
describe("/fighters: bandera + país en español", () => {
  it("cada tarjeta lleva la bandera y el país, y el lector oye el país en español", async () => {
    const html = await render({}, { fighters: [fighter(9, "Ilia Topuria", { nationality: "Spain" })], total: 1 });
    // banderas review (6-dic): under the name, out of .fc__meta (the records of a row align)
    expect(html).toMatch(/<span class="fc__pais" id="roster-card-9-country"><span class="sr">Nacionalidad: <\/span><span class="pais pais--s"><img class="pais__b" src="https:\/\/flagcdn\.com\/es\.svg"[^>]*\/><span class="pais__n">España<\/span><\/span><\/span><span class="fc__meta"/);
    // on screen now, so the screen reader's extra line no longer repeats it
    expect(html).not.toContain("Nacionalidad: España");
    expect(html).not.toContain("Nacionalidad: Spain");
    // banderas review (6-dic): but the reader is told what that text is («Nacionalidad:», luchadores.spec:165)
    expect(html).toMatch(/aria-describedby="roster-card-9-country roster-card-9-details"/);
  });

  // banderas review (6-dic): an old link with the other spelling filtered, but the select said «Todas»
  it("con ?nationality=United States el desplegable marca «Estados Unidos»", async () => {
    const html = await render(
      { nationality: "United States" },
      {
        fighters: [],
        total: 0,
        filterOptions: { weightClasses: [], stances: [], nationalities: ["Brazil", "USA", "United States"] },
      },
    );
    const select = html.match(/<select id="filter-nationality"[\s\S]*?<\/select>/)?.[0] ?? "";
    expect(select).toMatch(/<option value="USA" selected="">Estados Unidos<\/option>/);
  });

  it("el filtro lista cada país una vez, en español y por orden alfabético", async () => {
    const html = await render(
      {},
      {
        fighters: [],
        total: 0,
        filterOptions: { weightClasses: [], stances: [], nationalities: ["Brazil", "England", "USA", "United States"] },
      },
    );
    const select = html.match(/<select id="filter-nationality"[\s\S]*?<\/select>/)?.[0] ?? "";
    expect([...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]])).toEqual([
      ["", "Todas"],
      ["Brazil", "Brasil"],
      ["USA", "Estados Unidos"],
      ["England", "Inglaterra"],
    ]);
  });
});
