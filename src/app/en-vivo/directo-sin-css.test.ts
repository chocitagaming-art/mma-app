import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// [d-20] «La sala» (maqueta-envivo, phase 1, 8-dic-2026): /en-vivo with no event. The scope and
// the motion of every /en-vivo sheet are directo-css.test's; this pins what the room itself
// promises: it no longer draws the home's face-off or its results table, its head is on air,
// nothing moves, and the same order on every width (only the columns fold). Real geometry:
// e2e/directo-sin-velada.spec.ts.

const css = readFileSync(fileURLToPath(new URL("./directo-sin.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Every selector of the sheet (the preludes of the rules, at-rules left out). */
const selectors = [...css.matchAll(/([^{}]+)\{/g)]
  .map((m) => m[1].trim())
  .filter((s) => s && !s.startsWith("@"))
  .flatMap((s) => s.split(",").map((part) => part.trim()));

describe("directo-sin.css · «La sala»", () => {
  it("every rule hangs from .dir", () => {
    expect(selectors.length).toBeGreaterThan(40);
    for (const sel of selectors) expect(sel, sel).toMatch(/^\.dir /);
  });

  it("no rule for the old idle stage (the home's face-off) nor for the home's results recap", () => {
    expect(css).not.toMatch(/\.cara\b|\.idle__|\.hres|\.rh__win/);
  });

  it("nothing moves: no animation, no transition", () => {
    expect(css).not.toMatch(/animation|transition|@keyframes/);
  });

  it("the room's blocks never change order with the width: no `order`, no grid areas", () => {
    expect(css).not.toMatch(/\border\s*:|grid-template-areas|grid-area/);
  });

  it("the schedule and the videos go to one column at 900 px; the week strip to two at 600 px", () => {
    expect(css).toMatch(/@media \(max-width: 900px\) \{[^@]*\.dir \.sala__horario, \.dir \.sala__vids \{ grid-template-columns: minmax\(0, 1fr\); \}/);
    expect(css).toMatch(/@media \(max-width: 600px\) \{[^@]*\.dir \.sala__week \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  });

  // The mock-up's Friday (.prono/.pc): three columns with the main event across two, two at
  // 900 px, one on a phone with the main card at full width.
  it("the preview's cards: 3 columns, the main one spanning 2; 2 at 900 px; 1 at 600 px", () => {
    expect(css).toMatch(/\.dir \.sala__prono \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
    expect(css).toMatch(/\.dir \.sala__pc--main \{[^}]*grid-column: span 2;/);
    expect(css).toMatch(/@media \(max-width: 900px\) \{[^@]*\.dir \.sala__prono \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
    expect(css).toMatch(/@media \(max-width: 600px\) \{[^@]*\.dir \.sala__prono \{ grid-template-columns: minmax\(0, 1fr\); \}[^@]*\.dir \.sala__pc--main \{ grid-column: auto; \}/);
  });

  it("error.tsx's «Automático» note is still here", () => {
    expect(css).toContain(".dir .auto {");
  });

  // Side by side with the mock-up (8-dic-2026, «sin-semana» at 1440): the weigh-in sat centred
  // (x 336-1104) under two videos that start at the column's edge. Its `.wib` carries Tailwind's
  // mx-auto, a utility: a components-layer `margin-left: 0` never beats it, only !important does.
  it("the weigh-in sits on the column's left edge, like the videos above it", () => {
    const rule = /\.dir \.sala__pesaje \.wib\s*\{([^}]*)\}/.exec(css);
    expect(rule, "the room's rule for the weigh-in").not.toBeNull();
    expect(rule![1]).toMatch(/margin-left:\s*0\s*!important/);
  });
});
