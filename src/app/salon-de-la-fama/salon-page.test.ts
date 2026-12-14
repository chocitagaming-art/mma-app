import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Suspense, createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HallOfFameData, HofInductee } from "@/lib/queries/hall-of-fame";

// /salon-de-la-fama in the Retransmisión design (s22, final/salon-de-la-fama.html).
// The wall, the tabs and the modal are measured against the real data in
// e2e/salon.spec.ts; here, the two things the production data never shows:
// the empty Hall (9.9) and a fight with no stored video (9.7), and the markup
// of the Fight Wing posters (link to THE fight + a separate video control).

const data: { current: HallOfFameData } = {
  current: { modern: [], pioneer: [], contributor: [], fight: [] },
};
// d-10: the server reads ?wing= and paints the tab (initialWing); the client
// writes it with history.replaceState, never router.replace. useSearchParams
// is there only to FOLLOW the router's URL afterwards (A4: a soft navigation
// that only changes ?wing= keeps the Salón mounted). Mocked with the URL the
// page is asked for, as Next does on the server; anything else of
// next/navigation (useRouter…) is left out so that a use of it breaks here.
const nav = vi.hoisted(() => ({ search: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.search }));
vi.mock("@/lib/queries/hall-of-fame", () => ({
  getHallOfFame: async () => data.current,
}));

const salonPage = await import("@/app/salon-de-la-fama/page");
const { default: SalonDeLaFamaPage } = salonPage;
const { FightBody } = await import("@/components/hall-of-fame-inductee-modal");
const { PlaybackTurnProvider } = await import("@/components/playback/playback-turn-provider");

/** The page as Next calls it: searchParams is a Promise (Next 16), and the
 *  router's URL (useSearchParams) is the same one. */
const page = (search: Record<string, string | string[] | undefined> = {}) => {
  nav.search = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    for (const v of typeof value === "string" ? [value] : (value ?? [])) nav.search.append(key, v);
  }
  return SalonDeLaFamaPage({ searchParams: Promise.resolve(search) });
};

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
    fightId: null,
    fightEventName: null,
    fightEventImage: null,
    fightYear: null,
    fightMethod: null,
    fightRound: null,
    fightWinnerId: null,
    ...over,
  };
}

describe("/salon-de-la-fama with no data (9.9)", () => {
  beforeEach(() => {
    data.current = { modern: [], pioneer: [], contributor: [], fight: [] };
  });

  it("keeps one h1 over the cage band and says the Hall is not ready yet", async () => {
    const html = renderToStaticMarkup(await page());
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
    const html = renderToStaticMarkup(await page());
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(texto(html)).toContain("6 leyendas · cuatro alas · desde 1999");
    expect(texto(html)).toContain("La clase de 2030 suma 3 entradas: dos luchadores y una pelea");
    expect(html.match(/role="tab"/g) ?? []).toHaveLength(3);
    // The count is a word of its own in the tab's name: «Ala Moderna 3».
    expect(html).toMatch(/>Ala Moderna <span>3<\/span><\/button>/);
  });

  it("puts the Fight Wing in its own cage band under the wall, reached from «Ala de Combate ↓»", async () => {
    const html = renderToStaticMarkup(await page());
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
    const html = renderToStaticMarkup(await page());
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

// salon-peleas (28-nov-2026, final/v2/salon-de-la-fama.html): each poster of the
// Fight Wing carries an image and links to ITS fight (/fights/<fight_id>); the
// video (and «Buscar en YouTube», 9.7) stays one tap away in its own control.
// Never a link inside a link, nor a button inside a link.
describe("the Fight Wing posters (salon-peleas)", () => {
  const band = (html: string) =>
    html.match(/<section class="band jaula air encendida hof-comb" id="combate".*?<\/section>/)?.[0] ?? "";
  const posterOf = (html: string, name: string) => {
    const start = html.indexOf(`data-hof-fight="${name}"`);
    const open = html.lastIndexOf("<", start);
    const tag = html.slice(open + 1).match(/^(\w+)/)?.[1] ?? "";
    // The poster's own element up to the end of its <li>.
    return { tag, html: html.slice(open, html.indexOf("</li>", start)) };
  };
  const nested = (fragment: string) => {
    // Interactive elements opened while an <a> or <button> is still open.
    const stack: string[] = [];
    let bad = 0;
    for (const m of fragment.matchAll(/<(\/?)(a|button)\b[^>]*>/g)) {
      if (m[1]) stack.pop();
      else {
        if (stack.length) bad++;
        stack.push(m[2]);
      }
    }
    return bad;
  };

  beforeEach(() => {
    data.current = {
      modern: [],
      pioneer: [],
      contributor: [],
      fight: [
        fight({ displayName: "Ana Uno vs. Bea Dos", inducteeYear: 2030 }),
        fight({
          displayName: "Eva Tres vs. Fe Cuatro I",
          inducteeYear: 2010,
          cornerAName: "Eva Tres",
          cornerBName: "Fe Cuatro",
          fightId: 77,
          fightEventName: "UFC 300: Tres vs Cuatro",
          fightEventImage: "https://upload.wikimedia.org/wikipedia/en/x/UFC300.jpg",
          videoId: "E2fUq7gT8z4",
        }),
        fight({ displayName: "Gil Cinco vs. Hugo Seis", inducteeYear: 2005, cornerAName: "Gil Cinco", cornerBName: "Hugo Seis" }),
      ],
    };
  });

  it("a poster with its fight links to /fights/<fight_id>, with the video in a separate button", async () => {
    const html = band(renderToStaticMarkup(await page()));
    const poster = posterOf(html, "Eva Tres vs. Fe Cuatro I");
    // Before: the whole poster was a <button> that opened the sheet. Now the
    // poster is a container; its link goes to the fight.
    expect(poster.tag).toBe("div");
    const links = [...poster.html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)].map((m) => m[1]);
    expect(links).toEqual(["/fights/77"]);
    expect(texto(poster.html)).toContain("Ir a la pelea");
    expect(poster.html).toMatch(/<a[^>]*aria-label="Ir a la pelea: Eva Tres contra Fe Cuatro, UFC 400\. Clase de 2010"/);
    const video = poster.html.match(/<button[^>]*>.*?<\/button>/)?.[0] ?? "";
    expect(video).toContain('aria-haspopup="dialog"');
    expect(texto(video)).toBe("Ver el vídeo");
    expect(nested(poster.html)).toBe(0);
    // The event's poster, labelled as such.
    expect(poster.html).toContain('src="https://upload.wikimedia.org/wikipedia/en/x/UFC300.jpg"');
    expect(texto(poster.html)).toContain("Póster");
    // Still says its class and both corners.
    expect(texto(poster.html)).toMatch(/Clase de 2010/);
    expect(poster.html.match(/data-corner="/g) ?? []).toHaveLength(2);
  });

  // luch-8: the mock-up's year on the right and the line of the result.
  it("🔴 with the fight's data: its year and how it ended; without it, neither", async () => {
    const before = posterOf(band(renderToStaticMarkup(await page())), "Eva Tres vs. Fe Cuatro I").html;
    expect(before).not.toContain("cartel__yr");
    expect(texto(before)).not.toContain("Gana");
    data.current.fight[1] = {
      ...data.current.fight[1],
      fightYear: 2008,
      fightMethod: "KO/TKO - Punch",
      fightRound: 5,
      fightWinnerId: 2,
    };
    const html = posterOf(band(renderToStaticMarkup(await page())), "Eva Tres vs. Fe Cuatro I").html;
    expect(html).toMatch(/Clase de 2010<\/span><span class="cartel__yr">2008<\/span><\/span>/);
    expect(texto(html)).toMatch(/UFC 400 Gana Cuatro · KO\/TKO \([^)]+\), 5\.º asalto Ir a la pelea/);
  });

  it("🔴 the letters of «Ver el vídeo» are 12 px at least", () => {
    const css = readFileSync(join(process.cwd(), "src/app/salon-de-la-fama/salon.css"), "utf8");
    const size = css.match(/\.cartel__vid \{[^}]*font: 600 ([\d.]+)rem/)?.[1];
    expect(Number(size) * 16).toBeGreaterThanOrEqual(12);
  });

  it("without a fight_id the poster links to no fight and opens the sheet, as before; with the two faces", async () => {
    const html = band(renderToStaticMarkup(await page()));
    const poster = posterOf(html, "Gil Cinco vs. Hugo Seis");
    expect(poster.tag).toBe("button");
    expect(poster.html).not.toContain("/fights/");
    expect(poster.html).toContain('aria-haspopup="dialog"');
    expect(texto(poster.html)).toContain("Cara a cara");
    expect(poster.html.match(/class="cartel__cc-[ab]"/g) ?? []).toHaveLength(2);
    expect(nested(poster.html)).toBe(0);
  });

  it("the video button says «Buscar el vídeo» when there is none stored (the sheet keeps 9.7)", async () => {
    data.current.fight[1] = { ...data.current.fight[1], videoId: null };
    const html = band(renderToStaticMarkup(await page()));
    const poster = posterOf(html, "Eva Tres vs. Fe Cuatro I");
    expect(texto(poster.html.match(/<button[^>]*>.*?<\/button>/)?.[0] ?? "")).toBe("Buscar el vídeo");
  });

  it("the sheet links to the fight when it has one, and not otherwise", () => {
    const withId = renderToStaticMarkup(
      h(PlaybackTurnProvider, { children: h(FightBody, { inductee: fight({ fightId: 10222 }), titleId: "t" }) }),
    );
    const link = withId.match(/<a[^>]*href="\/fights\/10222"[^>]*>.*?<\/a>/)?.[0] ?? "";
    expect(texto(link)).toBe("Ir a la pelea");
    const without = renderToStaticMarkup(h(FightBody, { inductee: fight({}), titleId: "t" }));
    expect(without).not.toContain("/fights/");
  });
});

// d-10 (1-dic-2026): the server paints the page once, with the wing of ?wing=.
// Before, the tabs read ?wing= with useSearchParams inside a <Suspense> whose
// fallback was a provisional copy of the header: the HTML of
// /salon-de-la-fama?wing=contributor came with 2 <h1 and 2 `lh hof"`, and the
// right tab showed up 75-480 ms later (jaula-contraste.spec.ts measured it).
describe("/salon-de-la-fama?wing=: the wing comes from the server (d-10)", () => {
  const person = (wing: HofInductee["wing"], displayName: string, fighterId: number | null): HofInductee => ({
    ...fight({}),
    wing,
    displayName,
    inducteeYear: 2001,
    fighterId,
    cornerAId: null,
    cornerAName: null,
    cornerBId: null,
    cornerBName: null,
    bio: fighterId ? null : "Su historia.",
  });
  const tab = (html: string, label: string) =>
    html.match(new RegExp(`<button[^>]*role="tab"[^>]*>${label} <span>`))?.[0] ?? "";
  const panel = (html: string) => html.slice(html.indexOf('role="tabpanel"'), html.indexOf('id="combate"'));

  beforeEach(() => {
    data.current = {
      modern: [person("modern", "Ana Moderna", 7)],
      pioneer: [person("pioneer", "Dora Pionera", 10)],
      contributor: [person("contributor", "Rita Contribuidora", null)],
      fight: [fight({ inducteeYear: 2005 })],
    };
  });

  it("?wing=contributor → that tab selected, its wall, one h1 and one header, in one paint", async () => {
    const html = renderToStaticMarkup(await page({ wing: "contributor" }));
    expect(tab(html, "Ala Contribuidora")).toContain('aria-selected="true"');
    expect(tab(html, "Ala Moderna")).toContain('aria-selected="false"');
    expect(panel(html)).toContain('data-hof-wing="contributor"');
    expect(panel(html)).not.toContain('data-hof-wing="modern"');
    expect(html.match(/<h1[\s>]/g) ?? []).toHaveLength(1);
    expect(html.match(/ lh hof"/g) ?? []).toHaveLength(1);
  });

  it("no ?wing=, ?wing=fight or rubbish → the Modern Wing", async () => {
    for (const search of [{}, { wing: "fight" }, { wing: "basura" }]) {
      const html = renderToStaticMarkup(await page(search));
      expect(tab(html, "Ala Moderna"), JSON.stringify(search)).toContain('aria-selected="true"');
      expect(panel(html)).toContain('data-hof-card="Ana Moderna"');
    }
  });

  it("a repeated ?wing= counts by its first value", async () => {
    const html = renderToStaticMarkup(await page({ wing: ["pioneer", "contributor"] }));
    expect(tab(html, "Ala Pionera")).toContain('aria-selected="true"');
  });

  // A4 (1-dic-2026): Next keys the page segment WITHOUT its search params
  // (layout-router.js, createRouterCacheKey(segment, true)), so a soft
  // navigation that only changes ?wing= (the footer's «Salón de la Fama» from
  // ?wing=pioneer) keeps the Salón mounted, with the tab of its first paint.
  // The router's URL wins over the props of an earlier paint.
  it("the tab follows the router's URL when it disagrees with the props of an earlier paint", async () => {
    const element = await page({});
    nav.search = new URLSearchParams("wing=pioneer");
    const html = renderToStaticMarkup(element);
    expect(tab(html, "Ala Pionera")).toContain('aria-selected="true"');
    expect(tab(html, "Ala Moderna")).toContain('aria-selected="false"');
    expect(panel(html)).toContain('data-hof-card="Dora Pionera"');

    // And back: the props say Pionera, the router's URL has no ?wing=.
    const pioneer = await page({ wing: "pioneer" });
    nav.search = new URLSearchParams();
    const back = renderToStaticMarkup(pioneer);
    expect(tab(back, "Ala Moderna")).toContain('aria-selected="true"');
    expect(panel(back)).toContain('data-hof-card="Ana Moderna"');
  });

  // 🪤 Megatest of the D1 integration (1-dic-2026), salon.spec.ts «desde la
  // Pionera (por enlace)»: after the footer's «Salón de la Fama» the URL was
  // /salon-de-la-fama, the server had sent initialWing "modern" (trace), and
  // the wall stayed on the Pionera. The only line that could leave the tab
  // apart from the router's URL was the mount effect that read
  // window.location: run at a moment when the address bar still said
  // ?wing=pioneer, it chose the Pionera AFTER the sync had already agreed with
  // the router («modern»), so nothing moved it back. The sync alone covers the
  // back button too (the props of the first paint lose to the router's URL in
  // the first render), so the tab never reads the address bar.
  it("the tab is never chosen from window.location: only the router's URL and a click move it", () => {
    const source = readFileSync(join(process.cwd(), "src/components/hall-of-fame-tabs.tsx"), "utf8");
    expect(source).not.toMatch(/setActive\(\s*wingInUrl\(/);
    expect(source).not.toMatch(/setActive\([^)]*window\.location/);
  });

  it("no <Suspense> with a provisional header: the page returns the tabs themselves", async () => {
    const element = await page({ wing: "pioneer" });
    expect(element.type).not.toBe(Suspense);
  });

  it("drops the misleading ISR revalidate (the layout reads headers(): the page is dynamic)", () => {
    expect("revalidate" in salonPage).toBe(false);
  });
});
