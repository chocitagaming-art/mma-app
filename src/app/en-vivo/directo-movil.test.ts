import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BroadcastBand } from "@/components/playback/broadcast-band";
import { BROADCAST_STATE_LABEL } from "@/lib/broadcast-state";

// T1 «directo en el móvil» (4-dic, the owner's calls):
// - d-15: the live film's score line on phones. The surname goes ON TOP across its half and reads
//   whole (never «…»), face + mark + figure under it, the clock between both corners; and the old
//   /fights header rules in retransmision.css no longer reach the live film (the 399 px one hid
//   every live face).
// - d-16: on phones, when the broadcast is NOT «En directo» the player closes AHORA (after the odds),
//   only with grid areas; with «En directo» the phone grid is the one of before.
// Real geometry (overflow, whole surnames at 320) is e2e's job; this pins the sheets' rules.

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const RETRANSMISION = read("src/app/retransmision.css");
const PELICULA = read("src/app/en-vivo/directo-pelicula.css");
const PAGINA = read("src/app/en-vivo/directo-pagina.css");

const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

// cssRules / cssFontSizePx / cssDecl: the same readers as components/live/live-film.test.ts.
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
  walk(noComments(css), null, false);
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

/** The last value the sheet gives `prop` on `selector` at a screen width, from its own rules only. */
function cssDecl(css: string, selector: string, prop: string, screen: number): string | null {
  let value: string | null = null;
  for (const rule of cssRules(css)) {
    if (rule.otherMedia || !rule.selectors.includes(selector)) continue;
    if (rule.maxWidth != null && screen > rule.maxWidth) continue;
    const m = new RegExp(`(?:^|;|\\s)${prop}:\\s*([^;]+)`).exec(rule.body);
    if (m) value = m[1].trim();
  }
  return value;
}

/** Every selector of a sheet with the body of its rule, inside ANY at-rule but @keyframes / @font-face. */
function everySelector(css: string): { selector: string; body: string; media: string }[] {
  const out: { selector: string; body: string; media: string }[] = [];
  const walk = (src: string, media: string) => {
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
      if (/^@(keyframes|font-face)/.test(prelude)) {
        // no selectors inside
      } else if (prelude.startsWith("@")) {
        walk(body, `${media} ${prelude}`.trim());
      } else {
        for (const selector of prelude.split(",")) out.push({ selector: selector.trim(), body, media });
      }
      i = j;
    }
  };
  walk(noComments(css), "");
  return out;
}

/** The grid areas, one string per row, that `selector` gets at a screen width (undefined: none). */
const areas = (selector: string, screen: number) =>
  (cssDecl(PAGINA, selector, "grid-template-areas", screen) ?? "").match(/"[^"]*"/g)?.map((a) => a.replace(/"/g, ""));

const PHONES = [320, 360, 390, 430, 600];
const WIDER = [601, 768, 1280];

describe("d-15 · la película del directo en el móvil", () => {
  it("d-15 · ninguna regla global de la película vieja alcanza a la película del directo", () => {
    const header = /^\.film__(now|sd|av|nm)\b/;
    const all = everySelector(RETRANSMISION);
    // unscoped: starts with the header's classes and is neither /fights' .film__tx nor .pfilm
    const loose = all.filter(({ selector }) => header.test(selector) && !/\.film__tx\b|\.pfilm\b/.test(selector));
    expect(loose.map((r) => r.selector)).toEqual([]);
    // the seven old rules are still there, scoped with :where(.pelea-film) (specificity 0,1,0 kept)
    const scoped = all.filter(({ selector }) => /^:where\(\.pelea-film\) \.film__(now|sd|av|nm)\b/.test(selector));
    expect(scoped.map((r) => r.selector.replace(":where(.pelea-film) ", "")).sort()).toEqual(
      [".film__av", ".film__av", ".film__av--b", ".film__av--r", ".film__nm", ".film__now", ".film__sd", ".film__sd--b"].sort(),
    );
    // no display:none on a face unless it is scoped to /fights
    const hidden = all.filter(
      ({ selector, body }) => /\.film__av\b[^ >+~]*$/.test(selector) && /(?:^|;|\s)display:\s*none/.test(body),
    );
    expect(hidden.length).toBeGreaterThan(0);
    for (const { selector } of hidden) expect(selector, selector).toMatch(/\.pelea-film\b|\.pfilm\b|\.film__tx\b/);
    // the 399 px one, word for word
    expect(noComments(RETRANSMISION)).toContain("@media (max-width:399px){:where(.pelea-film) .film__av{display:none}}");
  });

  it("d-15 · en el móvil el apellido va arriba y entero", () => {
    for (const w of PHONES) {
      expect(cssDecl(PELICULA, ".dir .film__sd", "display", w), `marcador a ${w}`).toBe("grid");
      expect(cssDecl(PELICULA, ".dir .film__now", "display", w), `línea a ${w}`).toBe("grid");
      // surname on top across the whole half, face + mark + figure under it (mirrored for blue)
      expect(cssDecl(PELICULA, ".dir .film__sd", "grid-template-areas", w)).toBe('"nm nm nm" "av mk num"');
      expect(cssDecl(PELICULA, ".dir .film__sd--b", "grid-template-areas", w)).toBe('"nm nm nm" "num mk av"');
      const nm = ".dir .film__sd > .film__nm";
      expect(cssDecl(PELICULA, nm, "grid-area", w)).toBe("nm");
      expect(cssDecl(PELICULA, nm, "white-space", w), `apellido a ${w}`).toBe("normal");
      expect(cssDecl(PELICULA, nm, "text-overflow", w), `«…» a ${w}`).toBe("clip");
      expect(cssDecl(PELICULA, nm, "overflow", w)).toBe("visible");
      expect(cssDecl(PELICULA, ".dir .film__sd > .film__av", "grid-area", w)).toBe("av");
      // the clock between both corners, across the two columns
      expect(cssDecl(PELICULA, ".dir .film__clk", "grid-column", w), `reloj a ${w}`).toBe("1 / -1");
      // the face is NOT hidden on the live film
      expect(cssDecl(PELICULA, ".dir .film__av", "display", w)).not.toBe("none");
      expect(cssDecl(PELICULA, ".dir .film__sd > .film__av", "display", w)).not.toBe("none");
    }
    for (const w of WIDER) {
      expect(cssDecl(PELICULA, ".dir .film__sd", "display", w), `marcador a ${w}`).toBe("flex");
      expect(cssDecl(PELICULA, ".dir .film__now", "display", w)).toBe("flex");
      expect(cssDecl(PELICULA, ".dir .film__nm", "white-space", w), `apellido a ${w}`).toBe("nowrap");
      expect(cssDecl(PELICULA, ".dir .film__sd > .film__nm", "white-space", w)).toBeNull();
      expect(cssDecl(PELICULA, ".dir .film__clk", "grid-column", w)).toBeNull();
    }
    // the narrowest phones: less width per letter, only below 360
    for (const w of [320, 359]) {
      expect(cssDecl(PELICULA, ".dir .film__sd > .film__nm", "font-stretch", w), `a ${w}`).toBe("100%");
      expect(cssDecl(PELICULA, ".dir .film__sd > .film__nm", "letter-spacing", w)).toBe(".02em");
    }
    for (const w of [360, 390, 600]) {
      expect(cssDecl(PELICULA, ".dir .film__sd > .film__nm", "font-stretch", w), `a ${w}`).toBeNull();
    }
  });

  it("d-15 · el apellido no baja de 12 px", () => {
    for (let w = 320; w <= 600; w += 10) {
      expect(cssFontSizePx(PELICULA, ".dir .film__sd", w), `.film__sd a ${w} px`).toBeGreaterThanOrEqual(12);
      // the surname inherits it: no rule of its own shrinks it
      for (const nm of [".dir .film__nm", ".dir .film__sd > .film__nm", ".dir .film__sd--b > .film__nm"]) {
        const own = cssFontSizePx(PELICULA, nm, w);
        if (!Number.isNaN(own)) expect(own, `${nm} a ${w} px`).toBeGreaterThanOrEqual(12);
      }
    }
  });
});

// scoped to the page: the loading skeleton (.dir.carga) has the same grid and no broadcast state
const NOT_LIVE = '.dir:not(.carga) .ahora__g:has(> .pr):not(:has(> .tvw [data-broadcast-state="live"]))';
const NOT_LIVE_NO_ODDS = '.dir:not(.carga) .ahora__g:not(:has(> .pr)):not(:has(> .tvw [data-broadcast-state="live"]))';
const NOT_LIVE_STRIP = '.dir:not(.carga) .ahora__g:has(> .fstrip):not(:has(> .tvw [data-broadcast-state="live"]))';

describe("d-16 · el vídeo cierra AHORA si no es «En directo»", () => {
  it("d-16 · sin \"En directo\" el vídeo cierra AHORA", () => {
    for (const w of [600, 390, 360]) {
      expect(areas(NOT_LIVE, w), `sin tira a ${w}`).toEqual(["ev", "head", "duel", "pr", "tv"]);
      // no odds: no empty "pr" row (a second gap) right above the player
      expect(areas(NOT_LIVE_NO_ODDS, w), `sin cuotas a ${w}`).toEqual(["ev", "head", "duel", "tv"]);
      expect(areas(NOT_LIVE_STRIP, w), `con tira a ${w}`).toEqual(["ev", "head", "duel", "film", "pr", "tv"]);
    }
    // with the strip both rules match: the one with the strip must win (later in the sheet, and
    // as specific: 0,6,0 each)
    const order = cssRules(PAGINA).map((r) => r.selectors.join(","));
    expect(order.indexOf(NOT_LIVE_STRIP)).toBeGreaterThan(order.indexOf(NOT_LIVE));
    expect(order.indexOf(NOT_LIVE)).toBeGreaterThan(order.indexOf(".dir .ahora__g:has(> .fstrip)"));
  });

  it("d-16 · a 601/768/900/1440 no cambia nada", () => {
    for (const w of [601, 768, 900, 1440]) {
      expect(areas(NOT_LIVE, w), `a ${w}`).toBeUndefined();
      expect(areas(NOT_LIVE_STRIP, w), `a ${w}`).toBeUndefined();
      expect(areas(NOT_LIVE_NO_ODDS, w), `a ${w}`).toBeUndefined();
    }
    expect(areas(".dir .ahora__g", 1440)).toEqual(["ev ev", "head head", "duel tv", "duel pr"]);
  });

  it("d-16 · el esqueleto de carga no lo coge: reserva el vídeo arriba, como «En directo»", () => {
    // every d-16 selector names the real page only; the skeleton keeps the base phone grid
    const d16 = cssRules(PAGINA).filter((r) => r.selectors.some((s) => s.includes("data-broadcast-state")));
    expect(d16.length).toBe(3);
    for (const rule of d16) for (const sel of rule.selectors) expect(sel.startsWith(".dir:not(.carga) ")).toBe(true);
    expect(areas(".dir .ahora__g", 390)).toEqual(["ev", "head", "duel", "tv", "pr"]);
  });

  it("d-16 · con \"En directo\" la rejilla del móvil es la de siempre", () => {
    expect(areas(".dir .ahora__g:has(> .fstrip)", 390)).toEqual(["ev", "head", "duel", "tv", "film", "pr"]);
    expect(areas(".dir .ahora__g", 390)).toEqual(["ev", "head", "duel", "tv", "pr"]);
    // the new rules only change areas: nothing else in them
    for (const rule of cssRules(PAGINA).filter((r) => r.selectors.some((s) => s.includes("data-broadcast-state")))) {
      expect(rule.maxWidth).toBe(600);
      const props = [...rule.body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
      expect(props).toEqual(["grid-template-areas"]);
    }
  });

  it("d-16 · la condición es la etiqueta roja", () => {
    // the sheet asks for [data-broadcast-state="live"] inside .tvw ...
    expect(noComments(PAGINA)).toContain('.tvw [data-broadcast-state="live"]');
    // ... the band paints exactly that attribute, from its state ...
    const band = read("src/components/playback/broadcast-band.tsx");
    expect(band).toMatch(/data-broadcast-state=\{state\}/);
    expect(BROADCAST_STATE_LABEL.live).toBe("En directo");
    const render = (state: "live" | "replay" | "video" | "premiere") =>
      renderToStaticMarkup(
        createElement(
          BroadcastBand,
          // children go as createElement's third argument (react/no-children-prop)
          { state, title: "UFC 333", brand: "Retransmisión oficial", source: "UFC (fuente YouTube)" } as Parameters<
            typeof BroadcastBand
          >[0],
          createElement("div", { className: "player" }),
        ),
      );
    const live = render("live");
    expect(live).toContain('data-broadcast-state="live"');
    expect(live).toContain("bcast--live");
    expect(live).toContain("En directo");
    // ... and only for a real live: a replay, a premiere or a plain video keep the grey tag
    for (const state of ["replay", "premiere", "video"] as const) {
      const html = render(state);
      expect(html).toContain(`data-broadcast-state="${state}"`);
      expect(html).not.toContain('data-broadcast-state="live"');
      expect(html).not.toContain("En directo");
    }
    // ... inside .tvw on /en-vivo: the embed gets the (fixture-aware) state of the resolved video
    const page = read("src/app/en-vivo/page.tsx");
    const tvw = page.indexOf('<div className="tvw">');
    const embed = page.indexOf("<EventLiveEmbed", tvw);
    expect(tvw).toBeGreaterThan(0);
    expect(embed).toBeGreaterThan(tvw);
    expect(page.slice(embed, page.indexOf("/>", embed))).toContain("state={eventVideo.state}");
    expect(page).toMatch(/const eventVideo = withFixtureSignal\(\s*resolveEventVideo\(/);
    expect(read("src/components/event-live-embed.tsx")).toMatch(/<BroadcastBand\s+state=\{state\}/);
  });

  it("d-16 · ni order ni movimiento", () => {
    const css = noComments(PAGINA);
    expect(css).not.toMatch(/(?:^|[;{\s])order\s*:/);
    // nothing animates the move either
    expect(css).not.toMatch(/(?:^|[;{\s])(transition|animation)(-[\w-]+)?\s*:/);
  });
});
