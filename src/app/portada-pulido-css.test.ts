import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The home's polish of 14-dic-2026 (portada-5, portada-11, juez-14), as CSS.
// Geometry: e2e/portada-pulido.spec.ts.

const read = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const base = read("./retransmision.css");
const feed = read("./portada-feed.css");

describe("portada-5: «Última pelea» in the same letters as the other cells", () => {
  it("no rule of the tale of the tape paints a result green, red or ochre", () => {
    const rules = [...base.matchAll(/([^{}]*\.ctape[^{}]*)\{([^{}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(10);
    for (const [, selector, body] of rules) {
      expect(body, selector.trim()).not.toMatch(/--(win|loss|nc|lose)(-|\))/);
    }
    // winning is marked as the better figure of any other cell is: in full ink
    expect(base).toMatch(/\.ctape__c \.v\[data-tone="win"\]\{color:var\(--ink\)\}/);
  });
});

describe("juez-14: the news tag is white, as the mock-up's", () => {
  it("only the home's news, not the shared dim plate", () => {
    expect(feed).toMatch(/\.hnews \.story \.plate--dim\s*\{\s*background: var\(--ink\);\s*color: var\(--bg\);\s*\}/);
  });
});

describe("portada-11: the pound for pound on a phone", () => {
  it("the division is never hidden; the stance is, up to 600 px", () => {
    expect(base).not.toMatch(/\.p4r__div/);
    expect(base).toMatch(/\.p4r__meta--stance\{display:none\}/);
  });
});
