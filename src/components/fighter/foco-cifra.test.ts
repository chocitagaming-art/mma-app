import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FocoCifra, type FocoCifraProps } from "@/components/fighter/foco-cifra";

// d-7 «A + C» (T0): the fighter page's «banda foco», one protagonist figure per
// section on a flat plate with a 5 px rule of the tone's colour. The figure is
// the DIRECT child of the .titular (e2e/entonacion.spec.ts counts `:scope > b`,
// and the header's `.fh .racha-t > b` is measured in jaula-contraste.spec.ts).

const render = (props: Partial<FocoCifraProps> & { title: ReactNode }) =>
  renderToStaticMarkup(createElement(FocoCifra, { tone: "key", ...props } as FocoCifraProps));

describe("FocoCifra", () => {
  it("tone blue: the figure is b.t-blue.num-foco, the direct child of the .titular", () => {
    const html = render({ figure: "73 %", tone: "blue", title: "De lo que le conectan va a la cabeza" });
    expect(html).toMatch(/^<div class="foco-cifra foco-cifra--blue">/);
    expect(html).toMatch(/<p class="titular foco-cifra__t"><b class="num num-foco t-blue">73 %<\/b>/);
    expect(html).toContain("De lo que le conectan va a la cabeza");
  });

  it("tone key: a bare red <b> (no t- class), and the rule in red", () => {
    const html = render({ figure: "3,23", title: "Conecta golpes" });
    expect(html).toContain('class="foco-cifra foco-cifra--key"');
    expect(html).toContain('<b class="num num-foco">3,23</b>');
    expect(html).not.toMatch(/t-(key|blue|belt|plain|duel)/);
  });

  it("tone belt and plain keep the system's t-belt / t-plain; duel draws both rules, figure in red", () => {
    expect(render({ figure: "4", tone: "belt", title: "x" })).toContain('<b class="num num-foco t-belt">4</b>');
    expect(render({ figure: "4", tone: "plain", title: "x" })).toContain('<b class="num num-foco t-plain">4</b>');
    const duel = render({ figure: "57 %", tone: "duel", title: "x" });
    expect(duel).toContain('class="foco-cifra foco-cifra--duel"');
    expect(duel).toContain('<b class="num num-foco">57 %</b>');
  });

  it("without a figure it paints no <b> at all (a band with only its words)", () => {
    const html = render({ title: "Sin racha activa", className: "racha-t racha-t--none" });
    expect(html).not.toContain("<b");
    expect(html).toContain('<p class="titular foco-cifra__t racha-t racha-t--none">');
  });

  it("size xl gives the page's one .num-xl (the header's streak), never .num-foco", () => {
    const html = render({ figure: 2, size: "xl", as: "h2", title: "victorias seguidas", className: "racha-t", ariaLabel: "2 victorias seguidas" });
    expect(html).toContain('<h2 class="titular foco-cifra__t racha-t" aria-label="2 victorias seguidas"><b class="num num-xl">2</b>');
    expect(html).not.toContain("num-foco");
  });

  it("bare: the headline with no plate and no rule («Cómo gana», option C)", () => {
    const html = render({ figure: "22", bare: true, title: "de sus 37 victorias" });
    expect(html).toContain('class="foco-cifra foco-cifra--key foco-cifra--bare"');
  });

  it("aside goes next to the headline, outside the .titular", () => {
    const html = render({ figure: "3,23", title: "Conecta", aside: createElement("span", null, "leyenda") });
    expect(html).toMatch(/<\/p><div class="foco-cifra__aside"><span>leyenda<\/span><\/div><\/div>$/);
  });

  it("is neither a client module nor server-only (loading.tsx and RankingTrajectoryAir both use it)", () => {
    const src = readFileSync(join(process.cwd(), "src/components/fighter/foco-cifra.tsx"), "utf8");
    expect(src).not.toMatch(/^\s*["']use client["']/m);
    const imports = src.match(/^import[^;]*;/gm) ?? [];
    expect(imports.join("\n")).not.toMatch(/server-only|next\/headers|next\/navigation|@\/lib\/queries/);
    expect(imports.every((line) => /from "react"|from "lucide-react"/.test(line)), imports.join("\n")).toBe(true);
    expect(src).not.toMatch(/^\s*["']use server["']/m);
  });
});
