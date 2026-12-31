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

// «La película» of /en-vivo with the fight on. Since 31-dic-2026 it is FightFilm, the one of
// /fights/[id] (its own drawing is guarded in fight-film.test.ts): here, what is only of the live
// page: the clock, the end, the figures' photos and the strip of the phone.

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

const BASE = { fightId: 1, scheduledRounds: 3, weightClass: "Lightweight", endRound: null, endTime: null };

const render = (props: Partial<Parameters<typeof LiveFilm>[0]> = {}) =>
  renderToStaticMarkup(createElement(LiveFilm, { ...BASE, samples: SAMPLES, red: RED, blue: BLUE, ...props }));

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

  it("es la película de la ficha (.pfilm); del dibujo viejo no queda nada", () => {
    const html = render({ live: true });
    expect(html).toContain('class="pfilm"');
    expect(html).toContain('class="pfilm__stage air"');
    expect(html).toContain('class="pfilm__pulse"');
    expect(html).not.toMatch(/class="film|[^p]film__/);
  });

  it("los luchadores: la foto de cuerpo del directo (bodies); sin ella, sin romperse", () => {
    const body = (n: string) => ({
      fullBodyUrl: `https://example.test/${n}-bio.png`,
      standingBodyUrl: null,
      standingBodyUrlL: null,
      standingBodyUrlR: null,
    });
    const html = render({ live: true, bodies: { red: body("islam"), blue: body("pedro") } });
    expect(html).toContain("islam-bio.png");
    expect(html).toContain("pedro-bio.png");
    for (const bodies of [null, { red: null, blue: null }]) {
      expect(render({ live: true, bodies }).match(/pfilm__fig/g)?.length).toBeGreaterThanOrEqual(2);
    }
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

// s22 (3-dic, the owner chose option D of maqueta-pelicula): on phones the player goes right
// under the video; the headline, the legend, the bars and the note stay below.
describe("LiveFilm · la tira del móvil (opción D)", () => {
  const strip = (props: Partial<Parameters<typeof LiveFilm>[0]> = {}) => render({ part: "strip", ...props });
  const css = readFileSync(join(process.cwd(), "src/app/en-vivo/directo-pelicula.css"), "utf8");

  it("tira: la misma película que la entera, con el enlace «Leyenda y detalle, más abajo ↓» al bloque de abajo", () => {
    const html = strip({ live: true });
    expect(html.startsWith('<div class="fstrip"><div class="blk-h"><h3>La película</h3></div><figure class="pfilm">')).toBe(true);
    const player = (h: string) => text(h.slice(h.indexOf('class="pfilm__player"')));
    expect(player(html)).toContain(player(render({ live: true })).trim());
    expect(html).toMatch(/<a class="fstrip__more" href="#pelicula-detalle">Leyenda y detalle, más abajo ↓<\/a>/);
    expect(render()).not.toContain('id="pelicula-detalle"');
    const band = readFileSync(join(process.cwd(), "src/components/live/live-stats-band.tsx"), "utf8");
    expect(band).toMatch(/<BlockHead\s+id=\{FILM_DETAIL_ID\}\s+title="La película"/);
    expect(band).toMatch(/<div className="blk-h" id=\{id\}>/);
  });

  it("ids: la tira y la película entera conviven en la página sin repetir ninguno", () => {
    const html = renderToStaticMarkup(
      createElement("div", null, createElement(LiveFilm, { ...BASE, samples: SAMPLES, red: RED, blue: BLUE, part: "strip" }),
        createElement(LiveFilm, { ...BASE, samples: SAMPLES, red: RED, blue: BLUE })),
    );
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect([...html.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1])).toEqual(ids);
  });

  it("CSS: un solo reproductor a cada ancho: a ≤ 600 px el de la tira (área film); más ancho, el de abajo", () => {
    const below = ".dir .datos__b .pfilm > .pfilm__player";
    for (const w of [1440, 1024, 900, 768, 601]) {
      expect(cssDecl(css, ".dir .fstrip", "display", w), `tira a ${w}`).toBe("none");
      expect(cssDecl(css, below, "display", w), `el de abajo a ${w}`).toBeNull();
      expect(cssDecl(css, ".dir .datos__b .pfilm__how", "display", w)).toBeNull();
    }
    for (const w of [600, 390, 360]) {
      expect(cssDecl(css, ".dir .fstrip", "display", w), `tira a ${w}`).toBe("block");
      expect(cssDecl(css, ".dir .fstrip", "grid-area", w)).toBe("film");
      expect(cssDecl(css, below, "display", w), `el de abajo a ${w}`).toBe("none");
      // «la barra de abajo» is not below there: the player is up in the strip
      expect(cssDecl(css, ".dir .datos__b .pfilm__how", "display", w)).toBe("none");
      // the strip is the player and nothing else of the film
      expect(cssDecl(css, ".dir .fstrip .pfilm > :not(.pfilm__player)", "display", w)).toBe("none");
    }
    expect(cssDecl(css, ".dir .fstrip__more", "min-height", 390)).toBe("44px");
    expect(cssFontSizePx(css, ".dir .fstrip__more", 390)).toBeGreaterThanOrEqual(12);
  });

  it("CSS: en el ordenador (≥ 901 px) la película va a todo lo ancho y delante de las cifras", () => {
    for (const w of [901, 1440]) {
      expect(cssDecl(css, ".dir .datos__g:has(> .datos__b > .pfilm)", "grid-template-columns", w), `a ${w}`).toBe("minmax(0,1fr)");
      expect(cssDecl(css, ".dir .datos__g > .datos__b:has(> .pfilm)", "order", w), `a ${w}`).toBe("-1");
    }
    expect(cssDecl(css, ".dir .datos__g > .datos__b:has(> .pfilm)", "order", 600)).toBeNull();
  });

  it("CSS: a ≤ 600 px «La película» sale UNA vez: el título del bloque de abajo se oculta si lleva la película", () => {
    const sel = ".dir .datos__b > .blk-h:has(+ .pfilm) > h3";
    for (const w of [600, 390, 360]) expect(cssDecl(css, sel, "display", w), `a ${w}`).toBe("none");
    for (const w of [1440, 768, 601]) expect(cssDecl(css, sel, "display", w), `a ${w}`).toBeNull();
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

// [reloj] 6-dic-2026 (docs/experiments/2026-12-06-fallos-1105/directo-3-reloj.html, option 1): one
// clock with the scoreboard. Real data: fight 21254 of the 1105 (lib/__fixtures__/film-21254.ts).
describe("LiveFilm · el reloj, el mismo que el marcador (1105, 21254)", () => {
  const film = (samples: FightTimelineSample[], props: Partial<Parameters<typeof LiveFilm>[0]> = {}) =>
    render({ samples, red: fighter(ANDRUSCA, "Pavel Andrusca"), blue: fighter(OSMANLI, "Mahammadali Osmanli"), ...props });
  const first = (n: number) => FILM_21254.slice(0, n);
  const clk = (html: string) =>
    text((/<p class="pfilm__clk[^"]*"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "").replace(/<span class="sr-only">[^<]*<\/span>/, "")).trim();

  it("en directo dice lo que QUEDA; en el descanso, «Descanso» sin «quedan»", () => {
    expect(clk(film(first(35), { live: true }))).toBe("Asalto 3 1:48 quedan");
    expect(clk(film(first(12), { live: true }))).toBe("Asalto 1 Descanso");
    expect(clk(film(first(13), { live: true }))).toBe("Asalto 2 4:59 quedan");
  });

  it("e-ko-mitad y n-20: «End R2 · 4:15» parado 90 s → «Fin del R2 esperando a ESPN»; con la ingesta caída o parado por falta, no", () => {
    const samples = first(13);
    samples[12] = { ...samples[12], statusName: "STATUS_END_OF_ROUND", displayClock: "4:15" };
    const ko = parseEventTimestamp(samples[12].sampledAt)!.getTime();
    const at = (ms: number, props: Partial<Parameters<typeof LiveFilm>[0]> = {}) =>
      clk(film(samples, { live: true, now: new Date(ko + ms), ...props }));
    expect(at(30_000)).toBe("Asalto 2 4:15 quedan");
    expect(at(90_000)).toBe("Fin del R2 esperando a ESPN");
    const lastPass = new Date(ko + 10_000).toISOString().replace("T", " ").replace(".000Z", "+00");
    expect(at(300_000, { lastPass })).toBe("Asalto 2 4:15 quedan");
    expect(at(300_000, { pause: { reason: "low_blow", round: 2, clock: "4:15" } })).toBe("Asalto 2 4:15 quedan");
  });

  it("sellando (terminado, sin acta): el tiempo jugado, sin «quedan», aunque la última muestra siga en juego", () => {
    expect(first(35).at(-1)!.state).toBe("in");
    expect(clk(film(first(35), { live: false }))).toBe("Asalto 3 3:12");
    // half a record: the round has come, the time has not
    expect(clk(film(first(35), { live: false, endRound: 3, endTime: null }))).toBe("Asalto 3 3:12");
  });

  it("resultado: el tiempo del acta y la placa del final; en combate, ninguna, aunque llegue un acta suelta", () => {
    const acta = { endRound: 3, endTime: "3:30", method: "KO/TKO", winnerId: OSMANLI };
    const over = film(first(35), { live: false, ...acta });
    expect(clk(over)).toMatch(/^Asalto 3 3:30/);
    expect(over).toContain("pfilm__fin--b");
    const on = film(first(35), { live: true, ...acta });
    expect(clk(on)).toBe("Asalto 3 1:48 quedan");
    expect(on).not.toContain("pfilm__fin");
  });

  it("en directo, solo los asaltos empezados", () => {
    expect(film(first(12), { live: true }).match(/class="pfilm__rbc"/g)).toHaveLength(1);
    expect(film(first(35), { live: true }).match(/class="pfilm__rbc"/g)).toHaveLength(3);
  });
});
