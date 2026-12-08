import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { GripTable } from "@/components/fight/grip-table";

// [d-19] Inventory of 8-dic-2026: the flat grip bar (FightGrip) was replaced
// on purpose by the bands of «La pelea» and this table, but its WORDS went with
// it: «Topuria lo tuvo sujeto medio minuto más que Oliveira» and «El 56 % del
// combate se peleó agarrado». They are the grip's story (and text Google
// reads); they come back under the table.

const texto = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

const input = {
  redControlSeconds: 40,
  blueControlSeconds: 100,
  rounds: [],
  redName: "Charles Oliveira",
  blueName: "Ilia Topuria",
  redId: 1,
  blueId: 2,
  winnerId: 2,
  method: "KO/TKO",
  endRound: 1,
  endTime: "4:30",
};

describe("GripTable", () => {
  it("carries the grip's headline and its grappled line over the table", () => {
    const html = renderToStaticMarkup(createElement(GripTable, input));
    const t = texto(html);
    expect(t).toMatch(/Topuria lo tuvo sujeto .+ más que Oliveira/);
    expect(t).toMatch(/combate se peleó agarrado|agarrad/);
    expect(html).toContain('data-testid="grip-headline"');
    // under the table (its caption is the title), over the source note
    expect(html.indexOf('data-testid="grip-headline"')).toBeGreaterThan(html.indexOf("</table>"));
    expect(html.indexOf('data-testid="grip-headline"')).toBeLessThan(html.indexOf('class="pacta__tn"'));
  });

  it("nothing to say, nothing drawn (no headline without the table)", () => {
    expect(renderToStaticMarkup(createElement(GripTable, { ...input, redName: null }))).toBe("");
  });
});
