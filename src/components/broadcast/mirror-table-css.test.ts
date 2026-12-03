import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// s22 / h-7 (3-dic-2026): on a phone the mirrored rows (.mir, retransmision.css) reserved
// 3.9rem per figure while the figure was a 1.1rem Saira at 118 %: «119/246», «97/220» and
// «202/39» in the live stats ran ~7 px into the blue bar at 320, 360 and 390. The fix sizes the
// figure columns in ch of the figures' own face (the row carries the same font, so 7ch holds
// «999/999»), tabular figures (a «/» is never wider than a digit) and a narrower stretch so
// both bars still show at 320. Real geometry: e2e/cara-a-cara.spec.ts («tablas en espejo»).

const css = readFileSync(fileURLToPath(new URL("../../app/retransmision.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** The body of every `@media <query>{…}` block with exactly that query (balanced braces). */
function mediaBlocks(query: string): string {
  const head = `@media ${query}{`;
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

/** The declarations of `selector{…}` inside a block (exact selector, start of a rule). */
function rule(block: string, selector: string): string {
  const m = new RegExp(`(?:^|[\\s}])${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`).exec(block);
  return m ? m[1] : "";
}

function prop(decls: string, name: string): string | null {
  const m = new RegExp(`(?:^|;|\\s)${name}:([^;]+)`).exec(decls);
  return m ? m[1].trim() : null;
}

const phone = mediaBlocks("(max-width:640px)");
const row = rule(phone, ".mir__r");
const fig = rule(phone, ".mir__v");

/** «minmax(0,1fr) 7ch 6.8rem 7ch minmax(0,1fr)» → its five tracks. */
function tracks(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of value) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === " " && depth === 0) {
      if (cur) out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

// Saira 700's «0» advance as a share of the font size, measured in Chromium on 3-dic-2026
// (17.6 px: 9.52 px at 85 %, 12.39 px at 118 %). The figure «999/999» with tabular-nums
// measured 63.3 px at 85 %, under its 7ch (66.6 px).
const CH_EM: Record<string, number> = { "85%": 9.52 / 17.6, "118%": 12.39 / 17.6 };

describe("filas en espejo en el móvil (≤ 640 px)", () => {
  it("las dos columnas de cifra reservan 7ch («999/999») y son iguales", () => {
    const t = tracks(prop(row, "grid-template-columns") ?? "");
    expect(t).toHaveLength(5);
    expect(t[1]).toBe(t[3]);
    const m = /^(\d+(?:\.\d+)?)ch$/.exec(t[1]);
    expect(m, `la columna de cifra va en ch, no en rem: «${t[1]}»`).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(7);
  });

  it("la fila lleva la misma letra que la cifra, para que el ch sea el de la cifra", () => {
    const font = prop(row, "font") ?? "";
    const rowSize = /(\d+(?:\.\d+)?rem)\//.exec(font)?.[1];
    expect(rowSize, `la fila no fija tamaño de letra: «${font}»`).toBeTruthy();
    expect(prop(fig, "font-size")).toBe(rowSize);
    expect(font).toContain("var(--f-display)");
    expect(/^700\s/.test(font), "mismo grosor que .mir__v (700)").toBe(true);
    expect(prop(row, "font-stretch")).toBe(prop(fig, "font-stretch"));
  });

  it("las cifras son tabulares en la fila y en la celda (la «/» no supera a un dígito)", () => {
    expect(prop(row, "font-variant-numeric")).toBe("tabular-nums");
    // .mir__v's base rule uses the `font` shorthand, which resets the variants: the phone rule must set it again.
    expect(prop(fig, "font-variant-numeric")).toBe("tabular-nums");
  });

  it("a 320 px quedan barras visibles a los dos lados (≥ 8 px cada una)", () => {
    const t = tracks(prop(row, "grid-template-columns") ?? "");
    const stretch = prop(row, "font-stretch") ?? "";
    expect(Object.keys(CH_EM), `anchura sin medir: «${stretch}»`).toContain(stretch);
    const sizePx = Number(/(\d+(?:\.\d+)?)rem\//.exec(prop(row, "font") ?? "")![1]) * 16;
    const figPx = Number(t[1].replace("ch", "")) * CH_EM[stretch] * sizePx;
    const labelPx = Number(t[2].replace("rem", "")) * 16;
    const gapPx = Number((prop(row, "gap") ?? "").replace("px", ""));
    const inner = 320 - 2 * 16; // --gut is 16 px at 320
    const bar = (inner - 2 * figPx - labelPx - 4 * gapPx) / 2;
    expect(bar).toBeGreaterThanOrEqual(8);
  });
});
