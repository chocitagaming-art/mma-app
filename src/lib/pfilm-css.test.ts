import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The guard of the `.pfilm` block of retransmision.css, the sheet of «La
// película» on /fights/[id] (d-14; [crece-6] since 31-dic-2026).
//
// /en-vivo (.dir, LiveFilm) keeps its own CSS: this block only speaks
// `.pfilm*`, so it can neither leak into /en-vivo nor be overridden by it. The
// same film also lives in a narrow box of /en-vivo («el estelar»), so what the
// stage and the pulse look like depends on their COLUMN, never on the window.

const CSS = readFileSync(join(process.cwd(), "src/app/retransmision.css"), "utf8").replace(/\r\n/g, "\n");
const START = "/* [crece-6] · la película de la ficha";
const END = "/* fin [crece-6] · la película de la ficha */";

function block(): string {
  const from = CSS.indexOf(START);
  const to = CSS.indexOf(END);
  expect(from, "falta el bloque [crece-6] en retransmision.css").toBeGreaterThan(-1);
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

describe("pfilm-css · raíz y alcance", () => {
  it("CSS raíz: todos los selectores del bloque empiezan por .pfilm", () => {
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

  // Everything that moves is moved by the player, frame by frame, and only after pressing the button
  it("nada se anima por CSS, y con movimiento reducido no hay temblor, zoom ni onda", () => {
    const rules = parse(block());
    expect(stripComments(block())).not.toMatch(/@keyframes/);
    expect(rules.filter((r) => /(^|;)\s*(animation|transition)\s*:/.test(r.body))).toEqual([]);
    const still = rules.filter((r) => r.at.some((a) => /prefers-reduced-motion:\s*reduce/.test(a)));
    const body = (sel: string) => still.filter((r) => r.selectors.includes(sel)).map((r) => r.body).join(";");
    // the player writes these transforms inline: only !important stops them
    for (const sel of [".pfilm__cage", ".pfilm__man"]) expect(body(sel), sel).toMatch(/transform:\s*none !important/);
    expect(body(".pfilm__cap")).toMatch(/transform:\s*translateX\(-50%\) !important/);
    expect(body(".pfilm__wave")).toMatch(/display:\s*none/);
  });

  it("tema claro y oscuro: colores por token, ningún color fijo", () => {
    const css = stripComments(block());
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(/i);
    for (const token of ["--acc", "--blue", "--rule", "--plate-2", "--bg", "--ink"]) expect(css).toContain(`var(${token}`);
  });
});

describe("pfilm-css · tamaño", () => {
  it("ningún texto del bloque baja de 12 px, a ningún ancho", () => {
    const sizes = parse(block()).flatMap((r) =>
      [...r.body.matchAll(/font(?:-size)?:[^;]*?(\d*\.?\d+)(rem|px)/g)].map((m) => ({
        rule: r.selectors.join(","),
        px: Number(m[1]) * (m[2] === "rem" ? 16 : 1),
      })),
    );
    expect(sizes.length).toBeGreaterThan(5);
    expect(sizes.filter((s) => s.px < 12)).toEqual([]);
  });

  it("la escena y el pulso miran el ancho de su columna, no el de la ventana (caben en la caja de /en-vivo)", () => {
    const rules = parse(block());
    expect(rules.find((r) => r.selectors.includes(".pfilm__player"))?.body).toMatch(/container-type:\s*inline-size/);
    const inside = /\.pfilm__(stage|cage|man|plot|cap|ctl|bar|play|pulse)\b/;
    const byWindow = rules.filter((r) => r.selectors.some((s) => inside.test(s)) && (r.at.some((a) => /^@media.*width/.test(a)) || /\dvw/.test(r.body)));
    expect(byWindow.map((r) => r.selectors.join(","))).toEqual([]);
    expect(rules.filter((r) => r.at.some((a) => a.startsWith("@container"))).length).toBeGreaterThan(5);
  });

  it("la jaula es la foto sin logotipos de la casa (--img-frente), nunca otra imagen", () => {
    const css = stripComments(block());
    expect(css).toContain("var(--img-frente)");
    expect(css).not.toMatch(/url\(/);
  });
});
