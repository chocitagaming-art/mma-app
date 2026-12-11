import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CASAS_NOTE, CasasPred, SplitBar, splitPercents } from "@/components/broadcast/split-bar";

// ONE red/blue % bar for the site (review of 29-nov: it was written twice, in
// fight-face-off.tsx and market-model-comparison.tsx, with the odds note
// copied word for word in both).

describe("SplitBar", () => {
  it("rounds red and gives blue the rest, so the two add up to 100", () => {
    expect(splitPercents(0.594)).toEqual({ red: 59, blue: 41 });
    expect(splitPercents(0.425)).toEqual({ red: 43, blue: 57 });
    expect(splitPercents(1.2)).toEqual({ red: 100, blue: 0 });
  });

  it("draws red left and blue right with their widths and its accessible name", () => {
    const html = renderToStaticMarkup(createElement(SplitBar, { red: 0.42, label: (r, b) => `rojo ${r} azul ${b}` }));
    expect(html).toMatch(/class="pred__bar" role="img" aria-label="rojo 42 azul 58"/);
    expect(html).toMatch(/class="pred__r"[^>]*--w:42%[^>]*><b>42 %<\/b>/);
    expect(html).toMatch(/class="pred__b"[^>]*--w:58%[^>]*><b>58 %<\/b>/);
  });
});

describe("nobody draws the bar by hand any more", () => {
  // d-7 (T2): the fighter page's «Favorito de las casas» band (casas-foco.tsx)
  // draws its own hatched bar, but with splitPercents and CASAS_NOTE from here.
  for (const ruta of ["../fight/fight-face-off.tsx", "../market-model-comparison.tsx", "../fighter/casas-foco.tsx"]) {
    it(`${ruta.split("/").pop()} uses SplitBar / CasasPred`, () => {
      const src = readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");
      expect(src).not.toContain('className="pred__bar"');
      expect(src).not.toContain("Probabilidad de las cuotas");
    });
  }
});

describe("CasasPred", () => {
  it("says «Favorito de las casas», names both fighters and carries the odds note", () => {
    const html = renderToStaticMarkup(
      createElement(CasasPred, { redImplied: 0.59, redName: "Israel Adesanya", blueName: "Shara Magomedov", aside: "sin margen" }),
    );
    expect(html).toContain('<span class="lbl">Favorito de las casas</span><span class="lbl">sin margen</span>');
    expect(html).toContain('aria-label="Las casas de apuestas dan a Israel Adesanya un 59 % y a Shara Magomedov un 41 %"');
    expect(html).toContain(CASAS_NOTE);
  });
});
