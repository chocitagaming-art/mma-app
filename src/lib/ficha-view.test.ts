import { describe, expect, it } from "vitest";

import {
  buildRacha,
  finishHeadline,
  fighterPercentiles,
  historyHeadline,
  percentileTone,
  performanceHeadline,
} from "@/lib/ficha-view";
import type { SkillRadarEntry } from "@/lib/skill-radar";
import type { FighterHistoryItem } from "@/lib/types";

// The fighter page in the Retransmisión design (s22, tanda 4, «ficha-orden»;
// final/ficha.html): what the page writes from the data. The streak in squares
// (newest on the LEFT, DESIGN.md §6), the headlines of each block and the
// percentiles by division. A debutant gets null (an empty state), never zeros.

let id = 1;
function fight(overrides: Partial<FighterHistoryItem> & Pick<FighterHistoryItem, "result">): FighterHistoryItem {
  return {
    fightId: id++,
    eventId: null,
    eventName: null,
    eventDate: null,
    opponentId: null,
    opponentName: null,
    method: "U-DEC",
    endRound: 3,
    endTime: "5:00",
    weightClass: null,
    videoUrl: null,
    ...overrides,
  };
}

// Adesanya's last six UFC fights, newest first (the mock-up's data).
const ADESANYA = [
  fight({ result: "loss", opponentName: "Nassourdine Imavov", eventDate: "2025-02-01" }),
  fight({ result: "loss", opponentName: "Dricus du Plessis", eventDate: "2024-08-17" }),
  fight({ result: "loss", opponentName: "Sean Strickland", eventDate: "2023-09-09" }),
  fight({ result: "loss", opponentName: "Alex Pereira", eventDate: "2022-11-12" }),
  fight({ result: "win", opponentName: "Jared Cannonier", eventDate: "2022-07-02" }),
  fight({ result: "win", opponentName: "Robert Whittaker", eventDate: "2022-02-12" }),
];

describe("buildRacha", () => {
  it("counts the current streak from the newest fight and names it", () => {
    const racha = buildRacha(ADESANYA);
    expect(racha).toMatchObject({ count: 4, kind: "loss", words: "derrotas seguidas" });
  });

  it("five squares at most, the newest FIRST (it is drawn on the left)", () => {
    const racha = buildRacha(ADESANYA);
    expect(racha?.squares.map((s) => s.result)).toEqual(["loss", "loss", "loss", "loss", "win"]);
    expect(racha?.squares[0]).toMatchObject({ short: "feb 25", label: "Derrota ante Nassourdine Imavov, 1 feb 2025" });
  });

  it("the text says since when and the last fight of the other sign", () => {
    expect(buildRacha(ADESANYA)?.text).toBe(
      "Desde noviembre de 2022: Pereira, Strickland, du Plessis e Imavov. La última victoria, ante Jared Cannonier (julio de 2022).",
    );
  });

  it("one win is «victoria», with no «seguida»", () => {
    expect(buildRacha([fight({ result: "win", opponentName: "A B", eventDate: "2026-01-01" })])).toMatchObject({
      count: 1,
      words: "victoria",
    });
  });

  it("a draw or NC on top: no streak, the squares still show (shape + letter)", () => {
    const racha = buildRacha([fight({ result: "nc", method: "CNC", eventDate: "2026-01-01" }), ...ADESANYA]);
    expect(racha).toMatchObject({ count: 0, kind: null });
    expect(racha?.squares[0].result).toBe("nc");
  });

  it("a debutant (no fight) → null: the page draws its empty state", () => {
    expect(buildRacha([])).toBeNull();
    // A booked bout (draw + no method) is not a fight yet.
    expect(buildRacha([fight({ result: "draw", method: null })])).toBeNull();
  });
});

describe("finishHeadline («Cómo gana»)", () => {
  it("the career's main way of winning, with its figure", () => {
    expect(finishHeadline({ winsByKo: 16, winsBySubmission: 0, firstRoundFinishes: 7 }, 24)).toEqual({
      figure: 16,
      text: "de sus 24 victorias, por KO",
      tail: "Ninguna por sumisión",
    });
  });

  it("decisions when they are the most (wins − KO − submissions)", () => {
    expect(finishHeadline({ winsByKo: 2, winsBySubmission: 1, firstRoundFinishes: 1 }, 10)).toMatchObject({
      figure: 7,
      text: "de sus 10 victorias, a los puntos",
    });
  });

  // /fighters/9008 read «1 de sus 1 victorias, por KO».
  it("🔴 a single win: «Su única victoria, por KO», with nothing to add about the other ways", () => {
    expect(finishHeadline({ winsByKo: 1, winsBySubmission: 0, firstRoundFinishes: 1 }, 1)).toEqual({
      figure: "Su única",
      text: "victoria, por KO",
    });
    expect(finishHeadline({ winsByKo: 0, winsBySubmission: 0, firstRoundFinishes: 0 }, 1)).toEqual({
      figure: "Su única",
      text: "victoria, a los puntos",
    });
  });

  it("unknown career breakdown or no wins → null", () => {
    expect(finishHeadline({ winsByKo: null, winsBySubmission: null, firstRoundFinishes: null }, 10)).toBeNull();
    expect(finishHeadline({ winsByKo: 0, winsBySubmission: 0, firstRoundFinishes: 0 }, 0)).toBeNull();
  });
});

describe("performanceHeadline", () => {
  it("writes landed against absorbed per minute, Spanish decimals", () => {
    expect(performanceHeadline({ slpm: 4.031, sapm: 3.22, timedFightsCount: 19 })).toEqual({
      pre: "Conecta",
      figure: "4,03",
      text: "golpes significativos por minuto y recibe 3,22",
      received: "3,22",
    });
  });

  // d-7 «A + C» (T3): «y recibe 3,05» is the other side of the duel, a blue
  // figure of its own, so it comes apart from the words.
  it("🔴 gives the absorbed per minute apart (received), Spanish decimals", () => {
    const headline = performanceHeadline({ slpm: 3.23, sapm: 3.05, timedFightsCount: 37 });
    expect(headline?.figure).toBe("3,23");
    expect(headline?.received).toBe("3,05");
  });

  it("no timed UFC fight → null (no zeros)", () => {
    expect(performanceHeadline({ slpm: 0, sapm: 0, timedFightsCount: 0 })).toBeNull();
  });
});

describe("historyHeadline", () => {
  it("title fights among the last ten when there are any", () => {
    const history = [
      fight({ result: "win", isTitleFight: true }),
      fight({ result: "win", isTitleFight: true }),
      fight({ result: "loss" }),
    ];
    // «Entonación» B: title fights are about belts, so the figure is marked gold
    // (before: no tone, every figure the same).
    expect(historyHeadline(history)).toEqual({
      figure: 2,
      text: "de sus últimas 3 peleas fueron por el título",
      tone: "belt",
    });
  });

  it("otherwise the wins among the last ten", () => {
    const history = Array.from({ length: 12 }, (_, i) => fight({ result: i < 7 ? "win" : "loss" }));
    expect(historyHeadline(history)).toEqual({ figure: 7, text: "victorias en sus últimas 10 peleas" });
  });

  it("no fights → null", () => {
    expect(historyHeadline([])).toBeNull();
    expect(historyHeadline([fight({ result: "draw", method: null })])).toBeNull();
  });

  it("🔴 agrees in number: one title fight, one win, one fight, none", () => {
    const ten = (first: Partial<FighterHistoryItem>) => [
      fight({ result: "win", ...first }),
      ...Array.from({ length: 9 }, () => fight({ result: "loss" })),
    ];
    const text = (history: FighterHistoryItem[]) => {
      const headline = historyHeadline(history);
      return `${headline?.figure} ${headline?.text}`;
    };
    expect(text(ten({ isTitleFight: true }))).toBe("1 de sus últimas 10 peleas fue por el título");
    expect(text(ten({}))).toBe("1 victoria en sus últimas 10 peleas");
    expect(text([fight({ result: "win" })])).toBe("1 victoria en su única pelea registrada");
    expect(text([fight({ result: "loss" })])).toBe("0 victorias en su única pelea registrada");
    expect(text([fight({ result: "win", isTitleFight: true })])).toBe("1 pelea registrada, y fue por el título");
  });

  it("🔴 fights with no recorded result are skipped, and the words say so", () => {
    const unknown = () => fight({ result: "draw", method: null, origin: "espn" });
    expect(historyHeadline([fight({ result: "win" }), unknown(), unknown()])?.text).toBe(
      "victoria en su única pelea con resultado conocido",
    );
    expect(historyHeadline([fight({ result: "win" }), fight({ result: "win" }), unknown()])?.text).toBe(
      "victorias en sus últimas 2 peleas con resultado conocido",
    );
    // past the last ten it changes nothing that is counted
    const tenWins = Array.from({ length: 10 }, () => fight({ result: "win" }));
    expect(historyHeadline([...tenWins, unknown()])?.text).toBe("victorias en sus últimas 10 peleas");
  });

  // [b-regionales] (the owner, 7-dic): only the UFC belt is «el título». The
  // regional belts of the ESPN history (LFA, Bellator…) keep their plate
  // («Título LFA») but are not counted here: 740 pages counted them.
  it("🔴 only the UFC belt counts: the regional titles of the ESPN rows do not", () => {
    const history = [
      fight({ result: "win", isTitleFight: true }),
      fight({ result: "win", isTitleFight: true, origin: "espn", promotion: "LFA" }),
      fight({ result: "win", isTitleFight: true, origin: "espn", promotion: "Bellator" }),
      fight({ result: "loss" }),
    ];
    expect(historyHeadline(history)).toEqual({
      figure: 1,
      text: "de sus últimas 4 peleas fue por el título",
      tone: "belt",
    });
  });

  it("🔴 with only regional titles, it falls back to the wins", () => {
    const history = [
      fight({ result: "win", isTitleFight: true, origin: "espn", promotion: "LFA" }),
      fight({ result: "win", origin: "espn", promotion: "LFA" }),
      fight({ result: "loss" }),
    ];
    expect(historyHeadline(history)).toEqual({ figure: 2, text: "victorias en sus últimas 3 peleas" });
  });
});

describe("fighterPercentiles", () => {
  const entries: SkillRadarEntry[] = [
    { fighterId: 7, division: "middleweight", axes: { striking: 91, grappling: 12, defense: 64, experience: 88, cardio: 70 } },
  ];

  it("the fighter's five axes against his division, in the radar's order", () => {
    expect(fighterPercentiles(entries, 7)).toEqual({
      divisionLabel: "Peso medio",
      axes: [
        { key: "striking", label: "Golpeo", value: 91 },
        { key: "grappling", label: "Grappling", value: 12 },
        { key: "defense", label: "Defensa", value: 64 },
        { key: "experience", label: "Experiencia", value: 88 },
        { key: "cardio", label: "Cardio", value: 70 },
      ],
    });
  });

  it("not in the radar (fewer than 3 UFC fights with stats) → null", () => {
    expect(fighterPercentiles(entries, 8)).toBeNull();
  });
});

// d-7 «A + C» (T3, D6): a percentile from 50 up is his strength, in red; under
// 50 it goes grey (the mock-up's «Defensa 41»).
describe("percentileTone", () => {
  it("🔴 50 and up → key (red); under 50 → plain (grey)", () => {
    expect(percentileTone(50)).toBe("key");
    expect(percentileTone(97)).toBe("key");
    expect(percentileTone(49)).toBe("plain");
    expect(percentileTone(41)).toBe("plain");
    expect(percentileTone(0)).toBe("plain");
  });
});
