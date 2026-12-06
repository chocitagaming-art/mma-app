import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { FILM_COLUMN, FILM_PRESETS, filmColumnWidth, filmPresetForColumn } from "@/lib/film-geometry";

// d-14 (d14-5): the guard of the `.pfilm` block of retransmision.css, the
// sheet of «La película» on /fights/[id].
//
// /en-vivo (.dir, LiveFilm) keeps its own CSS, and the few global `.film*`
// rules left (the d-5 label of the island) too: this block only speaks
// `.pfilm*`, so it can neither leak into /en-vivo nor be overridden by them. Its SVG text
// is 12 px and no media query lowers it; the server canvases (FILM_PRESETS)
// are shown one at a time by media queries written from that table, and this
// file reads the cascade back from the CSS and checks the text measures 12-15
// real px at the widths the reviewer asked for.

const CSS = readFileSync(join(process.cwd(), "src/app/retransmision.css"), "utf8").replace(/\r\n/g, "\n");
const START = "/* d-14 · la película de la ficha";
const END = "/* fin d-14 · la película de la ficha */";

function block(): string {
  const from = CSS.indexOf(START);
  const to = CSS.indexOf(END);
  expect(from, "falta el bloque d-14 en retransmision.css").toBeGreaterThan(-1);
  expect(to).toBeGreaterThan(from);
  return CSS.slice(from, to);
}

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

type Rule = { at: string[]; selectors: string[]; body: string; order: number };

/** A tiny CSS reader: style rules with the at-rules they sit in (no strings with braces in this block). */
function parse(css: string): Rule[] {
  const src = stripComments(css);
  const rules: Rule[] = [];
  const stack: string[] = [];
  let buf = "";
  let order = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      const head = buf.trim();
      buf = "";
      if (head.startsWith("@") || stack.some((s) => s.startsWith("@keyframes"))) {
        stack.push(head);
        continue;
      }
      const close = src.indexOf("}", i);
      rules.push({
        at: [...stack],
        selectors: head.split(",").map((s) => s.trim()),
        body: src.slice(i + 1, close).trim(),
        order: order++,
      });
      i = close;
    } else if (ch === "}") {
      stack.pop();
      buf = "";
    } else {
      buf += ch;
    }
  }
  return rules;
}

/**
 * Does a media prelude match a viewport? Both spellings: «(min-width:393px) and
 * (max-width:490px)» and the range syntax «(393px <= width < 491px)». Viewports
 * may be fractional (a zoomed or DPR-scaled window): that is where a pair like
 * max-width:392px / min-width:393px leaves a hole.
 */
function mediaMatches(at: string[], viewport: number): boolean {
  return queryMatches(at, "@media", viewport);
}

/** The same reader for the `@container` bands of the server canvases (the width of .pfilm__chart). */
function containerMatches(at: string[], column: number): boolean {
  return queryMatches(at, "@container", column);
}

function queryMatches(at: string[], kind: "@media" | "@container", viewport: number): boolean {
  return at
    .filter((a) => a.startsWith(kind))
    .every((a) => {
      const tests: boolean[] = [];
      for (const m of a.matchAll(/min-width:\s*(\d+(?:\.\d+)?)px/g)) tests.push(viewport >= Number(m[1]));
      for (const m of a.matchAll(/max-width:\s*(\d+(?:\.\d+)?)px/g)) tests.push(viewport <= Number(m[1]));
      // «393px <= width», «393px < width»
      for (const m of a.matchAll(/(\d+(?:\.\d+)?)px\s*(<=|<)\s*width\b/g)) {
        const n = Number(m[1]);
        tests.push(m[2] === "<=" ? n <= viewport : n < viewport);
      }
      // «width < 491px», «width >= 1100px»…
      for (const m of a.matchAll(/(?<![-\w])width\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)px/g)) {
        const n = Number(m[2]);
        tests.push({ "<=": viewport <= n, "<": viewport < n, ">=": viewport >= n, ">": viewport > n }[m[1]] as boolean);
      }
      if (tests.length === 0) return false; // not a width query: not used for the canvases
      return tests.every(Boolean);
    });
}

const specificity = (sel: string) => (sel.match(/[.:[]/g) ?? []).length;

/**
 * The server canvas the CSS shows in a column of `column` px, read from the cascade of the block (a
 * browser with container queries: the `@supports not` fallback is left out).
 */
function shownBy(rules: Rule[], column: number): string[] {
  return FILM_PRESETS.filter((p) => {
    let best: { spec: number; order: number; show: boolean } | null = null;
    for (const r of rules) {
      const display = /display:\s*(none|block)/.exec(r.body);
      if (!display) continue;
      if (r.at.some((a) => a.startsWith("@supports not"))) continue;
      if (r.at.some((a) => a.startsWith("@container")) && !containerMatches(r.at, column)) continue;
      for (const sel of r.selectors) {
        if (!new RegExp(`\\.pfilm__svg--${p.name}(?![\\w-])`).test(sel)) continue;
        const cand = { spec: specificity(sel), order: r.order, show: display[1] === "block" };
        if (!best || cand.spec > best.spec || (cand.spec === best.spec && cand.order > best.order)) best = cand;
      }
    }
    return best?.show ?? false;
  }).map((p) => p.name);
}

describe("pfilm-css · raíz y alcance", () => {
  it("CSS raíz: todos los selectores del bloque d-14 empiezan por .pfilm", () => {
    const bad = parse(block())
      .filter((r) => !r.at.some((a) => a.startsWith("@keyframes")))
      .flatMap((r) => r.selectors)
      .filter((s) => !s.startsWith(".pfilm"));
    expect(bad).toEqual([]);
  });

  it("0 coincidencias de '.dir' o '.film__' (ni la película vieja ni /en-vivo)", () => {
    const css = stripComments(block());
    expect(css).not.toMatch(/\.dir\b/);
    expect(css).not.toMatch(/\.film__/);
  });

  it("todo va en @layer components", () => {
    const outside = parse(block()).filter((r) => !r.at.some((a) => /^@layer\s+components$/.test(a)));
    expect(outside.map((r) => r.selectors.join(","))).toEqual([]);
  });

  it("keyframes pfilm-* (los keyframes son globales)", () => {
    const names = [...stripComments(block()).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).toMatch(/^pfilm-/);
  });

  it("hay @media (prefers-reduced-motion) y lo que se mueve va dentro de no-preference", () => {
    const rules = parse(block());
    expect(stripComments(block())).toMatch(/@media\s*\(prefers-reduced-motion/);
    const moving = rules.filter((r) => /(^|;)\s*(animation|transition)\s*:(?!\s*none)/.test(r.body));
    for (const r of moving) {
      expect(r.at.join(" "), r.selectors.join(",")).toMatch(/prefers-reduced-motion:\s*no-preference/);
    }
  });

  it("tema claro y oscuro: colores por token, ningún color fijo", () => {
    const css = stripComments(block());
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(/i);
    for (const token of ["--acc", "--blue", "--rule", "--plate-2", "--bg", "--ink"]) expect(css).toContain(`var(${token}`);
  });
});

describe("pfilm-css · 12 px", () => {
  it("CSS 12 px: '.pfilm__svg text' a 12px sin ninguna media query que lo baje", () => {
    const rules = parse(block());
    const base = rules.filter((r) => r.selectors.includes(".pfilm__svg text") && r.at.every((a) => a.startsWith("@layer")));
    expect(base).toHaveLength(1);
    expect(base[0].body).toMatch(/font:\s*600 12px var\(--f-display\)/);
    expect(base[0].body).toMatch(/font-stretch:\s*110%/);
    const lowered = rules.filter(
      (r) => r.at.some((a) => /^@(media|container)/.test(a)) && r.selectors.some((s) => s.startsWith(".pfilm__svg")) && /font/.test(r.body),
    );
    expect(lowered.map((r) => r.selectors.join(","))).toEqual([]);
  });

  // Codex (3-dic): the «R3» of the scoreboard clock was .72rem = 11,52 px, copied
  // from the mock-up and from /en-vivo (.film__clk keeps it: the live film is not touched).
  it("ningún texto del bloque d-14 baja de 12 px, tampoco fuera del SVG (el «R3» del reloj, .75rem)", () => {
    const sizes = parse(block())
      .filter((r) => !r.at.some((a) => a.startsWith("@keyframes")))
      .flatMap((r) =>
        [...r.body.matchAll(/font(?:-size)?:[^;]*?(\d*\.?\d+)(rem|px)/g)].map((m) => ({
          rule: r.selectors.join(","),
          px: Number(m[1]) * (m[2] === "rem" ? 16 : 1),
        })),
      );
    expect(sizes.length).toBeGreaterThan(5);
    expect(sizes.filter((s) => s.px < 12)).toEqual([]);
    const clk = parse(block()).find((r) => r.selectors.includes(".pfilm__clk"));
    expect(clk?.body).toMatch(/font:\s*700 \.75rem\/1/);
  });

  it("ningún texto del SVG baja de 12 px (placas Rn y cifras ×n incluidas)", () => {
    const sizes = parse(block())
      .filter((r) => r.selectors.some((s) => s.startsWith(".pfilm__svg")))
      .flatMap((r) => [...r.body.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])));
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) expect(s).toBeGreaterThanOrEqual(12);
  });

  it("cada lienzo de servidor tiene su regla, y el medido (m) no se oculta nunca", () => {
    const css = stripComments(block());
    for (const p of FILM_PRESETS) expect(css, p.name).toContain(`.pfilm__svg--${p.name}`);
    expect(css).not.toMatch(/\.pfilm__svg--m\b/);
  });

  // Codex (3-dic): picked by the viewport, a classic scrollbar left a 344 px column with the 361 canvas at
  // 393 px (11,43 px). The canvases are picked by the COLUMN now (@container on .pfilm__chart).
  it("la columna es un contenedor y ningún lienzo depende de una media query de la ventana", () => {
    const rules = parse(block());
    const chart = rules.filter((r) => r.selectors.includes(".pfilm__chart") && r.at.every((x) => x.startsWith("@layer")));
    expect(chart.map((r) => r.body).join(";")).toMatch(/container-type:\s*inline-size/);
    const byViewport = rules.filter(
      (r) => r.at.some((x) => x.startsWith("@media")) && r.selectors.some((sel) => /\.pfilm__svg--w\d+/.test(sel)),
    );
    expect(byViewport.map((r) => r.selectors.join(","))).toEqual([]);
  });

  it("la cascada del CSS enseña el mismo lienzo que filmPresetForColumn, uno y solo uno, de 0 a 1700 px de columna", () => {
    const rules = parse(block());
    const wrong: string[] = [];
    for (let c = 0; c <= 1700; c++) {
      const shown = shownBy(rules, c);
      const want = filmPresetForColumn(c).name;
      if (shown.length !== 1 || shown[0] !== want) wrong.push(`${c}: ${shown.join("+") || "ninguno"} ≠ ${want}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("sin huecos con anchos fraccionarios: a 359,5 / 449,99 / 1095,98 px de columna… sale UN lienzo, el de filmPresetForColumn", () => {
    const rules = parse(block());
    const wrong: string[] = [];
    for (let c = 280; c <= 1600; c++) {
      for (const frac of [0.02, 0.25, 0.5, 0.98, 0.99]) {
        const cw = c + frac;
        const shown = shownBy(rules, cw);
        const want = filmPresetForColumn(cw).name;
        if (shown.length !== 1 || shown[0] !== want) wrong.push(`${cw}: ${shown.join("+") || "ninguno"} ≠ ${want}`);
      }
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it("sin container queries (Safari < 16) sale UN lienzo de respaldo, hasta que el cliente mide", () => {
    const fallback = parse(block()).filter((r) => r.at.some((x) => x.startsWith("@supports not")) && /display:\s*block/.test(r.body));
    expect(fallback.flatMap((r) => r.selectors).filter((sel) => /\.pfilm__svg--w\d+/.test(sel))).toHaveLength(1);
  });

  it("el lector de media y container queries entiende las dos sintaxis (y así vigila de verdad los huecos)", () => {
    expect(mediaMatches(["@media (max-width:392px)"], 392.5)).toBe(false);
    expect(mediaMatches(["@media (min-width:393px) and (max-width:490px)"], 392.5)).toBe(false);
    expect(mediaMatches(["@media (width < 393px)"], 392.99)).toBe(true);
    expect(mediaMatches(["@media (width < 393px)"], 393)).toBe(false);
    expect(mediaMatches(["@media (393px <= width < 491px)"], 393)).toBe(true);
    expect(mediaMatches(["@media (393px <= width < 491px)"], 490.99)).toBe(true);
    expect(mediaMatches(["@media (393px <= width < 491px)"], 491)).toBe(false);
    expect(mediaMatches(["@media (width >= 1100px)"], 1099.99)).toBe(false);
    expect(mediaMatches(["@media (prefers-reduced-motion:reduce)"], 500)).toBe(false);
    expect(containerMatches(["@container (360px <= width < 450px)"], 359.99)).toBe(false);
    expect(containerMatches(["@container (360px <= width < 450px)"], 360)).toBe(true);
    expect(containerMatches(["@container (width >= 1096px)"], 1096)).toBe(true);
    // each reader only looks at its own kind of query (the other kind is not a band it judges)
    expect(containerMatches(["@media (width < 360px)"], 300)).toBe(true);
    expect(mediaMatches(["@container (width < 360px)"], 300)).toBe(true);
  });

  it("CSS 12 px: con los lienzos de servidor y su columna real a 360-1440 px, solo o con el agarre, con o sin barra, entre 12 y 15 px", () => {
    const rules = parse(block());
    for (const v of [360, 390, 393, 410, 491, 500, 639, 640, 1099, 1100, 1280, 1440]) {
      for (const beside of [false, true]) {
        for (const scrollbar of [0, 17]) {
          const column = filmColumnWidth(v, beside, scrollbar);
          const [name] = shownBy(rules, column);
          const preset = FILM_PRESETS.find((p) => p.name === name);
          expect(preset, `${v}`).toBeDefined();
          const px = (12 * column) / preset!.box.width;
          const que = `${v} px${beside ? " con el agarre" : ""}${scrollbar ? " y barra" : ""}: ${px.toFixed(2)}`;
          expect(px, que).toBeGreaterThanOrEqual(12);
          expect(px, que).toBeLessThanOrEqual(15);
        }
      }
    }
    expect(FILM_COLUMN.beside.from).toBe(1100);
  });

  it("los lienzos de servidor ganan a la regla vieja '.film__plot svg{display:block}' (más específicos)", () => {
    const hides = parse(block()).filter((r) => /display:\s*none/.test(r.body));
    const sels = hides.flatMap((r) => r.selectors).filter((s) => /\.pfilm__svg--w\d+/.test(s));
    expect(sels.length).toBeGreaterThan(0);
    // '.film__plot svg' is (0,1,1): every hiding selector needs two classes at least
    for (const s of sels) expect(specificity(s), s).toBeGreaterThanOrEqual(2);
  });
});

describe("pfilm-css · marcador (v2 .film__sd, directo.html:892)", () => {
  const rules = () => parse(block());
  const at = (r: Rule) => r.at.some((a) => a.startsWith("@media"));

  it("≥ 640 px: el apellido centrado en vertical respecto a su cifra (align-items:center, no baseline)", () => {
    const base = rules().filter((r) => r.selectors.includes(".pfilm__tx") && !at(r));
    expect(base).toHaveLength(1);
    expect(base[0].body).toMatch(/align-items:\s*center/);
    expect(base[0].body).not.toMatch(/baseline/);
    // no rule that applies from 640 px up puts the baseline back
    const wide = rules().filter((r) => r.selectors.some((s) => s.includes(".pfilm__tx")) && (!at(r) || mediaMatches(r.at, 640)));
    for (const r of wide) expect(r.body, r.selectors.join(",")).not.toMatch(/align-items:\s*baseline/);
  });

  // d-15's layout (en-vivo/directo-pelicula.css): the surname across its whole half, face + mark + figure under
  // it, the clock between the figures. HOLLOWAY at 320 px: a half is ~140 px, the old stack beside the face ~88.
  it("< 640 px (también a 639,5): disposición de d-15, apellido arriba a todo el ancho y cara + marca + cifra debajo", () => {
    for (const vw of [320, 359, 639, 639.5, 639.99]) {
      const phone = rules().filter((r) => at(r) && mediaMatches(r.at, vw));
      const body = (sel: string) => phone.filter((r) => r.selectors.includes(sel)).map((r) => r.body).join(";");
      expect(body(".pfilm__now"), `${vw}`).toMatch(/display:\s*grid/);
      expect(body(".pfilm__now")).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\)/);
      expect(body(".pfilm__sd")).toMatch(/grid-template-areas:\s*"nm nm nm"\s*"av mk num"/);
      expect(body(".pfilm__sd--b")).toMatch(/grid-template-areas:\s*"nm nm nm"\s*"num mk av"/);
      expect(body(".pfilm__tx"), "el apellido y la cifra pasan a ser celdas de la esquina").toMatch(/display:\s*contents/);
      expect(body(".pfilm__nm")).toMatch(/grid-area:\s*nm/);
      expect(body(".pfilm__nm")).toMatch(/white-space:\s*normal/);
      expect(body(".pfilm__nm")).not.toMatch(/ellipsis/);
      expect(body(".pfilm__clk")).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    }
    // the narrowest phones squeeze the letter a little; from 360 px they do not
    const narrow = (vw: number) =>
      rules().filter((r) => at(r) && mediaMatches(r.at, vw) && r.selectors.includes(".pfilm__nm") && /font-stretch/.test(r.body));
    expect(narrow(320)).toHaveLength(1);
    expect(narrow(360)).toEqual([]);
    for (const sel of [".pfilm__tx", ".pfilm__now", ".pfilm__nm"]) {
      const at640 = rules().filter((r) => at(r) && mediaMatches(r.at, 640) && r.selectors.includes(sel));
      expect(at640, `${sel} a 640 px`).toEqual([]);
    }
  });
});
