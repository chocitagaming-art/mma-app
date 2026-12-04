import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// movil-1 (owner, 4-dic-2026): /en-vivo's previa on the phone (≤ 600 px). The countdown is a
// strip at the duel's foot (where combate has the strike bar), its digits still --n-l (DESIGN's
// L); the duel is --dir-duel-h and the bodies get combate's box, so nothing jumps at the first
// bell. And on the phone, in every phase, no body is cut at its sides: the cut-out fits inside
// its box (h-7 keeps the box out of the corners). Scope and layer: directo-css.test. Real
// geometry: e2e/directo-estados.spec.ts (h-7, now with the previa and the «cut» check).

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
const PREVIA = '.dir .duel[data-fase="previa"]';

describe("movil-1: the previa's duel on the phone", () => {
  it("lives only in the ≤ 600 px block, and every rule is the previa's or the photo fit", () => {
    expect(PHONE).not.toBe("");
    const rules = rulesIn(PHONE);
    expect(rules.length).toBeGreaterThan(10);
    for (const [sel] of rules) {
      for (const one of sel.split(",").map((s) => s.trim())) {
        expect(one.startsWith(PREVIA) || one.startsWith(".dir .duel .duel__img"), one).toBe(true);
      }
    }
    // nowhere else: the tablet and the desktop keep the countdown on top
    const outside = css.replace(PHONE, "");
    expect(outside).not.toContain(`${PREVIA} > .clockrow {`);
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

  it("no body is cut at its sides: the cut-out fits inside its box, in every phase on the phone", () => {
    const img = '.dir .duel .duel__img img[data-testid="face-off-photo"]';
    expect(decl(PHONE, img, "max-width")).toBe("100% !important");
    expect(decl(PHONE, img, "max-height")).toBe("100%");
    expect(decl(PHONE, img, "width")).toBe("auto !important");
    expect(decl(PHONE, img, "height")).toBe("auto !important");
    // not the box itself: h-7's clipping box stays (the corners never touch it)
    expect(rulesIn(PHONE).some(([s, d]) => s.includes(".duel__img") && /overflow\s*:\s*visible/.test(d))).toBe(false);
  });
});
