import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// h-13 (2-dic-2026, option 3 of maqueta-h7/variantes/h13-sin-velada.js): /en-vivo with no
// event. The next main event's corners at the home hero's size (700 px from 901 px, 320 at
// 601-900, the phone as it was) and the last winner's figure also on a phone and a tablet.
// The rules' scope and layer are directo-css.test's; this pins the sizes the owner chose and
// that they reach only the idle view's face-off. Real geometry: e2e/directo-sin-velada.spec.ts.

const css = readFileSync(fileURLToPath(new URL("./directo-sin.css", import.meta.url)), "utf8").replace(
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

/** The declarations of `selector {…}` inside a block (exact selector). */
function rule(block: string, selector: string): string {
  const at = block.indexOf(`${selector} {`);
  if (at < 0) return "";
  return block.slice(block.indexOf("{", at) + 1, block.indexOf("}", at));
}

const STAGE = '.dir .idle > .cara[data-face-off="event"]';

describe("directo-sin.css · h-13, the next main event at the home's size", () => {
  const desktop = mediaBlocks("(min-width: 901px)");
  const tablet = mediaBlocks("(min-width: 601px) and (max-width: 900px)");

  it("from 901 px: the home hero's stage (three columns) and 700 px photos at most", () => {
    expect(rule(desktop, STAGE)).toContain("grid-template-columns: minmax(0, 1fr) minmax(430px, 500px) minmax(0, 1fr)");
    expect(rule(desktop, STAGE)).toContain("--stage: clamp(600px, calc(100svh - var(--cabecera-h)), 860px)");
    expect(rule(desktop, `${STAGE} > .cara__grid`)).toContain("display: contents");
    expect(rule(desktop, `${STAGE} .cara__c .cara__ph`)).toContain("height: min(var(--stage), 700px)");
    expect(rule(desktop, `${STAGE} .idle__h`)).toContain("font-size: clamp(2.6rem, 4.4vw, 4.2rem)");
  });

  it("the smaller h1 is the three-column stage's only: the solo stage (.idle__solo, no corners) keeps --t-display", () => {
    expect(rule(desktop, ".dir .idle__h")).toBe("");
    expect(desktop).not.toMatch(/(^|[,}]\s*)\.dir \.idle__h\b/);
  });

  it("601-900 px: 320 px as the home; the phone keeps retransmision.css's 240-300 (no rule below 601)", () => {
    expect(rule(tablet, `${STAGE} .cara__c .cara__ph`)).toContain("height: 320px");
    expect(mediaBlocks("(max-width: 600px)")).toBe("");
    expect(mediaBlocks("(max-width: 900px)")).not.toContain(".cara__ph");
  });

  it("every face-off rule hangs from the idle view (.dir .idle > .cara): the live duel and /eventos/[id] are not touched", () => {
    const faceOffRules = [...css.matchAll(/([^{}]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((s) => /\.cara(__|\b)/.test(s) && !s.startsWith("@"));
    expect(faceOffRules.length).toBeGreaterThan(8);
    for (const sel of faceOffRules) expect(sel, sel).toMatch(/^\.dir \.idle > \.cara\[data-face-off="event"\]/);
  });

  it("the line under the h1 carries a dark plate (it sat on the cage's rail)", () => {
    expect(css).toMatch(/\.dir \.idle__p \{[^}]*background: rgba\(8, 8, 10, \.78\)/);
  });
});

describe("directo-sin.css · h-13, the last winner also on a phone and a tablet", () => {
  const phone = mediaBlocks("(max-width: 900px)");

  it("up to 900 px the recap's figure is shown (the home's portada-resultados.css hides it)", () => {
    expect(rule(phone, ".dir .idle__recap .rh__win")).toContain("display: grid");
    expect(rule(phone, ".dir .idle__recap .rh__win")).toContain("grid-template-columns: 112px minmax(0, 1fr)");
    expect(rule(phone, ".dir .idle__recap .rh__win .rh__ph")).toContain("height: 150px");
  });

  it("with no body photo, the headshot fallback (144 px at sm, 176 at md) is capped to the 112×150 box", () => {
    // max-* and not width/height: FighterHeadshot's size-* are Tailwind utilities (a later
    // layer), and they set only width and height.
    const cap = rule(phone, '.dir .idle__recap .rh__win .rh__ph[data-photo-kind="headshot"] [data-testid="face-off-photo"] > div');
    expect(cap).toContain("max-width: 112px");
    expect(cap).toContain("max-height: 112px");
  });

  it("from 901 px the titular next to the winner takes the home's 22ch (not the recap's 28ch by load order)", () => {
    expect(rule(mediaBlocks("(min-width: 901px)"), ".dir .idle__recap .res-top.res-top--win .titular")).toContain(
      "max-width: 22ch",
    );
  });

  it("no motion on the phone's figure (the rise is portada-resultados.css's, from 901 px)", () => {
    expect(phone).not.toMatch(/animation|transition/);
  });
});
