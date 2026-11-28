import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// Remodelación s22, «carga-brillo» (final/v2/carga.html, approved 28-nov): a
// soft band of light crosses every grey block of the loading skeletons, in a
// loop, left to right in 1.4 s. One shared rule in retransmision.css covers
// both kinds of block the loading.tsx files use: the system's own `.sk`
// (fighters, clasificación) and shadcn's <Skeleton> (`data-slot="skeleton"`,
// the other nine). Only transform moves; with reduced motion nothing does.

const RAW = readFileSync(fileURLToPath(new URL("../../app/retransmision.css", import.meta.url)), "utf8");
const CSS_ALL = RAW.replace(/\/\*[\s\S]*?\*\//g, "");

// The reduced-motion blocks, and the rest of the sheet without them.
function splitReducedMotion(css: string): { reduce: string; rest: string } {
  const re = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/g;
  const reduce: string[] = [];
  let rest = "";
  let last = 0;
  for (const m of css.matchAll(re)) {
    let depth = 1;
    let i = m.index! + m[0].length;
    const start = i;
    while (depth > 0 && i < css.length) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    reduce.push(css.slice(start, i - 1));
    rest += css.slice(last, m.index);
    last = i;
  }
  rest += css.slice(last);
  return { reduce: reduce.join("\n"), rest };
}

const { reduce: REDUCE, rest: CSS } = splitReducedMotion(CSS_ALL);

// The bodies of every rule whose selector list contains `selector`, joined
// (null when there is none). Nested at-rule heads are cut off the selector.
function ruleFor(css: string, selector: string): string | null {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const bodies: string[] = [];
  for (const m of css.matchAll(re)) {
    const head = m[1].split(/[;{}]/).pop() ?? "";
    const selectors = head.replace(/^[\s\S]*\{/, "").split(",").map((s) => s.trim());
    if (selectors.includes(selector)) bodies.push(m[2]);
  }
  return bodies.length ? bodies.join(";") : null;
}

const BLOCKS = [".sk", '[data-slot="skeleton"]'] as const;

describe("retransmision.css · the shine of the loading skeletons", () => {
  it.each(BLOCKS)("%s clips its shine: position relative + overflow hidden", (sel) => {
    const body = ruleFor(CSS, sel);
    expect(body, `no rule for ${sel}`).not.toBeNull();
    expect(body).toMatch(/position:\s*relative/);
    expect(body).toMatch(/overflow:\s*hidden/);
  });

  it.each(BLOCKS)("%s::after is the band, looping sk-shine in 1.4 s", (sel) => {
    const body = ruleFor(CSS, `${sel}::after`);
    expect(body, `no rule for ${sel}::after`).not.toBeNull();
    expect(body).toMatch(/content:\s*""/);
    expect(body).toMatch(/position:\s*absolute/);
    expect(body).toMatch(/pointer-events:\s*none/);
    expect(body).toMatch(/animation:\s*sk-shine\s+1\.4s\b[^;]*\binfinite/);
    expect(body).toMatch(/var\(--sk-shine\)/);
  });

  it("the keyframes only move transform: translateX(-100%) → translateX(100%)", () => {
    const m = CSS.match(/@keyframes\s+sk-shine\s*\{([\s\S]*?\})\s*\}/);
    expect(m, "no @keyframes sk-shine").not.toBeNull();
    const frames = m![1];
    expect(frames).toMatch(/from\s*\{\s*transform:\s*translateX\(-100%\)\s*\}/);
    expect(frames).toMatch(/to\s*\{\s*transform:\s*translateX\(100%\)\s*\}/);
    expect(frames).not.toMatch(/background-position|filter|left|width/);
  });

  it("the band has its own tone in each theme and on air", () => {
    expect(ruleFor(CSS, ":root")).toMatch(/--sk-shine:/);
    expect(ruleFor(CSS, ":root:not(.dark)")).toMatch(/--sk-shine:/);
    expect(ruleFor(CSS, ".air")).toMatch(/--sk-shine:/);
  });

  it("with reduced motion the band does not move and is hidden; the blocks stand still", () => {
    const blocks = REDUCE;
    for (const sel of BLOCKS) {
      const after = ruleFor(blocks, `${sel}::after`);
      expect(after, `no reduced-motion rule for ${sel}::after`).not.toBeNull();
      expect(after).toMatch(/animation:\s*none\s*!important/);
      expect(after).toMatch(/opacity:\s*0\s*!important/);
      const block = ruleFor(blocks, sel);
      expect(block, `no reduced-motion rule for ${sel}`).not.toBeNull();
      expect(block).toMatch(/animation:\s*none\s*!important/);
    }
  });
});
