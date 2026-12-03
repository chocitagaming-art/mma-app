import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The home on a phone, 3-dic-2026 (owner: «en móvil tiene que quedar muy bien
// estructurado»). Two fixes of retransmision.css, pinned here as CSS; the real
// geometry is the e2e's (portada-p4p.spec.ts keeps the plates off «Comparar»).

const css = readFileSync(fileURLToPath(new URL("./retransmision.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The `@media (…)` blocks with exactly this query (balanced braces), concatenated. */
function mediaBlocks(query: string): string {
  const head = `@media ${query}{`;
  let out = "";
  for (let start = css.indexOf(head); start >= 0; start = css.indexOf(head, start + 1)) {
    let depth = 0;
    for (let i = start + head.length - 1; i < css.length; i++) {
      if (css[i] === "{") depth++;
      if (css[i] === "}" && --depth === 0) {
        out += css.slice(start + head.length, i);
        break;
      }
    }
  }
  return out;
}

/** Declarations of the rule whose whole selector is `selector`, in `text` (last one wins). */
function decls(text: string, selector: string): Map<string, string> {
  const out = new Map<string, string>();
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const m of text.matchAll(new RegExp(`(?:^|[}\\s])${esc}\\{([^}]*)\\}`, "g"))) {
    for (const d of m[1].split(";")) {
      const at = d.indexOf(":");
      if (at > 0) out.set(d.slice(0, at).trim(), d.slice(at + 1).trim());
    }
  }
  return out;
}

const px = (v: string | undefined) => {
  expect(v, "a px length").toMatch(/^(0|-?\d+(\.\d+)?px)$/);
  return parseFloat(v!);
};

/** `margin: a b` / `padding: a b` (or one value) → [vertical, horizontal]. */
const pair = (v: string | undefined): [number, number] => {
  const parts = (v ?? "").split(/\s+/);
  expect(parts.length, `${v}: one or two values`).toBeLessThanOrEqual(2);
  return [px(parts[0]), px(parts[1] ?? parts[0])];
};

describe("[s22] Libra por libra: «Comparar» is a 44 x 44 px target that moves nothing", () => {
  const cmp = decls(css, ".p4r__cmp");
  // What the link took before (min-height: 32px, no margin, no padding).
  const OLD_HEIGHT = 32;

  it("is at least 44 px tall and 44 px wide", () => {
    expect(px(cmp.get("min-height"))).toBeGreaterThanOrEqual(44);
    expect(px(cmp.get("min-width"))).toBeGreaterThanOrEqual(44);
  });

  it("the negative margin gives back exactly what the target grew: the row and the text stay put", () => {
    const [mv, mh] = pair(cmp.get("margin"));
    const [pv, ph] = pair(cmp.get("padding"));
    expect(px(cmp.get("min-height")) + 2 * mv, "footprint in the line").toBe(OLD_HEIGHT);
    expect(pv).toBe(0);
    expect(ph + mh, "the text does not move sideways").toBe(0);
  });

  it("on a phone the target keeps 8 px from the record and the fight count before it", () => {
    const rec = decls(mediaBlocks("(max-width:600px)"), ".p4r__rec");
    // gap: row column
    const column = px(rec.get("gap")!.split(/\s+/)[1]);
    const [, mh] = pair(cmp.get("margin"));
    expect(column + mh).toBeGreaterThanOrEqual(8);
  });
});

describe("[h-11] co-main: on a phone the «vs» opens the blue side's line", () => {
  const phone = mediaBlocks("(max-width:600px)");

  it("a forced line break before .vsx, only on a phone", () => {
    expect(decls(phone, ".co__m .vsx::before").get("content")).toBe('"\\A"');
    expect(decls(phone, ".co__m .vsx::before").get("white-space")).toBe("pre");
    // The only such rule in the sheet is the phone's: the desktop line is untouched.
    expect(css.split(".co__m .vsx::before").length - 1).toBe(1);
  });

  it("no left margin there: the «vs» starts flush with the line", () => {
    expect(decls(phone, ".co__m .vsx").get("margin-left")).toBe("0");
  });
});
