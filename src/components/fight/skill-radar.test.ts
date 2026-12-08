import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SkillRadar } from "@/components/fight/skill-radar";
import type { SkillAxes } from "@/lib/skill-radar";

// d-4 · the server markup of the .rdr block is the FINAL frame: whole shapes,
// full bars, no animation state. e2e/cara-a-cara.spec.ts counts its rows.

const RED: SkillAxes = { striking: 84, grappling: 43, defense: 28, experience: 74, cardio: 66 };
const BLUE: SkillAxes = { striking: 82, grappling: 33, defense: 72, experience: 33, cardio: 65 };

function render(red: SkillAxes | null, blue: SkillAxes | null) {
  return renderToStaticMarkup(
    createElement(SkillRadar, {
      radar: { red, blue, divisionLabel: "Peso semipesado" },
      redName: "Jiri Prochazka",
      blueName: "Jamahal Stirling",
    }),
  );
}

describe("SkillRadar · the highlighted axis (mock-up A: colour only, no plate)", () => {
  it("🪤 no ink plate behind its name: it covered the top of its figures (3422 «DEFENSA» over «41 · 71»)", () => {
    const html = render(RED, BLUE);
    expect(html).toMatch(/class="ax mx"/u);
    const mx = html.slice(html.indexOf('class="ax mx"'));
    expect(mx.slice(0, mx.indexOf('class="val"'))).not.toContain("<rect");
  });
});

describe("SkillRadar (server markup)", () => {
  it("con los dos: telaraña, dos formas, cinco filas en espejo y Defensa destacada", () => {
    const html = render(RED, BLUE);
    expect(html.match(/class="rdr__r[ "]/g)).toHaveLength(5);
    expect(html).toContain('class="ser ser--b"');
    expect(html).toContain('class="ser ser--r"');
    expect(html.match(/class="rg/g)).toHaveLength(4);
    expect(html).toMatch(/class="rdr__r max"[^>]*data-i="2"/);
    expect(html).toContain('class="gap"');
    expect(html).toContain("+44 Stirling");
    expect(html).toContain('class="rdr__pct"');
    expect(html).toContain('<details class="rdr__more">');
    // final frame: nothing hidden or scaled down in the markup
    expect(html).not.toMatch(/opacity:\s*0[;"]/);
    expect(html).not.toContain("scale(");
  });

  it("nunca un bloque dentro de un <p> (React #418)", () => {
    const html = render(RED, BLUE);
    for (const p of html.match(/<p[\s>][\s\S]*?<\/p>/g) ?? []) {
      expect(p).not.toMatch(/<(div|figure|details|table|dl|section)[\s>]/);
    }
  });

  it("con un solo lado: una forma, «—» en el otro y sin eje destacado", () => {
    const html = render(RED, null);
    expect(html).toContain('class="ser ser--r"');
    expect(html).not.toContain('class="ser ser--b"');
    expect(html).not.toContain('class="gap"');
    expect(html).not.toContain("rdr__r max");
    expect(html.match(/class="rdr__v r" role="cell">—</g)).toHaveLength(5);
  });

  it("sin ninguno: no pinta nada (el aviso lo pone la página)", () => {
    expect(render(null, null)).toBe("");
  });
});

describe("SkillRadar · the headline (slot 7, option A)", () => {
  // Mock-up A (8-dic-2026, side by side): the radar's headline is a band
  // headline (titular--b), the size of «Dónde pegó»'s, not the hero's.
  it("opens with a .titular written from the figures; a blue leader's figure is t-blue", () => {
    const html = render(RED, BLUE);
    expect(html).toMatch(/<p class="titular titular--b rdr-titular" data-radar-headline="">Stirling, muy superior en defensa: <b class="t-blue">\+44<\/b>/);
    expect(html.indexOf("data-radar-headline")).toBeLessThan(html.indexOf('class="rdr__r'));
  });
  it("one side only: no headline", () => {
    expect(render(RED, null)).not.toContain("data-radar-headline");
  });
});
