import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveFilm } from "@/components/live/live-film";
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

type CssRule = { selectors: string[]; body: string; maxWidth: number | null; otherMedia: boolean };

/** Flat list of the rules of a stylesheet, in source order, with the max-width of their @media. */
function cssRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  const walk = (src: string, maxWidth: number | null, otherMedia: boolean) => {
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
        const mw = /max-width:\s*(\d+)px/.exec(prelude);
        walk(body, mw ? Number(mw[1]) : maxWidth, otherMedia || !mw);
      } else if (prelude.startsWith("@layer")) {
        walk(body, maxWidth, otherMedia);
      } else if (!prelude.startsWith("@")) {
        rules.push({ selectors: prelude.split(",").map((s) => s.trim()), body, maxWidth, otherMedia });
      }
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ""), null, false);
  return rules;
}

/** The font size (px) the cascade gives `selector` at a screen width, from its own rules only. */
function cssFontSizePx(css: string, selector: string, screen: number): number {
  let size = NaN;
  for (const rule of cssRules(css)) {
    if (rule.otherMedia || !rule.selectors.includes(selector)) continue;
    if (rule.maxWidth != null && screen > rule.maxWidth) continue;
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
    expect(html.match(/class="film__av film__av--[rb]( film__av--s)?" aria-hidden="true"/g)).toHaveLength(4);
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
