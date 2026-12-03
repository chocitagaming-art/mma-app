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
    expect(html).toContain("Del número 8 al <b>4</b>");
  });

  it("the headline of the selected series, from the data (the mock-up's «De campeón a número 9»)", () => {
    expect(paint(TWO)).toMatch(/<p class="titular titular--b" aria-live="polite">De campeón a número <b>9<\/b><\/p>/);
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
  });

  it("is the same HTML every time (no clock, no randomness)", () => {
    expect(paint(TWO)).toBe(paint(TWO));
  });

  it("nothing at all without rows", () => {
    expect(renderToStaticMarkup(createElement(RankingTrajectoryAir, { tabs: [] }))).toBe("");
  });
});
