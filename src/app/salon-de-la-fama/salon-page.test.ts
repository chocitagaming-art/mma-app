import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HallOfFameData, HofInductee } from "@/lib/queries/hall-of-fame";

// /salon-de-la-fama in the Retransmisión design (s22, final/salon-de-la-fama.html).
// The wall, the tabs and the modal are measured against the real data in
// e2e/salon.spec.ts; here, the two things the production data never shows:
// the empty Hall (9.9) and a fight with no stored video (9.7).

const data: { current: HallOfFameData } = {
  current: { modern: [], pioneer: [], contributor: [], fight: [] },
};
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => undefined }),
  usePathname: () => "/salon-de-la-fama",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/queries/hall-of-fame", () => ({
  getHallOfFame: async () => data.current,
}));

const { default: SalonDeLaFamaPage } = await import("@/app/salon-de-la-fama/page");
const { FightBody } = await import("@/components/hall-of-fame-inductee-modal");
const { PlaybackTurnProvider } = await import("@/components/playback/playback-turn-provider");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function fight(over: Partial<HofInductee>): HofInductee {
  return {
    wing: "fight",
    displayName: "Ana Uno vs. Bea Dos",
    inducteeYear: 2030,
    sortOrder: 0,
    subtitle: "UFC 400",
    photoUrl: null,
    bio: null,
    photoFocus: null,
    videoId: null,
    videoStart: null,
    videoEnd: null,
    photoMeasuredUrl: null,
    photoIsCutout: null,
    fighterId: null,
    headshotUrl: null,
    nationality: null,
    cornerAId: 1,
    cornerAName: "Ana Uno",
    cornerAHeadshot: null,
    cornerAMeasuredUrl: null,
    cornerACutout: null,
    cornerBId: 2,
    cornerBName: "Bea Dos",
    cornerBHeadshot: null,
    cornerBMeasuredUrl: null,
    cornerBCutout: null,
    ...over,
  };
}

describe("/salon-de-la-fama with no data (9.9)", () => {
  beforeEach(() => {
    data.current = { modern: [], pioneer: [], contributor: [], fight: [] };
  });

  it("keeps one h1 over the cage band and says the Hall is not ready yet", async () => {
    const html = renderToStaticMarkup(await SalonDeLaFamaPage());
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(html).toMatch(/<section class="band jaula air encendida lh hof" aria-labelledby="h1">/);
    expect(html).toContain('<h1 class="rotulo__t" id="h1">Salón de la Fama</h1>');
    expect(texto(html)).toContain("El Salón de la Fama aún no está disponible");
    expect(texto(html)).toContain("Vuelve pronto");
    // No tabs and no empty wall to go with it.
    expect(html).not.toContain('role="tablist"');
  });
});

describe("the fight sheet without a stored video (9.7)", () => {
  it("offers «Buscar en YouTube» in a new tab, with both corners and the event", () => {
    const html = renderToStaticMarkup(h(FightBody, { inductee: fight({}), titleId: "t" }));
    const link = html.match(/<a[^>]*youtube\.com\/results[^>]*>.*?<\/a>/)?.[0] ?? "";
    expect(link).toContain(
      `href="https://www.youtube.com/results?search_query=${encodeURIComponent("Ana Uno vs Bea Dos UFC 400 full fight")}"`,
    );
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(texto(link)).toBe("Buscar en YouTube");
    // The corners still link to their profiles.
    expect(html).toContain('href="/fighters/1"');
    expect(html).toContain('href="/fighters/2"');
  });

  it("with a stored video there is no search link", () => {
    const html = renderToStaticMarkup(
      h(PlaybackTurnProvider, {
        children: h(FightBody, { inductee: fight({ videoId: "E2fUq7gT8z4", videoStart: 10 }), titleId: "t" }),
      }),
    );
    // The player is there instead (its own poster, «Ver combate · UFC 400»).
    expect(html).toContain("data-turn");
    expect(html).not.toContain("youtube.com/results");
    expect(texto(html)).not.toContain("Buscar en YouTube");
  });
});

describe("/salon-de-la-fama with data", () => {
  const person = (over: Partial<HofInductee>): HofInductee => ({
    ...fight({}),
    wing: "modern",
    cornerAId: null,
    cornerAName: null,
    cornerBId: null,
    cornerBName: null,
    ...over,
  });

  beforeEach(() => {
    data.current = {
      modern: [
        person({ displayName: "Ana Nueva", inducteeYear: 2030, fighterId: 7 }),
        person({ displayName: "Bea Nueva", inducteeYear: 2030, fighterId: 8, sortOrder: 1 }),
        person({ displayName: "Carla Vieja", inducteeYear: 2001, fighterId: 9 }),
      ],
      pioneer: [person({ wing: "pioneer", displayName: "Dora Pionera", inducteeYear: 1999, fighterId: 10 })],
      contributor: [],
      fight: [fight({ inducteeYear: 2030 }), fight({ displayName: "Eva Tres vs. Fe Cuatro", inducteeYear: 2005 })],
    };
  });

  // Before: four tabs, the Fight Wing the fourth. Now (DESIGN.md, the mockup):
  // three tabs of people, and the Fight Wing as its own cage band.
  it("writes the headline from the newest class, with one h1 and three tabs of people", async () => {
    const html = renderToStaticMarkup(await SalonDeLaFamaPage());
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(texto(html)).toContain("6 leyendas · cuatro alas · desde 1999");
    expect(texto(html)).toContain("La clase de 2030 suma 3 entradas: dos luchadores y una pelea");
    expect(html.match(/role="tab"/g) ?? []).toHaveLength(3);
    // The count is a word of its own in the tab's name: «Ala Moderna 3».
    expect(html).toMatch(/>Ala Moderna <span>3<\/span><\/button>/);
  });

  it("puts the Fight Wing in its own cage band under the wall, reached from «Ala de Combate ↓»", async () => {
    const html = renderToStaticMarkup(await SalonDeLaFamaPage());
    expect(html).toMatch(/<a class="alas__a" href="#combate">Ala de Combate <span>2<\/span>/);
    const band = html.match(/<section class="band jaula air encendida hof-comb" id="combate".*?<\/section>/)?.[0] ?? "";
    expect(band).not.toBe("");
    expect(html.indexOf('id="combate"')).toBeGreaterThan(html.indexOf('role="tabpanel"'));
    expect(texto(band)).toContain("Ala de Combate 2 peleas · desde 2005");
    expect(texto(band)).toContain("La pelea entre Ana Uno y Bea Dos (UFC 400) entra en la clase de 2030: su cartel está arriba. Esta es la otra.");
    // The other fight, as a poster in the band; the one of the class, above only.
    expect(band).toContain('data-hof-fight="Eva Tres vs. Fe Cuatro"');
    expect(band).not.toContain('data-hof-fight="Ana Uno vs. Bea Dos"');
    expect(band).toMatch(/<a class="btn btn--line" href="#clase">Ver la clase de 2030/);
    const panel = html.slice(html.indexOf('role="tabpanel"'), html.indexOf('id="combate"'));
    expect(panel).not.toContain("data-hof-fight");
  });

  it("shows the newest class once: above, and as one «están arriba» line on the wall", async () => {
    const html = renderToStaticMarkup(await SalonDeLaFamaPage());
    const block = html.match(/<div class="clase[^"]*"[^>]*data-hof-latest-class="2030".*?(?=<section class="band hof-wall")/)?.[0] ?? "";
    expect(block).toContain('data-hof-card="Ana Nueva"');
    expect(block).toContain('data-hof-card="Bea Nueva"');
    expect(block).toContain('data-hof-fight="Ana Uno vs. Bea Dos"');
    const wall = html.slice(html.indexOf('role="tabpanel"'), html.indexOf('id="combate"'));
    expect(wall).not.toContain('data-hof-card="Ana Nueva"');
    expect(wall).toContain('data-hof-card="Carla Vieja"');
    expect(wall).toContain('data-hof-year="2001"');
    expect(texto(wall)).toMatch(/Nueva y Nueva\s*: están arriba, en la clase de\s*2030/);
    expect(wall).toContain('href="#clase"');
  });
});
