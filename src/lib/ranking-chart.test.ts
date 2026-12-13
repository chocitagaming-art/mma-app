import { describe, expect, it } from "vitest";

import { buildRankTabs, layoutRankChart, rankChartSummary } from "@/lib/ranking-chart";
import { buildRankSeries, rankMilestones, type RankSnapshots } from "@/lib/ranking-story";
import type { FighterRankingHistoryEntry } from "@/lib/types";

// The chart of «Trayectoria de ranking» (d-13b), laid out on the server.

function row(division: string, snapshotDate: string, rankPosition: number, isChampion = false): FighterRankingHistoryEntry {
  return { division, snapshotDate, rankPosition, isChampion };
}

const LONG = [
  row("middleweight", "2019-01-01", 6),
  row("middleweight", "2019-11-01", 0, true),
  row("middleweight", "2022-12-01", 1),
  row("middleweight", "2025-11-01", 9),
];
const LONG_SNAPS: RankSnapshots = { middleweight: ["2019-01-01", "2019-11-01", "2022-12-01", "2025-11-01"] };

describe("layoutRankChart", () => {
  it("a real time axis: x follows the days, not the order of the snapshots", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    const g = layoutRankChart(s, [], "wide");
    const [a, b, c, d] = g.points.map((p) => p.x);
    // 10 months, then 37, then 35: the gaps keep their proportion
    expect((c - b) / (b - a)).toBeGreaterThan(3);
    expect(d).toBeGreaterThan(c);
    expect(g.xTicks.map((t) => t.label)).toEqual(["2019", "2020", "2021", "2022", "2023", "2024", "2025"]);
  });

  it("the top is better: the champion row is the highest, then #1 … #15", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    const g = layoutRankChart(s, [], "wide");
    const ys = g.points.map((p) => p.y);
    expect(ys[1]).toBe(g.plot.top); // champion
    expect(ys[1]).toBeLessThan(ys[2]); // #1 below the champion
    expect(ys[2]).toBeLessThan(ys[0]); // #6 below #1
    expect(g.yTicks.map((t) => t.label)).toEqual(["Campeón", "#1", "#5", "#10", "#15"]);
    expect(g.champY).toBe(g.plot.top);
    expect(g.champ).not.toBe("");
  });

  it("narrow: «C» on the axis, short years, the milestones in rows under it", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    const hitos = rankMilestones(s, []);
    const g = layoutRankChart(s, hitos, "narrow");
    expect(g.yTicks[0].label).toBe("C");
    expect(g.xTicks[0].label).toBe("'19");
    expect(g.marks).toHaveLength(hitos.length);
    for (const m of g.marks) expect(m.cy).toBeGreaterThan(g.plot.bottom);
    expect(g.h).toBeGreaterThan(300 - 34 + 34);
  });

  it("women: «Campeona» on the axis and in the tooltips", () => {
    const [s] = buildRankSeries([row("womens_bantamweight", "2025-07-01", 0, true), row("womens_bantamweight", "2025-08-01", 0, true)], null);
    const g = layoutRankChart(s, [], "wide");
    expect(g.yTicks[0].label).toBe("Campeona");
    expect(g.points.map((p) => p.tip)).toEqual(["1 jul 2025 · Campeona", "1 ago 2025 · Campeona"]);
    expect(g.end.label).toBe("Campeona");
  });

  it("the pound-for-pound starts at #1 (no champion row)", () => {
    const [s] = buildRankSeries([row("mens_pound_for_pound", "2025-01-01", 1), row("mens_pound_for_pound", "2025-03-01", 4)], null);
    const g = layoutRankChart(s, [], "wide");
    expect(g.yTicks.map((t) => t.label)).toEqual(["#1", "#5", "#10", "#15"]);
    expect(g.points[0].y).toBe(g.plot.top);
    expect(g.champY).toBeNull();
  });

  it("a short span counts months", () => {
    const [s] = buildRankSeries([row("flyweight", "2025-09-10", 12), row("flyweight", "2025-11-19", 10)], null);
    const g = layoutRankChart(s, [], "wide");
    expect(g.xTicks.map((t) => t.label)).toEqual(["sept 25", "oct 25", "nov 25"]);
  });

  it("out of the ranking: dashed gap between two stays, hollow end and no «today»", () => {
    const [s] = buildRankSeries(
      [row("lightweight", "2023-01-01", 8), row("lightweight", "2023-04-01", 10)],
      { lightweight: ["2023-01-01", "2023-02-01", "2023-04-01", "2023-05-01"] },
    );
    const g = layoutRankChart(s, [], "wide");
    expect(g.gaps).toMatch(/^M[\d.]+ [\d.]+L[\d.]+ [\d.]+$/);
    expect(g.end.current).toBe(false);
    expect(g.end.x).toBe(g.points[1].x);
  });

  it("current: the line runs on to the «today» diamond with his place", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    const g = layoutRankChart(s, [], "wide");
    expect(g.end).toMatchObject({ current: true, label: "#9" });
    expect(g.end.x).toBeGreaterThan(g.points[3].x);
    expect(g.end.x).toBeLessThanOrEqual(g.w);
  });

  it("«Sale del ranking» months after his last snapshot: the axis reaches it (Bruno Silva floated 143 px outside)", () => {
    const [s] = buildRankSeries(
      [row("flyweight", "2023-04-01", 15), row("flyweight", "2025-12-01", 14)],
      { flyweight: ["2023-01-01", "2023-04-01", "2025-12-01", "2026-06-01"] },
    );
    const hitos = rankMilestones(s, []);
    expect(hitos.at(-1)).toMatchObject({ title: "Sale del ranking", date: "2026-06-01" });
    for (const layout of ["wide", "narrow"] as const) {
      const g = layoutRankChart(s, hitos, layout);
      for (const m of g.marks) expect(m.cx, layout).toBeLessThanOrEqual(g.plot.right);
      expect(g.xTicks.at(-1)!.x, layout).toBeLessThanOrEqual(g.plot.right);
    }
  });

  it("the end label keeps clear of the last marker: under the diamond, or past the marker on the bottom row", () => {
    const out = (rank: number) => {
      const [s] = buildRankSeries(
        [row("lightweight", "2019-01-01", 8), row("lightweight", "2025-05-01", rank)],
        { lightweight: ["2018-12-01", "2019-01-01", "2025-05-01", "2025-06-01"] },
      );
      return layoutRankChart(s, rankMilestones(s, []), "wide");
    };
    for (const rank of [10, 15]) {
      const g = out(rank);
      const { tx, ty } = g.end;
      const label = { l: tx, r: tx + 32, t: ty - 11, b: ty };
      for (const m of g.marks) {
        const apart = m.cx + 11 <= label.l || m.cx - 11 >= label.r || m.cy + 11 <= label.t || m.cy - 11 >= label.b;
        expect(apart, `#${rank}: the mark ${m.n} over the label`).toBe(true);
      }
      // never on the years of the axis, nor outside the drawing
      expect(ty).toBeLessThanOrEqual(g.plot.bottom);
      expect(label.r).toBeLessThanOrEqual(g.w);
    }
    expect(out(10).end.ty).toBeGreaterThan(out(10).end.y);
  });

  it("no marker near the end: the label stays up and to the right, as it was", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    const { x, y, tx, ty } = layoutRankChart(s, rankMilestones(s, []), "wide").end;
    expect([tx, ty]).toEqual([Math.round((x + 10) * 10) / 10, Math.round((y - 10) * 10) / 10]);
  });

  it("only the marker of the title won is gold", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    const hitos = rankMilestones(s, []);
    for (const layout of ["wide", "narrow"] as const) {
      const gold = layoutRankChart(s, hitos, layout).marks.filter((m) => m.belt);
      expect(gold.map((m) => hitos[m.n - 1].title)).toEqual(["Gana el título"]);
    }
  });

  it("is deterministic (same input, same drawing: server and client agree)", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    expect(layoutRankChart(s, rankMilestones(s, []), "wide")).toEqual(layoutRankChart(s, rankMilestones(s, []), "wide"));
  });
});

describe("buildRankTabs: the band's figure (d-7 «A + C», crítica A10)", () => {
  it("each tab carries its own figure, from its own headline", () => {
    const tabs = buildRankTabs(
      [
        row("lightweight", "2023-01-01", 0, true),
        row("lightweight", "2023-06-01", 3),
        row("mens_pound_for_pound", "2023-01-01", 5),
        row("mens_pound_for_pound", "2023-06-01", 12),
      ],
      [],
      null,
    );
    expect(tabs.map((t) => [t.key, t.focus])).toEqual([
      ["lightweight", { figure: "#3", tone: "key" }],
      // «Su mejor puesto del libra por libra: número 5» (today the 12): the headline's own figure
      ["mens_pound_for_pound", { figure: "#5", tone: "key" }],
    ]);
  });

  it("a current champion: gold «C»; an old one («Fue campeón hasta…»): no figure", () => {
    const [now] = buildRankTabs([row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-06-01", 0, true)], [], {
      middleweight: ["2023-01-01", "2023-06-01"],
    });
    expect(now.focus).toEqual({ figure: "C", tone: "belt" });
    const [old] = buildRankTabs([row("heavyweight", "2023-01-01", 0, true), row("heavyweight", "2023-03-01", 0, true)], [], {
      heavyweight: ["2023-01-01", "2023-03-01", "2023-06-01"],
    });
    expect(old.focus).toBeUndefined();
  });
});

describe("rankChartSummary", () => {
  it("says the span, the best place and the last one", () => {
    const [s] = buildRankSeries(LONG, LONG_SNAPS);
    expect(rankChartSummary(s)).toBe(
      "Peso Medio, de 1 ene 2019 a 1 nov 2025: mejor puesto campeón; en la última clasificación, número 9.",
    );
  });
});
