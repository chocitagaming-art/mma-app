import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CASAS_NOTE } from "@/components/broadcast/split-bar";
import { CasasFoco } from "@/components/fighter/casas-foco";

// d-7 «A + C» (T2, Op-AC-foco-y-esquinas §2): «Favorito de las casas» on the
// fighter page is the section's banda foco. HIS percentage is the protagonist
// figure, in his corner's colour (D3: the corners are the real ones, so on
// Lopes's page his 42 % is blue); the rival's goes small in the other colour.
// The bar: red filled on the left, blue hatched on the right. The rounding is
// the site's one (splitPercents: red rounded, blue the rest).

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

const RED = { name: "Charles Oliveira" };
const BLUE = { name: "Diego Lopes" };

describe("CasasFoco", () => {
  it("his page in the red corner: his figure big and red, the rival's small and blue, the bar red filled against blue hatched", () => {
    const html = renderToStaticMarkup(
      createElement(CasasFoco, { redImplied: 0.577, red: RED, blue: BLUE, own: "red", division: "Peso Ligero" }),
    );
    expect(html).toMatch(/class="cfoco"[^>]*data-own="red"/);
    // the banda foco, its figure a direct child of the .titular (entonacion.spec.ts)
    expect(html).toMatch(/class="foco-cifra [^"]*"><p class="titular foco-cifra__t[^"]*"><b class="num num-foco">58 %<\/b>/);
    expect(html).toMatch(/class="cfoco__rv"[^>]*><b class="num cfoco__n t-blue">42 %<\/b>/);
    expect(texto(html)).toContain("Favorito de las casas · Peso Ligero");
    expect(html).toMatch(/class="cfoco__r" style="--w:58%"/);
    expect(html).toMatch(/class="cfoco__b hb" style="--w:42%"/);
    expect(html).toContain('role="img" aria-label="Las casas de apuestas dan a Charles Oliveira un 58 % y a Diego Lopes un 42 %"');
    // the legend says which is which without colour
    expect(texto(html)).toContain("Oliveira (lleno)");
    expect(texto(html)).toContain("Lopes (rayado)");
    expect(html).toContain(CASAS_NOTE);
  });

  it("D3 · his page in the blue corner: his figure big and blue (t-blue), the rival's small and red; the bar still starts red", () => {
    const html = renderToStaticMarkup(createElement(CasasFoco, { redImplied: 0.577, red: RED, blue: BLUE, own: "blue" }));
    expect(html).toMatch(/class="cfoco"[^>]*data-own="blue"/);
    expect(html).toMatch(/<p class="titular foco-cifra__t[^"]*"><b class="num num-foco t-blue">42 %<\/b>/);
    expect(html).toMatch(/class="cfoco__rv"[^>]*><b class="num cfoco__n">58 %<\/b>/);
    expect(html).toMatch(/class="cfoco__r" style="--w:58%"/);
    expect(texto(html)).toContain("Lopes");
  });

  it("uses the site's rounding: red rounded, blue the rest (0.425 → 43 / 57, never 43 / 58)", () => {
    const html = renderToStaticMarkup(createElement(CasasFoco, { redImplied: 0.425, red: RED, blue: BLUE, own: "red" }));
    expect(html).toContain(">43 %</b>");
    expect(html).toContain(">57 %</b>");
    expect(html).not.toContain(">58 %</b>");
  });

  it("without odds: the band, no figure and no bar, and it says the odds are not out yet", () => {
    const html = renderToStaticMarkup(createElement(CasasFoco, { redImplied: null, red: RED, blue: BLUE, own: "red" }));
    expect(html).toContain('class="foco-cifra ');
    expect(html).not.toContain("<b");
    expect(html).not.toContain("cfoco__bar");
    expect(texto(html)).toContain("Las casas aún no dan cuotas");
    expect(texto(html)).not.toContain("Favorito de las casas");
  });

  it("is not a client component and imports nothing server-only (the page is a server component)", () => {
    const src = readFileSync(fileURLToPath(new URL("./casas-foco.tsx", import.meta.url)), "utf8");
    expect(src).not.toMatch(/^["']use client["']/m);
    expect(src).toContain("splitPercents");
    expect(src).toContain("CASAS_NOTE");
  });
});
