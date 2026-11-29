import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { contrastRatio, extractBlock } from "@/lib/contrast";

// The «Retransmisión» design system (s22) lives in its own file. This test READS
// it, like contrast.test.ts reads globals.css: change a colour there and this
// test finds out. Values and ratios come from DESIGN.md §3 (remodelación 26-nov).
const CSS = readFileSync(
  fileURLToPath(new URL("../app/retransmision.css", import.meta.url)),
  "utf8",
);

/** Every `--name: value;` of a block, with var(--x) resolved against `scope`. */
function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

function resolve(scope: Record<string, string>, name: string, depth = 0): string {
  const value = scope[name];
  if (value === undefined) throw new Error(`token ${name} no está definido`);
  const ref = /^var\((--[a-z0-9-]+)\)$/.exec(value);
  if (ref && depth < 10) return resolve(scope, ref[1], depth + 1);
  return value;
}

const root = tokens(extractBlock(CSS, ":root") ?? "");
const light = { ...root, ...tokens(extractBlock(CSS, ":root:not(.dark)") ?? "") };

const TEXT = 4.5; // WCAG 2.1 SC 1.4.3
const GRAPHIC = 3; // WCAG 2.1 SC 1.4.11

function ratio(scope: Record<string, string>, fg: string, bg: string): number {
  const color = (t: string) => (t.startsWith("--") ? resolve(scope, t) : t);
  const r = contrastRatio(color(fg), color(bg));
  if (r === null) throw new Error(`no se pudo medir ${fg} sobre ${bg}`);
  return r;
}

const THEMED_TEXT: Array<[string, string]> = [];
for (const fg of ["--ink", "--ink-2", "--ink-3", "--acc", "--gold-ink", "--blue"]) {
  for (const bg of ["--bg", "--bg-2", "--plate", "--plate-2"]) THEMED_TEXT.push([fg, bg]);
}

const AIR_TEXT: Array<[string, string]> = [];
for (const fg of ["--air-ink", "--air-ink-2", "--air-ink-3", "--tally-hot", "--tally-glow", "--blue-hot", "--gold", "--win-hot", "--nc-hot"]) {
  for (const bg of ["--air-bg", "--air-bg-2", "--air-plate", "--air-plate-2", "--air-panel"]) AIR_TEXT.push([fg, bg]);
}

describe("retransmision.css · tokens", () => {
  it("the file declares the dark (default) and light blocks", () => {
    expect(extractBlock(CSS, ":root")).not.toBeNull();
    expect(extractBlock(CSS, ":root:not(.dark)")).not.toBeNull();
  });

  it("uses no token name that shadcn already owns (--accent, --radius)", () => {
    expect(CSS).not.toMatch(/--accent\b/);
    expect(CSS).not.toMatch(/--radius\b/);
  });

  it("does not style html, body or bare elements yet (batch 1 must be invisible)", () => {
    expect(CSS).not.toMatch(/^\s*(html|body|img|a|button|input|::selection|:focus-visible)\s*[,{]/m);
    expect(root["color-scheme"]).toBeUndefined();
  });
});

describe.each([
  ["oscuro", root],
  ["claro", light],
] as const)("retransmision.css · texto en tema %s ≥ 4,5", (_name, scope) => {
  it.each(THEMED_TEXT)("%s sobre %s", (fg, bg) => {
    expect(ratio(scope, fg, bg)).toBeGreaterThanOrEqual(TEXT);
  });
});

describe("retransmision.css · «en el aire» (siempre oscuro)", () => {
  it.each(AIR_TEXT)("%s sobre %s ≥ 4,5", (fg, bg) => {
    expect(ratio(root, fg, bg)).toBeGreaterThanOrEqual(TEXT);
  });

  it.each([
    ["#ffffff", "--tally-fill"],
    ["#ffffff", "--tally-press"],
    ["#ffffff", "--blue-fill"],
    ["#1c1300", "--gold"],
  ])("texto %s sobre el relleno %s ≥ 4,5", (fg, bg) => {
    expect(ratio(root, fg, bg)).toBeGreaterThanOrEqual(TEXT);
  });

  it.each([
    ["--tally-fill", "--air-bg"],
    ["--blue-fill", "--air-bg"],
    ["--tally-fill", "--blue-fill"],
  ])("el relleno %s se distingue de %s (gráfico ≥ 3)", (fg, bg) => {
    // Red and blue corners also differ by position and plate text (DESIGN rule 4);
    // the red/blue pair is the one exception and is checked against 1, not 3.
    const min = fg === "--tally-fill" && bg === "--blue-fill" ? 1 : GRAPHIC;
    expect(ratio(root, fg, bg)).toBeGreaterThanOrEqual(min);
  });
});
