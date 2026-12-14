import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { P4PSection } from "@/components/home/p4p-section";
import type { FeaturedFighters } from "@/lib/queries/fighters.list";
import type { FighterCardData } from "@/lib/types";

// «Libra por libra» of the home, rendered for real (d-3, final/v2/portada.html
// §7): a cage band on air, the rotulo, one headline per tab, the Masculino /
// Femenino tabs and the rows (number, face, name, plate, record). The click,
// the keys and the measures live in e2e/portada-p4p.spec.ts.

const UFC_FACE =
  "https://www.ufc.com/images/styles/event_results_athlete_headshot/s3/2025-01/MAKHACHEV_ISLAM_L_BELT.png?itok=abc";

let nextId = 100;
const fighter = (over: Partial<FighterCardData> & { name: string }): FighterCardData => ({
  id: nextId++,
  nickname: null,
  headshotUrl: null,
  nationality: null,
  birthDate: null,
  heightCm: null,
  reachCm: null,
  stance: null,
  weightGrams: null,
  wins: 20,
  losses: 2,
  draws: 0,
  updatedAt: null,
  fightCount: 22,
  ufcFightCount: 10,
  latestWeightClass: "Lightweight",
  isChampion: false,
  ...over,
});

const men: FeaturedFighters = {
  source: "ranking",
  snapshotDate: "2026-12-10",
  fighters: [
    fighter({
      id: 1,
      name: "Islam Makhachev",
      wins: 29,
      losses: 1,
      fightCount: 30,
      isChampion: true,
      latestWeightClass: "Welterweight",
      headshotUrl: UFC_FACE,
      nationality: "Russia",
    }),
    fighter({ id: 2, name: "Alexander Volkanovski", nickname: "The Great", isChampion: true, latestWeightClass: "Featherweight" }),
    fighter({ id: 3, name: "Petr Yan", nickname: "No Mercy", isChampion: true, latestWeightClass: "Bantamweight" }),
    fighter({ id: 4, name: "Justin Gaethje", isChampion: true }),
    fighter({ id: 5, name: "Ilia Topuria", nickname: "El Matador", latestWeightClass: "Lightweight", stance: "Orthodox" }),
    fighter({ id: 6, name: "Joshua Van", isChampion: true, latestWeightClass: "Flyweight" }),
  ],
};
const women: FeaturedFighters = {
  source: "ranking",
  snapshotDate: "2026-12-10",
  fighters: [
    fighter({
      id: 11,
      name: "Kayla Harrison",
      wins: 20,
      losses: 1,
      fightCount: 21,
      isChampion: true,
      latestWeightClass: "Women's Bantamweight",
    }),
    fighter({ id: 12, name: "Valentina Shevchenko", latestWeightClass: "Women's Flyweight" }),
    fighter({ id: 13, name: "Zhang Weili", latestWeightClass: "Women's Strawweight" }),
    fighter({ id: 14, name: "Natalia Silva", latestWeightClass: "Women's Flyweight" }),
    fighter({ id: 15, name: "Mackenzie Dern", latestWeightClass: "Women's Strawweight" }),
    fighter({ id: 16, name: "Alexa Grasso", latestWeightClass: "Women's Flyweight" }),
  ],
};

const EMPTY: FeaturedFighters = { source: "ranking", fighters: [], snapshotDate: null };

const render = (m: FeaturedFighters, w: FeaturedFighters) =>
  renderToStaticMarkup(createElement(P4PSection, { men: m, women: w }));
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
/** The markup of one tab panel, by its id. */
const panel = (html: string, key: string) => {
  const start = html.indexOf(`id="p4p-panel-${key}"`);
  expect(start, `panel ${key}`).toBeGreaterThan(-1);
  const end = html.indexOf("</ol>", start);
  return html.slice(start, end);
};

describe("P4PSection", () => {
  it("banda-jaula: a lit cage band on air, labelled by its «Libra por libra» rotulo", () => {
    const html = render(men, women);
    expect(html).toMatch(/<section class="band jaula air encendida[^"]*"[^>]*aria-labelledby="p4p-t"/);
    expect(html).toMatch(/<h2 class="rotulo__t" id="p4p-t">Libra por libra<\/h2>/);
    // the old shadcn heading and its cards are gone
    expect(html).not.toContain("Mejores libra por libra");
    expect(html).not.toContain("data-fighter-card");
  });

  it("pestanas-roles: a tablist with two tabs, roving tabindex, each pointing at its panel", () => {
    const html = render(men, women);
    expect(html).toMatch(/role="tablist" aria-label="Libra por libra"/);
    expect(count(html, /role="tab"/g)).toBe(2);
    expect(html).toMatch(
      /id="p4p-tab-masculino" type="button" role="tab" aria-selected="true" aria-controls="p4p-panel-masculino" tabindex="0"/,
    );
    expect(html).toMatch(
      /id="p4p-tab-femenino" type="button" role="tab" aria-selected="false" aria-controls="p4p-panel-femenino" tabindex="-1"/,
    );
    expect(html).toMatch(/id="p4p-panel-masculino" role="tabpanel" aria-labelledby="p4p-tab-masculino">/);
    expect(html).toMatch(/id="p4p-panel-femenino" role="tabpanel" aria-labelledby="p4p-tab-femenino" hidden=""/);
  });

  it("filas: six rows per panel, in order, each linking its fighter page and «Comparar»", () => {
    const html = render(men, women);
    const m = panel(html, "masculino");
    expect(m).toContain('<ol class="p4l"');
    expect(count(m, /<li class="p4r/g)).toBe(6);
    for (const id of [1, 2, 3, 4, 5, 6]) {
      expect(m).toContain(`href="/fighters/${id}"`);
      expect(m).toContain(`href="/enfrentamiento?red=${id}"`);
    }
    // the position, the name, the nickname in «», the record and the fight count of that record
    expect(m).toMatch(/class="p4r__n num num-l"[^>]*>1<\/span>/);
    expect(m).toMatch(/class="p4r__name"[^>]*>Islam Makhachev<\/a>/);
    expect(m).toContain("«The Great»");
    expect(m).toMatch(/class="num num-m"[^>]*>29-1-0<\/span>/);
    expect(m).toMatch(/data-fight-count="">30 peleas<\/span>/);
    expect(m).toContain(">Rusia<"); // banderas: in Spanish (it was the raw «Russia»)
    expect(m).toContain("Ortodoxa");
    expect(panel(html, "femenino")).toMatch(/class="p4r__name"[^>]*>Kayla Harrison<\/a>/);
  });

  it("caras: every row has its face; a ufc.com face offers its 500w original with exact sizes", () => {
    const html = render(men, women);
    const m = panel(html, "masculino");
    expect(count(m, /data-p4p-photo=""/g)).toBe(6);
    expect(m).toMatch(/srcSet="[^"]+ 256w, https:\/\/www\.ufc\.com\/images\/[^"]+ 500w"/);
    expect(m).toContain('sizes="(max-width: 600px) 80px, 128px"');
  });

  it("campeones: gold row and gold plate «Campeón · División» (Campeona in the women's tab); the rest, a dim plate", () => {
    const html = render(men, women);
    const m = panel(html, "masculino");
    expect(count(m, /class="p4r p4r--champ"/g)).toBe(5);
    expect(count(m, /data-champion="true"/g)).toBe(5);
    expect(m).toMatch(/class="plate plate--gold"[^>]*>.*?Campeón · Wélter<\/span>/);
    expect(m).toMatch(/class="plate plate--dim">Peso Ligero<\/span>/);
    const w = panel(html, "femenino");
    expect(w).toMatch(/Campeona · Gallo<\/span>/);
    expect(w).not.toContain("(F)");
    expect(w).not.toMatch(/>Campeón</);
  });

  it("titular: one headline written from the data, the tab's own, live for the switch", () => {
    const html = render(men, women);
    expect(html).toMatch(
      /<p class="titular titular--b" data-titular-p4p="" aria-live="polite"><b class="t-belt">Cinco<\/b> de los seis primeros llevan <span class="h-kw text-\[var\(--gold-ink\)\]">cinturón<\/span>/,
    );
    // the source is said once, under it, whatever the tab
    expect(html).toContain("ranking oficial de UFC");
  });

  it("solo-rojo-con-sentido: no red plate nor red button; «Ver clasificación» is a line button", () => {
    const html = render(men, women);
    expect(html).not.toContain("plate--tally");
    expect(html).not.toContain("btn--go");
    expect(html).toMatch(/<a class="btn btn--line" href="\/clasificacion">Ver clasificación/);
  });

  it("un-panel: with only the men's list, no orphan tab: the headline and the rows alone", () => {
    const html = render(men, EMPTY);
    expect(html).not.toContain('role="tab');
    expect(count(html, /<li class="p4r/g)).toBe(6);
    expect(html).toContain("data-titular-p4p");
  });

  it("vacio: no list at all, no section", () => {
    expect(render(EMPTY, EMPTY)).toBe("");
  });

  // juez-14 (14-dic): the mock-up dates the list; the date is the snapshot's own.
  it("fecha: «Clasificación oficial · actualizada el 10 dic 2026», from the snapshot", () => {
    const html = render(men, women);
    expect(html).toMatch(/<p class="rotulo__m">Clasificación oficial · actualizada el 10 dic 2026<\/p>/);
  });

  it("fecha: none when the list is not the ranking, nor when the snapshot has no date", () => {
    const planB: FeaturedFighters = { source: "most-fights", fighters: men.fighters, snapshotDate: null };
    expect(render(planB, EMPTY)).not.toMatch(/actualizada|Clasificación oficial/);
    expect(render({ ...men, snapshotDate: null }, { ...women, snapshotDate: null })).not.toContain("actualizada");
  });
});

// banderas (the owner, 6-dic): the pound for pound of the home named the
// country in raw English («Russia»); now THE piece, flag + «Rusia».
describe("P4P de la portada: bandera + país en español", () => {
  it("Makhachev: «Rusia», not «Russia»", () => {
    const html = render(men, women);
    expect(html).toMatch(/<span class="pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/ru\.svg"[^>]*\/><span class="pais__n">Rusia<\/span><\/span>/);
    expect(html).not.toContain(">Russia<");
  });
});
