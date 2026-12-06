import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// movil-1 (owner, 4-dic-2026): /en-vivo's previa on the phone (≤ 600 px). The countdown is a
// strip at the duel's foot (where combate has the strike bar), its digits still --n-l (DESIGN's
// L); the duel is --dir-duel-h and the bodies get combate's box, so nothing jumps at the first
// bell. And in the phone's previa no body is cut at its sides: the cut-out fits inside its box
// (h-7 keeps the box out of the corners), from the box's top, so both heads start at the same
// height (DECISIONS 11-oct). Combate and the rest keep FighterFullBody's fill-the-height (review
// of movil-1). Scope and layer: directo-css.test. Real geometry: e2e/directo-estados.spec.ts
// (h-7, now with the previa, the strip, the «cut» and the same-height checks).

const css = readFileSync(fileURLToPath(new URL("./directo-duelo.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The body of every `@media <query> {…}` block with exactly that query (balanced braces). */
function mediaBlocks(query: string): string {
  const head = `@media ${query} {`;
  const out: string[] = [];
  for (let start = css.indexOf(head); start >= 0; start = css.indexOf(head, start + 1)) {
    let depth = 0;
    for (let i = css.indexOf("{", start); i < css.length; i++) {
      if (css[i] === "{") depth++;
      if (css[i] === "}" && --depth === 0) {
        out.push(css.slice(start + head.length, i));
        break;
      }
    }
  }
  return out.join("\n");
}

/** [selector, declarations] of every plain rule in a block. */
const rulesIn = (block: string): [string, string][] =>
  [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim().replace(/\s+/g, " "), m[2]]);

/** The value of `prop` in `selector {…}` (exact selector), or "" if absent. */
function decl(block: string, selector: string, prop: string): string {
  const body = rulesIn(block).find(([s]) => s === selector)?.[1] ?? "";
  return body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`))?.[1].trim() ?? "";
}

const PHONE = mediaBlocks("(max-width:600px)");
const LARGE_PHONE = mediaBlocks("(max-width:900px)");
const NARROW = mediaBlocks("(max-width:359.98px)");
const PREVIA = '.dir .duel[data-fase="previa"]';

describe("movil-1: the previa's duel on the phone", () => {
  it("lives only in the ≤ 600 px block (and its < 360 px label size), and every rule is the previa's", () => {
    expect(PHONE).not.toBe("");
    const rules = [...rulesIn(PHONE), ...rulesIn(NARROW)];
    expect(rules.length).toBeGreaterThan(10);
    for (const [sel] of rules) {
      for (const one of sel.split(",").map((s) => s.trim())) {
        expect(one.startsWith(PREVIA), one).toBe(true);
      }
    }
    // nowhere else: the tablet and the desktop keep the countdown on top. Codex, 4-dic: the
    // literal «.clockrow {» let «.clockrow{» (no space) through, so every rule outside the phone
    // block is parsed and its selectors read with the spacing taken out.
    const outside = css.replace(PHONE, "");
    const tight = (sel: string) => sel.replace(/\s*([>+~,])\s*/g, "$1").replace(/\s+/g, " ").trim();
    const head = `${tight(PREVIA)}>`;
    // «PREVIA > .clockrow» itself, not «.clockrow__h» nor «.clockrow .clock__now»
    const isTheStrip = (one: string) => {
      const t = tight(one);
      return t.startsWith(head) && /^\.clockrow(?![\w-])/.test(t.slice(head.length));
    };
    const moved = rulesIn(outside)
      .filter(([sel]) => sel.split(",").some(isTheStrip))
      .map(([sel]) => sel);
    expect(moved).toEqual([]);
  });

  it("the duel is --dir-duel-h and the countdown is the foot strip, its digits still --n-l", () => {
    expect(decl(PHONE, PREVIA, "min-height")).toBe("var(--dir-duel-h)");
    expect(decl(PHONE, `${PREVIA} > .clockrow`, "grid-row")).toBe("3");
    expect(decl(PHONE, `${PREVIA} > .clockrow`, "min-height")).toBe("4.25rem");
    expect(decl(PHONE, `${PREVIA} > .fx, ${PREVIA} > .mid`, "grid-row")).toBe("1 / 3");
    expect(decl(PHONE, `${PREVIA} .clock__u .num`, "font-size")).toBe("var(--n-l)");
    // «Empieza ya» keeps its own size (retransmision.css .clock__now), no new one
    expect(decl(PHONE, `${PREVIA} .clockrow .clock__now`, "font-size")).toBe("1.6rem");
  });

  it("the bodies' box is combate's: the same top and bottom as the ≤ 900 block's photo layer", () => {
    const top = decl(LARGE_PHONE, ".dir .duel .duel__ph", "top");
    const bottom = decl(LARGE_PHONE, ".dir .duel .duel__ph", "bottom");
    expect(top).toBe("var(--s2)");
    expect(bottom).toBe("calc(4.25rem + var(--s4) + 4px)");
    expect(decl(PHONE, `${PREVIA} .duel__ph`, "top")).toBe(top);
    expect(decl(PHONE, `${PREVIA} .duel__ph`, "bottom")).toBe(bottom);
    // with no start time there is no countdown: the bodies keep the foot
    expect(decl(PHONE, `${PREVIA}:not(:has(> .clockrow)) .duel__ph`, "bottom")).toBe("0");
    // and the foot slot the strip takes is P0-4's 4.25rem
    expect(decl(LARGE_PHONE, ".dir .duel__slot", "height")).toBe("4.25rem");
  });

  it("the countdown's label stays on one line: no strip taller than the 4.25rem the bodies leave it", () => {
    const h = `${PREVIA} .clockrow__h`;
    expect(decl(PHONE, h, "white-space")).toBe("nowrap");
    expect(decl(PHONE, h, "font-stretch")).toBe("100%");
    expect(decl(PHONE, h, "letter-spacing")).toBe(".03em");
    expect(decl(NARROW, h, "font-size")).toBe(".68rem");
  });

  it("no body is cut at its sides in the previa: the cut-out fits inside its box, from its top", () => {
    const img = `${PREVIA} .duel__img img[data-testid="face-off-photo"]`;
    expect(decl(PHONE, img, "max-width")).toBe("100% !important");
    expect(decl(PHONE, img, "max-height")).toBe("100%");
    expect(decl(PHONE, img, "width")).toBe("auto !important");
    expect(decl(PHONE, img, "height")).toBe("auto !important");
    // every kind from the top: the two heads at the same height (DECISIONS 11-oct)
    expect(decl(PHONE, `${PREVIA} .duel__img [data-photo-kind]`, "align-items")).toBe("flex-start !important");
    // combate, sellando and resultado untouched: nothing resizes the photo outside the previa
    expect(css.replace(/\[data-fase="previa"\][^{}]*\{[^{}]*\}/g, "")).not.toMatch(/face-off-photo[^{}]*\{[^}]*height\s*:\s*auto/);
    // not the box itself: h-7's clipping box stays (the corners never touch it)
    expect(rulesIn(PHONE).some(([s, d]) => s.includes(".duel__img") && /overflow\s*:\s*visible/.test(d))).toBe(false);
  });
});
