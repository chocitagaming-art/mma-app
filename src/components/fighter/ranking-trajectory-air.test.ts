import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RankingTrajectoryAir } from "@/components/fighter/ranking-trajectory-air";
import { buildRankTabs } from "@/lib/ranking-chart";
import type { RankSnapshots } from "@/lib/ranking-story";
import type { FighterRankingHistoryEntry } from "@/lib/types";

// «Trayectoria de ranking» (d-13b) as the server paints it: the HTML the
// browser gets before any JavaScript, which hydration must find identical.

function row(division: string, snapshotDate: string, rankPosition: number, isChampion = false): FighterRankingHistoryEntry {
  return { division, snapshotDate, rankPosition, isChampion };
}

function paint(rows: FighterRankingHistoryEntry[], snapshots: RankSnapshots | null = null): string {
  return renderToStaticMarkup(createElement(RankingTrajectoryAir, { tabs: buildRankTabs(rows, [], snapshots) }));
}

const TWO = [
  row("middleweight", "2023-01-01", 0, true),
  row("middleweight", "2023-06-01", 9),
  row("mens_pound_for_pound", "2023-01-01", 5),
  row("mens_pound_for_pound", "2023-06-01", 12),
];

describe("RankingTrajectoryAir", () => {
  it("tabs only with more than one series: a tablist, the first selected, its panel the only one shown", () => {
    const html = paint(TWO);
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Peso Medio</);
    expect(html).toMatch(/role="tab"[^>]*aria-selected="false"[^>]*tabindex="-1"[^>]*>Libra por libra</);
    expect(html.match(/role="tabpanel"/g)).toHaveLength(2);
    expect(html).toMatch(/data-division="mens_pound_for_pound"/);
    expect(html.match(/class="rk__panel"[^>]*hidden=""/g)).toHaveLength(1);
  });

  it("one series: no tabs", () => {
    const html = paint([row("lightweight", "2023-01-01", 8), row("lightweight", "2023-06-01", 4)]);
    expect(html).not.toContain("tablist");
    expect(html).not.toContain("tabpanel");
    expect(html).toContain('<span class="foco-cifra__txt">Del número 8 al 4</span>');
  });

  // d-7 «A + C»: the headline opens a «banda foco» (FocoCifra) whose figure
  // comes from the headline's own <b> (crítica A10). The words keep the whole
  // sentence in ink; the big figure is aria-hidden so a screen reader does not
  // hear the number twice (crítica E).
  it("the headline of the selected series, from the data (the mock-up's «De campeón a número 9»), in a foco band", () => {
    expect(paint(TWO)).toMatch(
      /<div class="rk__foco" aria-live="polite"><div class="foco-cifra foco-cifra--key"><p class="titular foco-cifra__t"><b class="num num-foco"><span aria-hidden="true">#9<\/span><\/b><span class="foco-cifra__txt">De campeón a número 9<\/span><\/p><\/div><\/div>/,
    );
  });

  it("the band is the first thing of the section and there is only one (the selected tab's)", () => {
    const html = paint(TWO);
    expect(html.match(/class="foco-cifra /g)).toHaveLength(1);
    expect(html).toMatch(/^<div class="rk"><div class="rk__foco"/);
    // the old loose headline is gone
    expect(html).not.toContain("titular--b");
  });

  it("a current champion: gold «C» on a gold-ruled band, the gold word only in the figure", () => {
    const html = paint([row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-06-01", 0, true)], {
      middleweight: ["2023-01-01", "2023-06-01"],
    });
    expect(html).toContain('<div class="foco-cifra foco-cifra--belt">');
    expect(html).toContain('<b class="num num-foco t-belt"><span aria-hidden="true">C</span></b>');
    expect(html).toContain('<span class="foco-cifra__txt">Campeón<small>');
  });

  it("an old champion («Fue campeón hasta…»): the band without a figure, «campeón» still gold in the words", () => {
    const html = paint([row("heavyweight", "2023-01-01", 0, true), row("heavyweight", "2023-03-01", 0, true)], {
      heavyweight: ["2023-01-01", "2023-03-01", "2023-06-01"],
    });
    expect(html).toContain('<div class="foco-cifra foco-cifra--belt">');
    expect(html).not.toMatch(/num-foco/);
    expect(html).toContain('<span class="foco-cifra__txt">Fue <b class="t-belt">campeón</b> hasta marzo de 2023</span>');
  });

  it("the lede stays under the words, inside the band", () => {
    const html = paint(
      [row("welterweight", "2023-01-01", 6), row("welterweight", "2023-03-01", 3), row("welterweight", "2023-06-01", 9)],
      { welterweight: ["2023-01-01", "2023-03-01", "2023-06-01"] },
    );
    expect(html).toContain(
      '<span aria-hidden="true">#9</span></b><span class="foco-cifra__txt">Hoy, número 9<small>Su mejor puesto: número 3.</small></span>',
    );
  });

  it("never a <div> inside a <p> (hydration)", () => {
    const html = paint(TWO);
    for (const p of html.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? []) expect(p).not.toMatch(/<div\b/);
  });

  it("the chart is server-drawn twice (wide and narrow), with an accessible summary", () => {
    const html = paint(TWO);
    expect(html.match(/chart__svg--wide/g)).toHaveLength(2);
    expect(html.match(/chart__svg--narrow/g)).toHaveLength(2);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Peso Medio, de 1 ene 2023 a 1 jun 2023: mejor puesto campeón');
    // at rest: no tooltip, no entrance class
    expect(html).not.toContain('class="tip');
    expect(html).toMatch(/<div class="rk">/);
  });

  it("a woman's chart says «Campeona» and never «Campeón» (the owner, 30-oct-2026)", () => {
    const html = paint([row("womens_bantamweight", "2025-07-01", 0, true), row("womens_bantamweight", "2025-08-01", 0, true)]);
    expect(html).toContain("Campeona");
    expect(html).not.toMatch(/campeón/i);
  });

  it("the milestones list, when the data has milestones", () => {
    const html = paint([row("lightweight", "2023-02-01", 9), row("lightweight", "2023-03-01", 4)], {
      lightweight: ["2023-01-01", "2023-02-01", "2023-03-01"],
    });
    expect(html).toContain('<ol class="hitos"');
    expect(html).toContain("<b>Entra en el ranking</b>");
    expect(html).toContain("<b>Mejor puesto: n.º 4</b>");
    expect(html).not.toContain("--belt");
  });

  it("no guide is painted over a marker (two milestones of the same date are stacked)", () => {
    const html = paint([row("lightweight", "2023-02-01", 9), row("lightweight", "2023-03-01", 4)], {
      lightweight: ["2023-01-01", "2023-02-01", "2023-03-01"],
    });
    for (const svg of html.match(/<svg[\s\S]*?<\/svg>/g)!.filter((s) => s.includes('class="guide"'))) {
      expect(svg.lastIndexOf('class="guide"')).toBeLessThan(svg.indexOf('class="mk"'));
    }
  });

  it("the title won is gold in both drawings and in the list, and nothing else is", () => {
    const html = paint([
      row("middleweight", "2023-01-01", 2),
      row("middleweight", "2023-06-01", 0, true),
      row("middleweight", "2023-09-01", 4),
    ]);
    expect(html.match(/class="mk mk--belt"/g)).toHaveLength(2);
    expect(html.match(/class="n n--belt"/g)).toHaveLength(1);
    expect(html).toMatch(/class="n n--belt" aria-hidden="true">2<\/span><div><b>Gana el título<\/b>/);
  });

  it("the date of a milestone and its «n.º N» never break across lines", () => {
    const html = paint([row("lightweight", "2023-02-01", 9), row("lightweight", "2023-03-01", 4)], {
      lightweight: ["2023-01-01", "2023-02-01", "2023-03-01", "2023-04-01"],
    });
    expect(html).toContain("abr\u00a02023 · Su última clasificación: n.º\u00a04 (mar\u00a02023)");
  });

  it("is the same HTML every time (no clock, no randomness)", () => {
    expect(paint(TWO)).toBe(paint(TWO));
  });

  it("nothing at all without rows", () => {
    expect(renderToStaticMarkup(createElement(RankingTrajectoryAir, { tabs: [] }))).toBe("");
  });
});
