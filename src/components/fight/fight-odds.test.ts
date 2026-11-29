import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightOddsLine } from "@/components/fight/fight-odds";

// s22, tanda 4 · «pelea-pasada» + «rotulo-casas» (final/pelea.html §6): in a
// finished fight the odds go to the BOTTOM, in one line, «Favorito de las
// casas», never the model. Until 29-nov a finished fight drew the big
// «Favorito del mercado» card right under the result (MarketOnlyCard).

const base = {
  redName: "Mateusz Gamrot",
  blueName: "Quillan Salkilld",
  redId: 1,
  blueId: 2,
  oddsRed: 1.324,
  oddsBlue: 3.481,
};

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("FightOddsLine", () => {
  it("favourite won: «Favorito de las casas», both sides with % and odds with a comma, and «Acertó el favorito»", () => {
    const html = renderToStaticMarkup(createElement(FightOddsLine, { ...base, winnerId: 1, cancelled: false }));
    const t = texto(html);
    expect(html).toContain('id="cuotas"');
    expect(html).toMatch(/<h2[^>]*>Favorito de las casas<\/h2>/);
    // 1.324 / 3.481 without the margin → 72 % / 28 %.
    expect(t).toContain("Gamrot 72 % · cuota 1,32");
    expect(t).toContain("Salkilld 28 % · cuota 3,48");
    expect(html).toMatch(/class="l fav"/);
    expect(html).toContain("hit hit--ok");
    expect(t).toContain("Acertó el favorito");
    expect(t).not.toContain("Predicción del modelo");
  });

  it("favourite lost: «Sorpresa» (hollow mark)", () => {
    const html = renderToStaticMarkup(createElement(FightOddsLine, { ...base, winnerId: 2, cancelled: false }));
    expect(html).toContain("hit hit--ko");
    expect(texto(html)).toContain("Sorpresa");
    expect(texto(html)).not.toContain("Acertó");
  });

  it("even line (1,92 / 1,91 → 50 % / 50 %): no favourite in bold and no «Sorpresa», a neutral «Igualada»", () => {
    // /fights/18726 (Albazi vs Costa): the line read 50 % · 50 %, bolded Costa
    // as the favourite and, as Albazi won, said «Sorpresa».
    const html = renderToStaticMarkup(
      createElement(FightOddsLine, { ...base, oddsRed: 1.92, oddsBlue: 1.91, winnerId: 1, cancelled: false }),
    );
    const t = texto(html);
    expect(t).toContain("Gamrot 50 % · cuota 1,92");
    expect(t).toContain("Salkilld 50 % · cuota 1,91");
    expect(html).not.toContain("fav");
    expect(html).not.toContain("hit--");
    expect(t).not.toContain("Sorpresa");
    expect(t).not.toContain("Acertó");
    expect(t).toContain("Igualada");
  });

  it("no official winner (draw, no contest): no mark", () => {
    const html = renderToStaticMarkup(createElement(FightOddsLine, { ...base, winnerId: null, cancelled: false }));
    expect(html).not.toContain("hit--");
  });

  it("cancelled: the line stays without a mark and says these were the odds before the cancellation", () => {
    const html = renderToStaticMarkup(createElement(FightOddsLine, { ...base, winnerId: null, cancelled: true }));
    expect(html).not.toContain("hit--");
    expect(texto(html)).toContain("Las cuotas que había antes de la cancelación");
  });

  it("without a valid line there is nothing", () => {
    const html = renderToStaticMarkup(
      createElement(FightOddsLine, { ...base, oddsRed: null, oddsBlue: null, winnerId: 1, cancelled: false }),
    );
    expect(html).toBe("");
  });
});
