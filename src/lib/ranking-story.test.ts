import { describe, expect, it } from "vitest";

import type { HeadSeg } from "@/lib/headline-segs";
import {
  buildRankSeries,
  dayMonthYear,
  monthYear,
  rankFocus,
  rankHeadline,
  rankMilestones,
  shortMonth,
  type RankSnapshots,
} from "@/lib/ranking-story";
import type { FighterHistoryItem, FighterRankingHistoryEntry } from "@/lib/types";

// «Trayectoria de ranking» of the fighter page (d-13b): the headline and the
// milestones are written ONLY from the fighter's ranking rows and the dates the
// division was published (the snapshots). Nothing comes from the mock-up.

function row(division: string, snapshotDate: string, rankPosition: number, isChampion = false): FighterRankingHistoryEntry {
  return { division, snapshotDate, rankPosition, isChampion };
}

function fight(partial: Partial<FighterHistoryItem>): FighterHistoryItem {
  return {
    fightId: 1,
    eventId: 1,
    eventName: "UFC",
    eventDate: null,
    opponentId: 2,
    opponentName: "Rival",
    result: "win",
    method: null,
    endRound: null,
    endTime: null,
    weightClass: null,
    videoUrl: null,
    ...partial,
  };
}

/** The headline as plain text, figures wrapped in [ ] (gold ones in {{ }}). */
function text(segs: HeadSeg[]): string {
  return segs
    .map((seg) => (typeof seg === "string" ? seg : seg.tone === "belt" ? `{{${seg.b}}}` : `[${seg.b}]`))
    .join("");
}

const MONTHS = ["2023-01-01", "2023-02-01", "2023-03-01", "2023-04-01", "2023-05-01", "2023-06-01"];
const snaps = (division: string, dates = MONTHS): RankSnapshots => ({ [division]: dates });

describe("date words", () => {
  it("are fixed Spanish words, the same on the server and in the browser (no Intl)", () => {
    expect(monthYear("2019-11-05")).toBe("noviembre de 2019");
    expect(shortMonth("2022-09-01")).toBe("sept 2022");
    expect(dayMonthYear("2022-11-12")).toBe("12 nov 2022");
    expect(dayMonthYear("2023-04-08T00:00:00Z")).toBe("8 abr 2023");
  });
});

describe("buildRankSeries", () => {
  it("one series per division: the current division first, the pound-for-pound last", () => {
    const series = buildRankSeries(
      [
        row("mens_pound_for_pound", "2023-03-01", 5),
        row("middleweight", "2023-03-01", 1),
        row("light_heavyweight", "2023-05-01", 4),
        row("middleweight", "2023-01-01", 2),
      ],
      null,
    );
    expect(series.map((s) => s.division)).toEqual(["light_heavyweight", "middleweight", "mens_pound_for_pound"]);
    expect(series[1].points.map((p) => p.date)).toEqual(["2023-01-01", "2023-03-01"]);
    expect(series[2].p4p).toBe(true);
    expect(series[0].label).toBe("Peso Semipesado");
  });

  it("a champion is rank 0; never in the pound-for-pound list", () => {
    const [div, p4p] = buildRankSeries(
      [row("middleweight", "2023-01-01", 0, true), row("mens_pound_for_pound", "2023-01-01", 3, true)],
      null,
    );
    expect(div.points[0]).toMatchObject({ rank: 0, champion: true });
    expect(p4p.points[0]).toMatchObject({ rank: 3, champion: false });
  });

  it("knows when he left and came back, from the division's own snapshots", () => {
    const [s] = buildRankSeries(
      [row("lightweight", "2023-01-01", 8), row("lightweight", "2023-02-01", 9), row("lightweight", "2023-05-01", 12)],
      snaps("lightweight"),
    );
    expect(s.points.map((p) => p.outSince)).toEqual([null, null, "2023-03-01"]);
    expect(s.current).toBe(false);
    expect(s.outSince).toBe("2023-06-01");
    expect(s.enteredObserved).toBe(false);
  });

  it("without the snapshots it does not guess: no gaps, «current» unknown", () => {
    const [s] = buildRankSeries([row("lightweight", "2023-01-01", 8), row("lightweight", "2023-05-01", 12)], null);
    expect(s.points.every((p) => p.outSince === null)).toBe(true);
    expect(s.current).toBeNull();
    expect(s.enteredObserved).toBe(false);
  });

  it("the women's divisions are flagged (the «Campeona» rule of the cards)", () => {
    const [s] = buildRankSeries([row("womens_bantamweight", "2025-07-01", 0, true)], null);
    expect(s.women).toBe(true);
  });
});

describe("rankHeadline", () => {
  it("from champion to a number (the mock-up's «De campeón a número 9»)", () => {
    const [s] = buildRankSeries(
      [row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-02-01", 0, true), row("middleweight", "2023-06-01", 9)],
      snaps("middleweight"),
    );
    expect(text(rankHeadline(s).segs)).toBe("De campeón a número [9]");
  });

  it("a current champion who climbed: «Del número 6 a campeón», in gold", () => {
    const [s] = buildRankSeries(
      [row("middleweight", "2023-05-01", 6), row("middleweight", "2023-06-01", 0, true)],
      snaps("middleweight"),
    );
    expect(text(rankHeadline(s).segs)).toBe("Del número 6 a {{campeón}}");
  });

  it("a champion since before our first snapshot: no invented «desde»; a woman is «Campeona»", () => {
    const [s] = buildRankSeries(
      [row("womens_flyweight", "2023-01-01", 0, true), row("womens_flyweight", "2023-06-01", 0, true)],
      snaps("womens_flyweight", ["2023-01-01", "2023-06-01"]),
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("{{Campeona}}");
    expect(h.lede).toBe("En cada clasificación que tenemos desde enero de 2023.");
  });

  it("a champion since our first snapshot, without the snapshots: only what we saw", () => {
    const [s] = buildRankSeries(
      [row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-06-01", 0, true)],
      null,
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("{{Campeón}}");
    expect(h.lede).toBe("Ya lo era en la primera clasificación que tenemos (enero de 2023).");
  });

  it("a champion who ENTERED the ranking as champion (observed): «Campeón desde»", () => {
    const [s] = buildRankSeries(
      [row("middleweight", "2023-03-01", 0, true), row("middleweight", "2023-06-01", 0, true)],
      snaps("middleweight", ["2023-01-01", "2023-03-01", "2023-06-01"]),
    );
    expect(text(rankHeadline(s).segs)).toBe("{{Campeón}} desde marzo de 2023");
    // Out of the list in April and May and back as champion: «desde» his return.
    const [back] = buildRankSeries(
      [row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-03-01", 0, true), row("middleweight", "2023-06-01", 0, true)],
      snaps("middleweight"),
    );
    expect(text(rankHeadline(back).segs)).toBe("{{Campeón}} desde junio de 2023");
  });

  it("champion again after losing the belt", () => {
    const [s] = buildRankSeries(
      [row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-02-01", 1), row("middleweight", "2023-04-01", 0, true), row("middleweight", "2023-06-01", 0, true)],
      snaps("middleweight"),
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("De nuevo {{campeón}}");
    expect(h.lede).toBe("Recupera el título en abril de 2023.");
  });

  it("back in the ranking after leaving it", () => {
    const [s] = buildRankSeries(
      [row("lightweight", "2023-01-01", 14), row("lightweight", "2023-04-01", 11), row("lightweight", "2023-06-01", 10)],
      snaps("lightweight", ["2023-01-01", "2023-02-01", "2023-03-01", "2023-04-01", "2023-06-01"]),
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("De vuelta en el ranking: número [10]");
    expect(h.lede).toBe("Fuera desde febrero de 2023, vuelve en abril de 2023.");
  });

  it("only one snapshot, a real entry (the division was published before)", () => {
    const [s] = buildRankSeries([row("flyweight", "2023-06-01", 14)], snaps("flyweight"));
    expect(text(rankHeadline(s).segs)).toBe("Entra en el ranking como número [14]");
  });

  it("only one snapshot and it is the first we have: no «entra», just the fact", () => {
    const [s] = buildRankSeries([row("flyweight", "2023-01-01", 7)], snaps("flyweight", ["2023-01-01"]));
    expect(text(rankHeadline(s).segs)).toBe("Número [7] en enero de 2023");
  });

  it("still ranked, his best place behind him: today's place in the headline, the best one under it", () => {
    const [s] = buildRankSeries(
      [row("welterweight", "2023-01-01", 6), row("welterweight", "2023-03-01", 3), row("welterweight", "2023-06-01", 9)],
      snaps("welterweight", ["2023-01-01", "2023-03-01", "2023-06-01"]),
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("Hoy, número [9]");
    expect(h.lede).toBe("Su mejor puesto: número 3.");
  });

  it("the same in the pound-for-pound, which the headline names", () => {
    const [s] = buildRankSeries(
      [row("mens_pound_for_pound", "2023-01-01", 5), row("mens_pound_for_pound", "2023-06-01", 12)],
      snaps("mens_pound_for_pound", ["2023-01-01", "2023-06-01"]),
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("Hoy, número [12] del libra por libra");
    expect(h.lede).toBe("Su mejor puesto: número 5.");
  });

  it("climbing: «Del número 12 al 5»", () => {
    const [s] = buildRankSeries(
      [row("welterweight", "2023-01-01", 12), row("welterweight", "2023-06-01", 5)],
      snaps("welterweight", ["2023-01-01", "2023-06-01"]),
    );
    expect(text(rankHeadline(s).segs)).toBe("Del número 12 al [5]");
  });

  it("the same place since a date", () => {
    const [s] = buildRankSeries(
      [row("welterweight", "2023-01-01", 7), row("welterweight", "2023-02-01", 5), row("welterweight", "2023-06-01", 5)],
      snaps("welterweight", ["2023-01-01", "2023-02-01", "2023-06-01"]),
    );
    // best (5) is the current one and he started lower: climbing.
    expect(text(rankHeadline(s).segs)).toBe("Del número 7 al [5]");
    const [flat] = buildRankSeries(
      [row("welterweight", "2023-01-01", 5), row("welterweight", "2023-06-01", 5)],
      snaps("welterweight", ["2023-01-01", "2023-06-01"]),
    );
    const h = rankHeadline(flat);
    expect(text(h.segs)).toBe("Número [5]");
    expect(h.lede).toBe("En cada clasificación que tenemos desde enero de 2023.");
  });

  it("the same place since a REAL change: «Número 5 desde» the date he got back to it", () => {
    const [s] = buildRankSeries(
      [row("welterweight", "2023-01-01", 5), row("welterweight", "2023-02-01", 7), row("welterweight", "2023-03-01", 5), row("welterweight", "2023-06-01", 5)],
      snaps("welterweight", ["2023-01-01", "2023-02-01", "2023-03-01", "2023-06-01"]),
    );
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("Número [5] desde marzo de 2023");
    expect(h.lede).toBeUndefined();
  });

  it("the same place since he entered the ranking (observed): «desde» his entry", () => {
    const [s] = buildRankSeries(
      [row("welterweight", "2023-02-01", 5), row("welterweight", "2023-06-01", 5)],
      snaps("welterweight", ["2023-01-01", "2023-02-01", "2023-06-01"]),
    );
    expect(text(rankHeadline(s).segs)).toBe("Número [5] desde febrero de 2023");
  });

  it("the same place since our first snapshot, without the snapshots: no «desde», no «cada»", () => {
    const [s] = buildRankSeries([row("welterweight", "2023-01-01", 5), row("welterweight", "2023-06-01", 5)], null);
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("Número [5]");
    expect(h.lede).toBe("Ya lo era en la primera clasificación que tenemos (enero de 2023).");
  });

  it("the pound-for-pound, and out of it (the mock-up's «… del libra por libra, y fuera»)", () => {
    const [s] = buildRankSeries(
      [row("mens_pound_for_pound", "2023-01-01", 5), row("mens_pound_for_pound", "2023-04-01", 15)],
      snaps("mens_pound_for_pound", ["2023-01-01", "2023-04-01", "2023-06-01"]),
    );
    expect(text(rankHeadline(s).segs)).toBe("Del número 5 al [15] del libra por libra, y fuera");
  });

  it("an old champion out of the ranking now", () => {
    const [s] = buildRankSeries([row("heavyweight", "2023-01-01", 0, true), row("heavyweight", "2023-03-01", 0, true)], snaps("heavyweight"));
    expect(text(rankHeadline(s).segs)).toBe("Fue {{campeón}} hasta marzo de 2023");
  });

  it("never says «hoy» when it does not know (no snapshots)", () => {
    const [s] = buildRankSeries([row("welterweight", "2023-01-01", 3), row("welterweight", "2023-06-01", 9)], null);
    const h = rankHeadline(s);
    expect(text(h.segs)).toBe("Su mejor puesto: número [3]");
    expect(h.lede).toBe("En la última clasificación que tenemos, el 9.");
  });
});

// d-7 «A + C» (crítica A10): the band's protagonist figure comes from the
// headline's OWN <b> segment (no second logic): «#» before a number, in red;
// a current champion's gold word becomes a gold «C»; an old champion («Fue
// campeón hasta…») has no figure.
describe("rankFocus", () => {
  const focusOf = (rows: FighterRankingHistoryEntry[], sn: RankSnapshots | null) => {
    const [s] = buildRankSeries(rows, sn);
    return rankFocus(rankHeadline(s), s);
  };

  it("from champion to a number: «#9» in red (the mock-up's «#3»)", () => {
    expect(
      focusOf(
        [row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-06-01", 9)],
        snaps("middleweight"),
      ),
    ).toEqual({ figure: "#9", tone: "key" });
  });

  it("a current champion: a gold «C», whatever the words around it", () => {
    // «Del número 6 a campeón»
    expect(
      focusOf([row("middleweight", "2023-05-01", 6), row("middleweight", "2023-06-01", 0, true)], snaps("middleweight")),
    ).toEqual({ figure: "C", tone: "belt" });
    // «Campeona» (a woman), «Campeón desde…», «De nuevo campeón»
    expect(
      focusOf(
        [row("womens_flyweight", "2023-01-01", 0, true), row("womens_flyweight", "2023-06-01", 0, true)],
        snaps("womens_flyweight", ["2023-01-01", "2023-06-01"]),
      ),
    ).toEqual({ figure: "C", tone: "belt" });
    expect(
      focusOf([row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-06-01", 0, true)], null),
    ).toEqual({ figure: "C", tone: "belt" });
    expect(
      focusOf(
        [row("middleweight", "2023-01-01", 0, true), row("middleweight", "2023-02-01", 1), row("middleweight", "2023-04-01", 0, true), row("middleweight", "2023-06-01", 0, true)],
        snaps("middleweight"),
      ),
    ).toEqual({ figure: "C", tone: "belt" });
  });

  it("an old champion out of the ranking («Fue campeón hasta…»): no figure", () => {
    expect(
      focusOf([row("heavyweight", "2023-01-01", 0, true), row("heavyweight", "2023-03-01", 0, true)], snaps("heavyweight")),
    ).toBeUndefined();
  });

  it("out of the ranking WITH a number keeps its figure (the headline names it)", () => {
    // «Del número 5 al 15 del libra por libra, y fuera»
    expect(
      focusOf(
        [row("mens_pound_for_pound", "2023-01-01", 5), row("mens_pound_for_pound", "2023-04-01", 15)],
        snaps("mens_pound_for_pound", ["2023-01-01", "2023-04-01", "2023-06-01"]),
      ),
    ).toEqual({ figure: "#15", tone: "key" });
    // «Número 7 en enero de 2023, y fuera»
    expect(
      focusOf([row("flyweight", "2023-01-01", 7)], snaps("flyweight", ["2023-01-01", "2023-02-01"])),
    ).toEqual({ figure: "#7", tone: "key" });
    // «De campeón a número 3, y fuera»
    expect(
      focusOf(
        [row("lightweight", "2023-01-01", 0, true), row("lightweight", "2023-03-01", 3)],
        snaps("lightweight"),
      ),
    ).toEqual({ figure: "#3", tone: "key" });
  });

  it("still ranked: the figure is today's «#9», never his best «#3» (Fiorot, the 3, opened with a giant «#1»)", () => {
    expect(
      focusOf(
        [row("welterweight", "2023-01-01", 6), row("welterweight", "2023-03-01", 3), row("welterweight", "2023-06-01", 9)],
        snaps("welterweight", ["2023-01-01", "2023-03-01", "2023-06-01"]),
      ),
    ).toEqual({ figure: "#9", tone: "key" });
  });

  it("a headline without a <b> has no figure", () => {
    const [s] = buildRankSeries([row("welterweight", "2023-01-01", 5)], null);
    expect(rankFocus({ segs: ["Sin cifra"] }, s)).toBeUndefined();
  });
});

describe("rankMilestones", () => {
  it("title won and lost, with the real title fight when it falls between the two snapshots", () => {
    const [s] = buildRankSeries(
      [
        row("middleweight", "2023-01-01", 3),
        row("middleweight", "2023-02-01", 0, true),
        row("middleweight", "2023-03-01", 0, true),
        row("middleweight", "2023-04-01", 1),
        row("middleweight", "2023-06-01", 1),
      ],
      snaps("middleweight", ["2023-01-01", "2023-02-01", "2023-03-01", "2023-04-01", "2023-06-01"]),
    );
    const fights = [
      fight({ eventDate: "2023-01-20", isTitleFight: true, result: "win", opponentName: "Rob Whittaker", weightClass: "Middleweight" }),
      fight({ eventDate: "2023-03-18", isTitleFight: true, result: "loss", opponentName: "Alex Pereira", weightClass: "Middleweight Title Bout" }),
      // A title fight in ANOTHER division in the same window: not his middleweight belt.
      fight({ eventDate: "2023-03-25", isTitleFight: true, result: "loss", opponentName: "Jan Blachowicz", weightClass: "Light Heavyweight" }),
    ];
    const hitos = rankMilestones(s, fights);
    expect(hitos.map((h) => [h.label, h.title, h.detail])).toEqual([
      ["ene 2023", "Primera clasificación", "N.º 3: la más antigua que tenemos"],
      ["feb 2023", "Gana el título", "Tras ganar a Rob Whittaker (20 ene 2023)"],
      ["abr 2023", "Pierde el título", "Cae al n.º 1 tras perder con Alex Pereira (18 mar 2023)"],
    ]);
  });

  // 13-dic-2026: the page of Joshua Van said he had won the belt against Taira. It was his first defence.
  it("a ranking two days behind the fight: the belt was won in THAT fight, not in the defence after it", () => {
    const [s] = buildRankSeries([row("flyweight", "2025-12-08", 1), row("flyweight", "2026-06-18", 0, true)], null);
    const hitos = rankMilestones(s, [
      fight({ eventDate: "2026-05-09", isTitleFight: true, opponentName: "Tatsuro Taira", weightClass: "Flyweight" }),
      fight({ eventDate: "2025-12-06", isTitleFight: true, opponentName: "Alexandre Pantoja", weightClass: "Flyweight" }),
    ]);
    expect(hitos.at(-1)?.detail).toBe("Tras ganar a Alexandre Pantoja (6 dic 2025)");
  });

  it("…and the one who lost it too: Pantoja was still champion two days later", () => {
    const [s] = buildRankSeries([row("flyweight", "2025-12-08", 0, true), row("flyweight", "2026-06-18", 1)], null);
    const hitos = rankMilestones(s, [
      fight({ eventDate: "2025-12-06", isTitleFight: true, result: "loss", opponentName: "Joshua Van", weightClass: "Flyweight" }),
    ]);
    expect(hitos.at(-1)?.detail).toBe("Cae al n.º 1 tras perder con Joshua Van (6 dic 2025)");
  });

  it("the interim belt and then the real one between two snapshots: the real one (Gaethje)", () => {
    const [s] = buildRankSeries([row("lightweight", "2025-12-08", 4), row("lightweight", "2026-06-18", 0, true)], null);
    const hitos = rankMilestones(s, [
      fight({ eventDate: "2026-01-24", isTitleFight: true, opponentName: "Interino", weightClass: "Lightweight" }),
      fight({ eventDate: "2026-06-14", isTitleFight: true, opponentName: "Campeón", weightClass: "Lightweight" }),
    ]);
    expect(hitos.at(-1)?.detail).toBe("Tras ganar a Campeón (14 jun 2026)");
  });

  it("without a matching title fight it says only what the ranking shows", () => {
    const [s] = buildRankSeries(
      [row("womens_bantamweight", "2023-02-01", 2), row("womens_bantamweight", "2023-03-01", 0, true)],
      snaps("womens_bantamweight", ["2023-01-01", "2023-02-01", "2023-03-01"]),
    );
    const hitos = rankMilestones(s, []);
    expect(hitos.map((h) => [h.title, h.detail])).toEqual([
      ["Entra en el ranking", "Como n.º 2"],
      ["Gana el título", "Pasa del n.º 2 a campeona"],
    ]);
  });

  it("leaves and comes back; the best place; and out at the end", () => {
    const [s] = buildRankSeries(
      [row("lightweight", "2023-01-01", 12), row("lightweight", "2023-02-01", 8), row("lightweight", "2023-04-01", 10)],
      snaps("lightweight"),
    );
    const hitos = rankMilestones(s, []);
    expect(hitos.map((h) => [h.label, h.title])).toEqual([
      ["feb 2023", "Mejor puesto: n.º 8"],
      ["mar 2023", "Sale del ranking"],
      ["abr 2023", "Vuelve al ranking"],
      ["may 2023", "Sale del ranking"],
    ]);
    // the first snapshot is dropped: five milestones, four places, titles and moves first
    expect(hitos).toHaveLength(4);
    expect(hitos[3].detail).toBe("Su última clasificación: n.º 10 (abr 2023)");
  });

  it("a fighter who only ever held one place has no milestones but his first snapshot", () => {
    const [s] = buildRankSeries(
      [row("flyweight", "2023-01-01", 7), row("flyweight", "2023-06-01", 7)],
      snaps("flyweight", ["2023-01-01", "2023-06-01"]),
    );
    expect(rankMilestones(s, []).map((h) => h.title)).toEqual(["Primera clasificación"]);
  });

  it("each milestone carries the place on the chart it hangs from", () => {
    const [s] = buildRankSeries(
      [row("lightweight", "2023-01-01", 9), row("lightweight", "2023-04-01", 6)],
      snaps("lightweight"),
    );
    const out = rankMilestones(s, []).find((h) => h.title === "Sale del ranking");
    expect(out?.anchor).toEqual({ date: "2023-02-01", rank: 9 });
  });
});
