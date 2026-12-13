import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveFilm } from "@/components/live/live-film";
import { ANDRUSCA, FILM_21254, OSMANLI } from "@/lib/__fixtures__/film-21254";
import { parseEventTimestamp } from "@/lib/event-time";
import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import type { EventBoutFighter } from "@/lib/types";

// B6 (tanda 6b): «La película» of /en-vivo, a NEW component (fight-timeline.tsx
// of /fights/[id] is not touched). vitest runs in node: the markup is read with
// renderToStaticMarkup, the keys are checked in lib/film-marks.test.ts.

function fighter(id: number, name: string, headshotUrl: string | null = null): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl,
    nationality: null,
    wins: 0,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

const RED = fighter(201, "Islam Makhachev", "https://example.test/islam.png");
const BLUE = fighter(202, "Pedro Ejemplar");

type Side = { ssl?: number; kd?: number; tdl?: number; sub?: number; ctrl?: number };

function sample(period: number, clock: string, red: Side, blue: Side = {}): FightTimelineSample {
  const mapped = mapFightTimelineSample({
    state: "in",
    status_name: `STATUS_IN_PROGRESS_${period}`,
    period,
    display_clock: clock,
    stats: { "201": { ssl: 0, ...red }, "202": { ssl: 0, ...blue } },
    sampled_at: "2026-11-29 22:00:00+00",
  });
  if (!mapped) throw new Error("bad fixture");
  return mapped;
}

const SAMPLES = [
  sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
  sample(1, "4:10", { ssl: 5 }, { ssl: 3 }),
  sample(1, "3:50", { ssl: 7, tdl: 1, ctrl: 20 }, { ssl: 4 }),
  sample(1, "3:20", { ssl: 9, tdl: 1, ctrl: 45, sub: 1 }, { ssl: 4 }),
  sample(1, "2:50", { ssl: 11, tdl: 3, ctrl: 60, sub: 1 }, { ssl: 8, kd: 1 }),
  sample(2, "3:40", { ssl: 18, tdl: 3, ctrl: 95, sub: 1 }, { ssl: 16, kd: 1 }),
];

const render = (props: Partial<Parameters<typeof LiveFilm>[0]> = {}) =>
  renderToStaticMarkup(createElement(LiveFilm, { samples: SAMPLES, red: RED, blue: BLUE, ...props }));

/** Text as the reader gets it: no tags, entities and nbsp as spaces. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;| /g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, " ");

type CssRule = { selectors: string[]; body: string; minWidth: number; maxWidth: number | null; otherMedia: boolean };

/** Flat list of the rules of a stylesheet, in source order, with the width range of their @media. */
function cssRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  const walk = (src: string, minWidth: number, maxWidth: number | null, otherMedia: boolean) => {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf("{", i);
      if (open < 0) break;
      const prelude = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "{") depth++;
        else if (src[j] === "}") depth--;
        j++;
      }
      const body = src.slice(open + 1, j - 1);
      if (prelude.startsWith("@media")) {
        const min = /min-width:\s*([\d.]+)px/.exec(prelude);
        const max = /max-width:\s*([\d.]+)px/.exec(prelude);
        walk(body, min ? Number(min[1]) : minWidth, max ? Number(max[1]) : maxWidth, otherMedia || (!min && !max));
      } else if (prelude.startsWith("@layer")) {
        walk(body, minWidth, maxWidth, otherMedia);
      } else if (!prelude.startsWith("@")) {
        rules.push({ selectors: prelude.split(",").map((s) => s.trim()), body, minWidth, maxWidth, otherMedia });
      }
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ""), 0, null, false);
  return rules;
}

/** The font size (px) the cascade gives `selector` at a screen width, from its own rules only. */
function cssFontSizePx(css: string, selector: string, screen: number): number {
  let size = NaN;
  for (const rule of cssRules(css)) {
    if (rule.otherMedia || !rule.selectors.includes(selector)) continue;
    if (screen < rule.minWidth || (rule.maxWidth != null && screen > rule.maxWidth)) continue;
    const decl =
      /font-size:\s*([\d.]+)(px|rem)/.exec(rule.body) ?? /(?:^|;)\s*font:[^;]*?\s([\d.]+)(px|rem)/.exec(rule.body);
    if (decl) size = Number(decl[1]) * (decl[2] === "rem" ? 16 : 1);
  }
  return size;
}

describe("LiveFilm", () => {
  it("sin muestras → null (no queda un hueco vacío)", () => {
    expect(render({ samples: [] })).toBe("");
    // one sample is not a film either (buildFightTimeline needs 2 points)
    expect(render({ samples: SAMPLES.slice(0, 1) })).toBe("");
  });

  it("title de cada marca: «Derribo de X · R1 2:10», con ×n si son varias", () => {
    const titles = [...render().matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
    // takedown at 3:50 of R1 = 1:10 elapsed
    expect(titles).toContain("Derribo de Makhachev · R1 1:10");
    expect(titles).toContain("Derribo ×2 de Makhachev · R1 2:10");
    expect(titles).toContain("Intento de sumisión de Makhachev · R1 1:40");
    expect(titles).toContain("Caída (KD) de Ejemplar · R1 2:10");
  });

  it("una marca por evento: 2 derribos, 1 candado y 1 anillo en esta película", () => {
    const html = render();
    expect(html.match(/class="fm fm--/g)).toHaveLength(4);
    expect(html.match(/data-mark="td"/g)).toHaveLength(2);
    expect(html.match(/data-mark="sub"/g)).toHaveLength(1);
    expect(html.match(/data-mark="kd"/g)).toHaveLength(1);
  });

  it("leyenda: la precisión del muestreo, «~20-30 s»", () => {
    const t = text(render());
    expect(t).toContain("~20-30 s");
    expect(t).toContain("Derribo");
    expect(t).toContain("Intento de sumisión");
    expect(t).toContain("Caída (KD)");
    expect(t).toContain("Control, del color de quien controla");
  });

  it("aria-label: «Muestras reales de ESPN hasta el asalto N…» con los totales de las dos esquinas", () => {
    const label = /<svg[^>]*role="img"[^>]*aria-label="([^"]*)"/.exec(render())?.[1];
    expect(label).toBe(
      "Muestras reales de ESPN hasta el asalto 2, 1:20. " +
        "Makhachev 18 golpes, 3 derribos, 1 intento de sumisión, 0 caídas y 1:35 de control; " +
        "Ejemplar 16 golpes, 0 derribos, 0 intentos de sumisión, 1 caída y 0:00 de control.",
    );
  });

  it("cabecera: apellidos, cifras finales en el primer render y reloj del asalto", () => {
    const html = render();
    // the faces are <div>s (FighterHeadshot): cut at the svg, not at the first </div>
    const now = /class="film__now">([\s\S]*?)<svg/.exec(html)?.[1] ?? "";
    expect(text(now)).toMatch(/Makhachev 18 .*R2 1:20.* Ejemplar 16/);
  });

  it("caras: cuatro (cabecera y leyenda), decorativas, la de sin foto con silueta", () => {
    const html = render();
    expect(html.match(/class="pf pf--(red|blue) film__av film__av--[rb]( film__av--s)?" aria-hidden="true"/g)).toHaveLength(4);
    expect(html).toContain("islam.png");
    expect(html).toMatch(/silueta|silhouette/i);
  });

  it("separadores de asalto: solo los que el reloj ya alcanzó (R1 y R2 de 3)", () => {
    const html = render({ scheduledRounds: 3 });
    expect(html.match(/class="rsep"/g)).toHaveLength(2);
    expect(text(html)).not.toMatch(/\bR3\b/);
  });

  it("línea de ahora solo en directo", () => {
    expect(render({ live: true })).toContain('class="film__nowline ease"');
    expect(render({ live: false })).not.toContain("film__nowline");
  });

  it("roja continua y azul discontinua", () => {
    const html = render();
    expect(html).toMatch(/<polyline class="film__line film__line--r"(?![^>]*dasharray)[^>]*>/);
    expect(html).toMatch(/<polyline class="film__line film__line--b"[^>]*stroke-dasharray="7 4"/);
  });

  it("vocabulario de DESIGN: nada de «En vivo» ni de predicciones", () => {
    const t = text(render({ live: true }));
    expect(t).not.toMatch(/en vivo|predicci|acierta/i);
  });

  it("fuente: las cabezas se vuelven a montar cuando cambia el tope del eje (no se deslizan desde la escala vieja)", () => {
    // React keys never reach the markup (vitest runs in node): read the source.
    // Lines, marks and grid jump to a new Y scale at once; a head that kept its
    // element would slide 300 ms from the old-scale position, loose from its line.
    const src = readFileSync(join(process.cwd(), "src/components/live/live-film.tsx"), "utf8");
    for (const corner of ["r", "b"]) {
      expect(src).toMatch(
        new RegExp(`<g\\s+key=\\{\`h${corner}-\\$\\{ymax\\}\`\\}\\s+className="film__head film__head--${corner} ease"`),
      );
    }
  });

  it("CSS: el texto de la película no baja de 12 px en pantalla (DESIGN: también dentro de los SVG)", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");
    // the SVG scales from its 440-unit viewBox to the column (screen − 2 × 16 px gutter)
    for (const screen of [360, 390, 480, 600, 768]) {
      const column = screen - 32;
      for (const selector of [".dir .film__svg text", ".dir .film__svg .rl", ".dir .film__svg .fm__n"]) {
        const px = (cssFontSizePx(css, selector, screen) * column) / 440;
        expect(px, `${selector} a ${screen} px`).toBeGreaterThanOrEqual(12);
      }
      // the score line is HTML: its own size, not scaled
      expect(cssFontSizePx(css, ".dir .film__sd", screen), `.film__sd a ${screen} px`).toBeGreaterThanOrEqual(12);
    }
  });

  it("fuente: no toca fight-timeline.tsx ni fight-grip-live", () => {
    const src = readFileSync(join(process.cwd(), "src/components/live/live-film.tsx"), "utf8");
    const imports = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    expect(imports.filter((i) => /fight-grip-live|components\/fight\/fight-timeline/.test(i))).toEqual([]);
  });
});

/** The last value the sheet gives `prop` on `selector` at a screen width, from its own rules only. */
function cssDecl(css: string, selector: string, prop: string, screen: number): string | null {
  let value: string | null = null;
  for (const rule of cssRules(css)) {
    if (rule.otherMedia || !rule.selectors.includes(selector)) continue;
    if (screen < rule.minWidth || (rule.maxWidth != null && screen > rule.maxWidth)) continue;
    const m = new RegExp(`(?:^|;|\\s)${prop}:\\s*([^;]+)`).exec(rule.body);
    if (m) value = m[1].trim();
  }
  return value;
}

const ids = (html: string) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);

// s22 (3-dic, the owner chose option D of maqueta-pelicula): on phones the score
// line and the chart go right under the player; legend and note stay below.
describe("LiveFilm · la tira del móvil (opción D)", () => {
  const strip = (props: Partial<Parameters<typeof LiveFilm>[0]> = {}) => render({ part: "strip", ...props });

  it("tira: marcador y gráfica, sin leyenda ni nota, y el enlace «Leyenda y detalle, más abajo ↓» al bloque de abajo", () => {
    const html = strip();
    expect(html.startsWith('<div class="fstrip">')).toBe(true);
    expect(html).toContain('class="film__now"');
    expect(html).toMatch(/<svg class="film__svg"[^>]*role="img"/);
    expect(html).not.toContain("film__leg");
    expect(html).not.toContain("film__nota");
    expect(text(html)).toContain("La película");
    expect(html).toMatch(/<a class="fstrip__more" href="#pelicula-detalle">Leyenda y detalle, más abajo ↓<\/a>/);
    // the target is the heading of the full film's block, not the film itself
    expect(ids(render())).not.toContain("pelicula-detalle");
    const band = readFileSync(join(process.cwd(), "src/components/live/live-stats-band.tsx"), "utf8");
    expect(band).toMatch(/<BlockHead\s+id=\{FILM_DETAIL_ID\}\s+title="La película"/);
    expect(band).toMatch(/<div className="blk-h" id=\{id\}>/);
  });

  it("tira: los mismos datos que la película entera (cifras, reloj, marcas, etiqueta)", () => {
    const full = render({ live: true });
    const html = strip({ live: true });
    const label = (h: string) => /<svg[^>]*role="img"[^>]*aria-label="([^"]*)"/.exec(h)?.[1];
    expect(label(html)).toBe(label(full));
    // [reloj] 6-dic: live, the clock says the time LEFT (3:40 of R2), as the scoreboard; it was «R2 1:20» (played)
    expect(text(/class="film__now">([\s\S]*?)<svg/.exec(html)?.[1] ?? "")).toMatch(/Makhachev 18 .*R2 3:40 quedan.* Ejemplar 16/);
    expect(html.match(/class="fm fm--/g)).toHaveLength(4);
    expect(html).toContain('class="film__nowline ease"');
  });

  it("ids: la tira y la película entera conviven en la página sin repetir ninguno", () => {
    const all = [...ids(strip()), ...ids(render())];
    expect(all.length).toBeGreaterThan(3);
    expect(new Set(all).size).toBe(all.length);
    // and the strip's url(#…) point at its own defs
    const refs = [...strip().matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const r of refs) expect(ids(strip())).toContain(r);
  });

  it("[t6-4] tira: lleva la línea de las pastillas («Asaltos con más golpes: …») entre la gráfica y el enlace; la película entera, no", () => {
    const line = createElement("p", { className: "rd-l" }, "Asaltos con más golpes: Topuria 0 · Luna 2");
    const html = strip({ roundsLegend: line });
    expect(html).toMatch(/<\/figure><p class="rd-l">Asaltos con más golpes: Topuria 0 · Luna 2<\/p><a class="fstrip__more"/);
    expect(render({ roundsLegend: line })).not.toContain("rd-l");
    // without it, the strip of always
    expect(strip({ roundsLegend: null })).toBe(strip());
  });

  it("[t6-4] CSS: la línea de las pastillas no añade alto a la línea de estado en ningún ancho", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-cabecera.css"), "utf8");
    // ≤ 900 px: hidden in the state line (the copy under the player is the one shown: [n-18], with
    // the longer legend the gap between the pills and ESPN's figure, 174 px at 601, cut the figures)
    for (const w of [900, 768, 601, 600, 390, 360]) {
      expect(cssDecl(css, ".dir .st .rd-l", "display", w), `a ${w}`).toBe("none");
      expect(cssDecl(css, ".dir .st__r", "grid-template-areas", w), `a ${w}`).toBe('"lb lb" "rd n"');
      // the same two rows everywhere: never a third one
      expect(cssDecl(css, ".dir .st__r", "grid-template-rows", w), `a ${w}`).toBe(".9rem 2.125rem");
    }
    // ≥ 901 px: under the pills. Its third row (a long pair of surnames) is taken back by the
    // margin, so the state line only ever counts two.
    for (const w of [1440, 901]) {
      expect(cssDecl(css, ".dir .st .rd-l", "display", w), `a ${w}`).toBeNull();
      expect(cssDecl(css, ".dir .st .rd-l", "min-height", w), `a ${w}`).toBe("3.9em");
      expect(cssDecl(css, ".dir .st .rd-l", "margin-bottom", w), `a ${w}`).toBe("-1.3em");
    }
  });

  // [n-18] «Asaltos con más golpes: Prochazka 2 · Stirling 1» takes 314 px and the strip has 288
  // at 320. The strip is UNDER the player, so there the line may take a second row, never an ellipsis.
  it("[n-18] CSS: bajo el vídeo (≤ 900 px) la línea salta de renglón en vez de cortarse", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-cabecera.css"), "utf8");
    // The line and its note wrap; only the state line (≥ 901 px), with no height to spare, cuts
    // its note, and there the tie-breaks' detail gives way, never the warning.
    for (const w of [1440, 901, 768, 390]) {
      expect(cssDecl(css, ".dir .rd-l > span", "white-space", w), `a ${w}`).toBeNull();
      expect(cssDecl(css, ".dir .rd-l > span", "text-overflow", w), `a ${w}`).toBeNull();
      expect(cssDecl(css, ".dir .st .rd-l__t", "text-overflow", w), `a ${w}`).toBe("ellipsis");
      expect(cssDecl(css, ".dir .st .rd-l__w", "flex", w), `a ${w}`).toBe("none");
    }
  });

  it("[n-18] CSS: de 601 a 900 px la línea tiene su propia fila (.rd-under), justo debajo del vídeo; fuera de ahí, no se ve", () => {
    const head = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-cabecera.css"), "utf8");
    const page = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pagina.css"), "utf8");
    const areas = (w: number) => cssDecl(page, ".dir .ahora__g:has(> .rd-under)", "grid-template-areas", w);
    for (const w of [900, 768, 601]) {
      expect(cssDecl(head, ".dir .rd-under", "display", w), `a ${w}`).toBe("block");
      expect(cssDecl(head, ".dir .rd-under", "grid-area", w), `a ${w}`).toBe("under");
      expect(areas(w), `a ${w}`).toBe('"ev" "head" "duel" "tv" "under" "pr"');
    }
    for (const w of [1440, 901, 600, 390]) {
      expect(cssDecl(head, ".dir .rd-under", "display", w), `a ${w}`).toBe("none");
      expect(areas(w), `a ${w}`).toBeNull();
    }
  });

  it("tira sin muestras → null (no deja un título «La película» vacío bajo el vídeo)", () => {
    expect(strip({ samples: [] })).toBe("");
  });

  it("CSS: la tira solo se ve a ≤ 600 px, en el área film; ahí la película de abajo pierde marcador y gráfica", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");
    for (const w of [1440, 1024, 900, 768, 601]) {
      expect(cssDecl(css, ".dir .fstrip", "display", w), `tira a ${w}`).toBe("none");
      expect(cssDecl(css, ".dir .datos__b .film:not(.film--strip) > .film__svg", "display", w), `gráfica de abajo a ${w}`).toBeNull();
    }
    for (const w of [600, 390, 360]) {
      expect(cssDecl(css, ".dir .fstrip", "display", w), `tira a ${w}`).toBe("block");
      expect(cssDecl(css, ".dir .fstrip", "grid-area", w)).toBe("film");
      for (const part of ["film__now", "film__svg"]) {
        expect(cssDecl(css, `.dir .datos__b .film:not(.film--strip) > .${part}`, "display", w), `${part} de abajo a ${w}`).toBe("none");
      }
      // legend and note stay
      expect(cssDecl(css, ".dir .datos__b .film:not(.film--strip) > .film__leg", "display", w)).toBeNull();
    }
    // the link is a 44 px touch target with legible text
    expect(cssDecl(css, ".dir .fstrip__more", "min-height", 390)).toBe("44px");
    expect(cssFontSizePx(css, ".dir .fstrip__more", 390)).toBeGreaterThanOrEqual(12);
  });

  it("CSS: a ≤ 600 px «La película» sale UNA vez: el título del bloque de abajo se oculta si lleva la película", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");
    const sel = ".dir .datos__b > .blk-h:has(+ .film) > h3";
    for (const w of [600, 390, 360]) expect(cssDecl(css, sel, "display", w), `a ${w}`).toBe("none");
    for (const w of [1440, 768, 601]) expect(cssDecl(css, sel, "display", w), `a ${w}`).toBeNull();
  });

  it("CSS: a ≤ 600 px la rejilla de AHORA pone la tira justo DEBAJO del vídeo y antes de las cuotas, solo si hay tira", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pagina.css"), "utf8");
    const areas = (sel: string, w: number) =>
      (cssDecl(css, sel, "grid-template-areas", w) ?? "").match(/"[^"]*"/g)?.map((a) => a.replace(/"/g, ""));
    expect(areas(".dir .ahora__g:has(> .fstrip)", 390)).toEqual(["ev", "head", "duel", "tv", "film", "pr"]);
    expect(areas(".dir .ahora__g:has(> .fstrip)", 768)).toBeUndefined();
    // without the strip the phone grid is the old one (no empty row, no extra gap)
    expect(areas(".dir .ahora__g", 390)).toEqual(["ev", "head", "duel", "tv", "pr"]);
    // desktop untouched
    expect(areas(".dir .ahora__g", 1440)).toEqual(["ev ev", "head head", "duel tv", "duel pr"]);
  });

  it("fuente: page.tsx pinta la tira en AHORA, después del reproductor (.tvw) y antes de las cuotas, con las mismas props", () => {
    const src = readFileSync(join(process.cwd(), "src/app/en-vivo/page.tsx"), "utf8");
    const grid = src.indexOf('<div className="wrap ahora__g">');
    const tvw = src.indexOf('<div className="tvw">', grid);
    // [t6-4] the strip also carries the pills' line on phones (roundsLegend)
    const stripAt = src.indexOf('<LiveFilm {...filmProps} part="strip" roundsLegend={underLegend} />', grid);
    const odds = src.indexOf("<LivePrediction", grid);
    const sectionEnd = src.indexOf("</section>", grid);
    expect(grid).toBeGreaterThan(0);
    expect(tvw).toBeGreaterThan(grid);
    expect(stripAt).toBeGreaterThan(tvw);
    expect(odds).toBeGreaterThan(stripAt);
    expect(sectionEnd).toBeGreaterThan(odds);
    // one set of props for both: the strip can never show another fight or another clock
    expect(src).toContain("const film = filmProps ? <LiveFilm {...filmProps} /> : null;");
    expect(src.match(/<LiveFilm\b/g)).toHaveLength(2);
  });
});

// [pelicula] [reloj] 6-dic-2026 · the owner's picks for the film (mock-ups
// docs/experiments/2026-12-06-fallos-1105/directo-2-pelicula.html option 2
// without the faint line, directo-3-reloj.html option 1). Real data: fight
// 21254 of the 1105 (src/lib/__fixtures__/film-21254.ts).
describe("LiveFilm · barritas por asalto y reloj «quedan» (1105, 21254)", () => {
  const A = fighter(ANDRUSCA, "Pavel Andrusca");
  const O = fighter(OSMANLI, "Mahammadali Osmanli");
  const film = (n: number, props: Partial<Parameters<typeof LiveFilm>[0]> = {}) =>
    renderToStaticMarkup(createElement(LiveFilm, { samples: FILM_21254.slice(0, n), red: A, blue: O, ...props }));
  const clk = (html: string) => text(/<p class="film__clk[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "").trim();

  it("en directo, el reloj de la película dice lo que QUEDA, como el marcador: 16:03:12Z → «R3 1:48 quedan»", () => {
    const html = film(35, { live: true });
    expect(clk(html)).toBe("R3 1:48 quedan");
    expect(/<svg[^>]*role="img"[^>]*aria-label="([^"]*)"/.exec(html)?.[1]).toMatch(
      /^Muestras reales de ESPN hasta el asalto 3, quedan 1:48\. /,
    );
  });

  it("en directo, las marcas también dicen lo que queda; terminado, el tiempo jugado (formato oficial)", () => {
    const live = renderToStaticMarkup(createElement(LiveFilm, { samples: SAMPLES, red: RED, blue: BLUE, live: true }));
    const titles = [...live.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1]);
    // takedown at 3:50 of R1: 3:50 left (1:10 played)
    expect(titles).toContain("Derribo de Makhachev · R1, quedan 3:50");
    expect(titles).not.toContain("Derribo de Makhachev · R1 1:10");
  });

  // [reloj] fix 6-dic (revisión): in the break ESPN's clock is «-» and the scoreboard says
  // «Asalto 1» and «—»; the film said «R1 0:00 quedan» (240 of 1957 passes of 6 nights disagreed).
  // [b-descanso] 7-dic (the owner): «R1 Descanso», not «R1 —», as the scoreboard's «Asalto 1 · Descanso».
  it("en directo, en el descanso (ESPN «End R1», «-»): «R1 Descanso» sin «quedan», como el marcador", () => {
    const html = film(12, { live: true }); // row 11: STATUS_END_OF_ROUND, period 1, «-»
    expect(clk(html)).toBe("R1 Descanso");
    // stacked under «R1» on the phone (directo-pelicula.css; e2e directo-jueces «no pisa las cifras»)
    expect(html).toContain('class="film__clk film__clk--rest"');
    expect(film(13, { live: true })).not.toContain("film__clk--rest");
    const aria = /<svg[^>]*role="img"[^>]*aria-label="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(aria).toMatch(/^Muestras reales de ESPN hasta el asalto 1\. /);
    expect(aria).not.toContain("quedan");
    // and back on: R2 4:59 quedan
    expect(clk(film(13, { live: true }))).toBe("R2 4:59 quedan");
  });

  // [e-ko-mitad] (the owner, 7-dic): a KO frozen at «End R2 · 4:15»: the film's clock is no clock.
  it("e-ko-mitad: en directo, ESPN parado en «End R2 · 4:15» → «Fin del R2 esperando a ESPN», sin «quedan»", () => {
    const samples = FILM_21254.slice(0, 13);
    samples[12] = { ...samples[12], statusName: "STATUS_END_OF_ROUND", displayClock: "4:15" };
    // Review 7-dic: a stoppage once ESPN has held it 90 s (stoppageHeld); before, the clock as before.
    const ko = parseEventTimestamp(samples[12].sampledAt)!.getTime();
    const early = renderToStaticMarkup(createElement(LiveFilm, { samples, red: A, blue: O, live: true, now: new Date(ko + 30_000) }));
    expect(clk(early)).toBe("R2 4:15 quedan");
    const html = renderToStaticMarkup(createElement(LiveFilm, { samples, red: A, blue: O, live: true, now: new Date(ko + 90_000) }));
    expect(clk(html)).toBe("Fin del R2 esperando a ESPN");
    expect(html).toContain('class="film__clk film__clk--rest"');
    const aria = /<svg[^>]*role="img"[^>]*aria-label="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(aria).not.toContain("quedan");
    // Codex review (R3): the ingest down right after the «End» (lastPass, the row's updated_at): no stoppage.
    const iso = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(".000Z", "+00");
    const down = renderToStaticMarkup(
      createElement(LiveFilm, { samples, red: A, blue: O, live: true, now: new Date(ko + 300_000), lastPass: iso(ko + 10_000) }),
    );
    expect(clk(down)).toBe("R2 4:15 quedan");
    // [n-20] The same «End R2 · 4:15», held, but the fight is stopped by a foul: the clock waits, nothing ended.
    const pause = { reason: "low_blow", round: 2, clock: "4:15" };
    const foul = renderToStaticMarkup(
      createElement(LiveFilm, { samples, red: A, blue: O, live: true, now: new Date(ko + 300_000), pause }),
    );
    expect(clk(foul)).toBe("R2 4:15 quedan");
  });

  // [reloj] fix 6-dic (revisión): once over, the film's clock is the OFFICIAL one when there is a
  // record (the scoreboard's «R2 · 4:03»), never ESPN's last sample (21252 of the 1105: KO at
  // R2 4:03, last sample 3:46), and «final» only next to that official time.
  it("combate terminado con acta (resultado): el tiempo oficial con «final», como el «R3 · 5:00» del marcador", () => {
    expect(clk(film(42, { live: false, endRound: 3, endTime: "5:00" }))).toBe("R3 5:00 final");
    // a KO between two samples: the record, not the last sample (row 34 is R3 with 3:12 played)
    expect(clk(film(35, { live: false, endRound: 3, endTime: "3:30" }))).toBe("R3 3:30 final");
  });

  it("combate terminado SIN acta (sellando): el tiempo de la última muestra, sin una palabra que afirme «final»", () => {
    expect(clk(film(42, { live: false }))).toBe("R3 5:00");
    expect(clk(film(35, { live: false, endRound: 3, endTime: null }))).toBe("R3 3:12");
  });

  it("debajo de la gráfica, una fila por asalto con sus dos barras (llena = sig., clara = totales) y «14/24»", () => {
    const html = film(42);
    const rb = /<div class="film__rb">([\s\S]*?)<\/ol><\/div>/.exec(html)?.[0] ?? "";
    expect(rb).not.toBe("");
    // after the chart, before the legend
    expect(html.indexOf('class="film__rb"')).toBeGreaterThan(html.indexOf("</svg>", html.indexOf('class="film__svg"')));
    expect(html.indexOf('class="film__rb"')).toBeLessThan(html.indexOf('class="film__leg"'));
    expect(text(rb)).toContain("Golpes por asalto · sig. / totales");
    expect(rb.match(/class="film__rbc"/g)).toHaveLength(3);
    expect(rb.match(/class="film__rbt film__rbt--r"/g)).toHaveLength(3);
    expect(rb.match(/class="film__rbt film__rbt--b"/g)).toHaveLength(3);
    const figures = [...rb.matchAll(/<b>(\d+)<\/b><small>\/(\d+)<\/small>/g)].map((m) => `${m[1]}/${m[2]}`);
    // [t6-4] review 8-dic: Osmanli's R2 burst, dropped 4 s into the R3, counts in the R2
    expect(figures).toEqual(["14/24", "17/72", "18/27", "17/57", "5/15", "8/33"]);
    // one scale: Osmanli's 72 of R1 is the full cell; Andrusca's R1 track 24/72, filled 14/24
    expect(rb).toContain('style="width:100%"><i style="width:23.6%"');
    expect(rb).toContain('style="width:33.3%"><i style="width:58.3%"');
    // a screen reader hears a sentence per round, not loose figures
    expect(text(rb)).toContain("Asalto 1: Andrusca 14 golpes significativos de 24; Osmanli 17 de 72.");
  });

  it("SIN la línea tenue de los totales: la gráfica sigue con dos líneas y su eje de significativos", () => {
    const html = film(42);
    expect(html.match(/<polyline /g)).toHaveLength(2);
    expect(html).not.toMatch(/tot\.|no sig\./);
    // the Y axis tops at 60 (sig. 42), not at 180 (totals 162)
    expect(html).toMatch(/<text[^>]*>60<\/text>/);
    expect(html).not.toMatch(/<text[^>]*>180<\/text>/);
    // the score line keeps its two figures, no «de N totales» (only the bars were added)
    expect(text(/class="film__now">([\s\S]*?)<svg/.exec(html)?.[1] ?? "")).not.toMatch(/totales/);
  });

  it("en directo, solo los asaltos empezados; la leyenda explica la barra", () => {
    expect(film(12, { live: true }).match(/class="film__rbc"/g)).toHaveLength(1);
    expect(text(film(42))).toContain("barra llena = sig. · clara = totales");
  });

  it("sin golpes totales de ESPN: barra solo de significativos, sin «/n» ni la clave de la clara", () => {
    const html = render();
    expect(text(html)).toContain("Golpes significativos por asalto");
    expect(html).not.toMatch(/<small>\/\d+<\/small>/);
    expect(text(html)).not.toContain("clara = totales");
  });

  it("la tira del móvil lleva las barritas bajo su gráfica (la película de abajo las oculta a ≤ 600 px)", () => {
    const strip = film(42, { part: "strip" });
    expect(strip).toContain('class="film__rb"');
    expect(strip.indexOf('class="film__rb"')).toBeLessThan(strip.indexOf("fstrip__more"));
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");
    for (const w of [600, 390, 320]) {
      expect(cssDecl(css, ".dir .datos__b .film:not(.film--strip) > .film__rb", "display", w), `a ${w}`).toBe("none");
    }
    expect(cssDecl(css, ".dir .datos__b .film:not(.film--strip) > .film__rb", "display", 1440)).toBeNull();
  });

  it("CSS: a ≤ 600 px el reloj sigue en dos líneas («R2 1:59» y debajo «quedan»): no llega a los apellidos", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");
    for (const w of [600, 390, 320]) {
      expect(cssDecl(css, ".dir .film__clk", "display", w), `a ${w}`).toBe("grid");
      expect(cssDecl(css, ".dir .film__clk", "grid-template-columns", w)).toBe("auto auto");
      expect(cssDecl(css, ".dir .film__clk small", "grid-column", w)).toBe("1 / -1");
    }
    // wider, the column of the mock-up: R2 / 1:59 / quedan
    expect(cssDecl(css, ".dir .film__clk", "display", 1440)).toBe("flex");
  });

  it("CSS: el texto nuevo (reloj «quedan», barritas) no baja de 12 px", () => {
    const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");
    for (const sel of [".dir .film__clk", ".dir .film__clk small", ".dir .film__rbh", ".dir .film__rbn", ".dir .film__rbr", ".dir .film__rbr small"]) {
      for (const w of [1440, 390, 320]) {
        expect(cssFontSizePx(css, sel, w), `${sel} a ${w}`).toBeGreaterThanOrEqual(12);
      }
    }
  });
});
