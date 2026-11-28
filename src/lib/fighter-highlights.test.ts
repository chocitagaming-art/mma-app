import { describe, expect, it } from "vitest";

import {
  bucketWinMethod,
  classifyFinish,
  computeAge,
  countCareerFinishes,
  countFirstRoundFinishes,
  countWinMethods,
  lastCompletedFight,
  latestFight,
  latestRegionalFight,
  resolveFinishHighlights,
} from "@/lib/fighter-highlights";
import type { FighterHistoryItem } from "@/lib/types";

type FightOverrides = Partial<FighterHistoryItem> &
  Pick<FighterHistoryItem, "result">;

let nextFightId = 1;

// Factoría mínima de FighterHistoryItem (espeja fighter-form.test.ts).
function fight(overrides: FightOverrides): FighterHistoryItem {
  return {
    fightId: nextFightId++,
    eventId: null,
    eventName: null,
    eventDate: null,
    opponentId: null,
    opponentName: null,
    corner: "red",
    method: "Decision - Unanimous",
    endRound: null,
    endTime: null,
    weightClass: null,
    videoUrl: null,
    ...overrides,
  };
}

describe("computeAge", () => {
  const now = new Date("2026-07-04T12:00:00Z");

  it("computes full years for a past birthday this year", () => {
    expect(computeAge("1991-02-27", now)).toBe(35);
  });

  it("does not count the year until the birthday passes", () => {
    expect(computeAge("1991-12-31", now)).toBe(34);
  });

  it("counts the birthday itself as already turned", () => {
    expect(computeAge("2000-07-04", now)).toBe(26);
  });

  it("handles the day before the birthday", () => {
    expect(computeAge("2000-07-05", now)).toBe(25);
  });

  it("accepts full ISO datetimes by using only the date part", () => {
    expect(computeAge("1991-02-27T00:00:00.000Z", now)).toBe(35);
  });

  it("accepts Date instances (pg puede parsear DATE a Date)", () => {
    expect(computeAge(new Date("1991-02-27T00:00:00Z"), now)).toBe(35);
  });

  it("returns null for missing or unparseable values", () => {
    expect(computeAge(null, now)).toBeNull();
    expect(computeAge(undefined, now)).toBeNull();
    expect(computeAge("not-a-date", now)).toBeNull();
  });

  it("returns null for future birth dates (datos corruptos)", () => {
    expect(computeAge("2030-01-01", now)).toBeNull();
  });
});

describe("classifyFinish", () => {
  it("classifies KO/TKO variants", () => {
    expect(classifyFinish("KO/TKO")).toBe("ko");
    expect(classifyFinish("TKO (punches)")).toBe("ko");
    expect(classifyFinish("Knockout")).toBe("ko");
  });

  it("classifies submission variants", () => {
    expect(classifyFinish("Submission (Rear-Naked Choke)")).toBe("submission");
    expect(classifyFinish("Guillotine Choke")).toBe("submission");
    expect(classifyFinish("Armbar")).toBe("submission");
  });

  it("does not treat decisions as finishes", () => {
    expect(classifyFinish("Decision - Unanimous")).toBeNull();
    expect(classifyFinish("Split Decision")).toBeNull();
  });

  it("does not match substrings like 'decked' or 'crowbar'", () => {
    // \b(?:ko|tko)\b exige palabra completa; 'lock' también va anclado.
    expect(classifyFinish("Decked by strikes")).toBeNull();
    expect(classifyFinish("Crowbar incident")).toBeNull();
  });

  it("returns null for DQ, unknown or missing methods", () => {
    expect(classifyFinish("DQ (illegal knee)")).toBeNull();
    expect(classifyFinish(null)).toBeNull();
    expect(classifyFinish(undefined)).toBeNull();
  });

  // i7: the methods as the database really writes them (fights and
  // fight_history_espn, read-only on 28-nov-2026). «SUB - Heel Hook» (185 wins),
  // «SUB - Kneebar» and a bare «SUB» (907 ESPN wins) fell out of the old word list.
  it("i7: «SUB - …» and a bare «SUB» are submissions; «*-DEC» are decisions", () => {
    expect(classifyFinish("SUB - Heel Hook")).toBe("submission");
    expect(classifyFinish("SUB - Kneebar")).toBe("submission");
    expect(classifyFinish("SUB")).toBe("submission");
    expect(classifyFinish("KO/TKO - Punches")).toBe("ko");
    expect(classifyFinish("U-DEC")).toBeNull();
    expect(classifyFinish("S-DEC")).toBeNull();
  });
});

describe("bucketWinMethod / countWinMethods (i7: «Victorias por método»)", () => {
  // Until i7 the chart's SQL only looked for the word «decision», so the 4,066
  // «U-DEC» / «S-DEC» / «M-DEC» wins went to «Otro» on 1,438 pages.
  it("counts U-DEC, S-DEC and M-DEC as decisions, never as «Otro»", () => {
    expect(countWinMethods(["U-DEC", "S-DEC", "M-DEC", "Decision - Unanimous"])).toEqual({
      koTko: 0,
      submission: 0,
      decision: 4,
      other: 0,
      total: 4,
    });
  });

  it("splits a real record and keeps DQ and an empty method in «Otro»", () => {
    expect(
      countWinMethods(["KO/TKO - Punch", "SUB - Rear Naked Choke", "SUB - Heel Hook", "U-DEC", "DQ", null]),
    ).toEqual({ koTko: 1, submission: 2, decision: 1, other: 2, total: 6 });
  });

  it("a decision wins over the words inside it", () => {
    expect(bucketWinMethod("Decision - Split (after a knockdown)")).toBe("decision");
  });
});

describe("countFirstRoundFinishes", () => {
  it("counts round-1 wins by KO or submission only", () => {
    const history = [
      fight({ result: "win", endRound: 1, method: "KO/TKO" }),
      fight({
        result: "win",
        endRound: 1,
        method: "Submission (Rear-Naked Choke)",
      }),
      // Victoria en el asalto 1 pero por decisión (p. ej. anomalía de datos): no cuenta.
      fight({ result: "win", endRound: 1, method: "Decision - Unanimous" }),
      // Finalización pero en el 2º asalto: no cuenta.
      fight({ result: "win", endRound: 2, method: "KO/TKO" }),
      // Finalización del rival (derrota) en el 1er asalto: no cuenta.
      fight({ result: "loss", endRound: 1, method: "KO/TKO" }),
      // Sin round registrado: no cuenta.
      fight({ result: "win", endRound: null, method: "KO/TKO" }),
    ];

    expect(countFirstRoundFinishes(history)).toBe(2);
  });

  it("returns 0 for an empty history", () => {
    expect(countFirstRoundFinishes([])).toBe(0);
  });
});

describe("lastCompletedFight", () => {
  it("skips leading upcoming placeholders (draw + null method)", () => {
    const upcoming = fight({ result: "draw", method: null });
    const last = fight({ result: "win", method: "KO/TKO" });
    const older = fight({ result: "loss" });

    expect(lastCompletedFight([upcoming, last, older])).toBe(last);
  });

  it("returns the first row when it is already contested", () => {
    const last = fight({ result: "loss" });

    expect(lastCompletedFight([last, fight({ result: "win" })])).toBe(last);
  });

  it("keeps real draws (method present) as completed fights", () => {
    const drawFight = fight({ result: "draw", method: "Draw" });

    expect(lastCompletedFight([drawFight])).toBe(drawFight);
  });

  it("returns null when everything is upcoming or empty", () => {
    expect(lastCompletedFight([])).toBeNull();
    expect(
      lastCompletedFight([fight({ result: "draw", method: null })]),
    ).toBeNull();
  });
});

describe("latestRegionalFight", () => {
  // Filas espn: la factoría sirve igual; solo cambia origin/promotion.
  function espnFight(overrides: FightOverrides): FighterHistoryItem {
    return fight({ origin: "espn", promotion: "Bellator", ...overrides });
  }

  it("returns null for an empty espn history", () => {
    expect(latestRegionalFight([])).toBeNull();
  });

  it("returns the first row (the list already arrives newest-first)", () => {
    const latest = espnFight({ result: "win" });
    const older = espnFight({ result: "loss" });

    expect(latestRegionalFight([latest, older])).toBe(latest);
  });

  it("skips 'nc' rows (same criterion as LAST_FIGHT_ESPN_SQL)", () => {
    const nc = espnFight({ result: "nc" });
    const decisive = espnFight({ result: "loss" });

    expect(latestRegionalFight([nc, decisive])).toBe(decisive);
  });

  it("accepts win, loss and draw as decisive outcomes", () => {
    const draw = espnFight({ result: "draw", method: "Draw" });

    expect(latestRegionalFight([draw])).toBe(draw);
  });

  it("returns null when every row is 'nc'", () => {
    expect(latestRegionalFight([espnFight({ result: "nc" })])).toBeNull();
  });

  // i7 (B1526 / t4-5-2): until i7 the page took the UFC fight whenever there
  // was one (`lastCompletedFight ?? latestRegionalFight`), so 1,024 fighters
  // showed a «Última pelea» that was not their last. Now: the most recent.
  it("latestFight: a later fight outside the UFC is the last one (Ketlen Vieira, PFL 22-ago)", () => {
    const ufc = fight({ result: "loss", eventDate: "2026-05-16" });
    const pfl = espnFight({ result: "win", promotion: "PFL", eventDate: "2026-08-22" });

    expect(latestFight([ufc], [pfl])).toBe(pfl);
  });

  it("latestFight: an older regional fight does not beat the UFC one", () => {
    const ufc = fight({ result: "win", eventDate: "2026-05-16" });
    const old = espnFight({ result: "loss", eventDate: "2019-03-02" });

    expect(latestFight([ufc], [old])).toBe(ufc);
  });

  it("latestFight: the same night goes to the UFC row, and either side alone stands", () => {
    const ufc = fight({ result: "win", eventDate: "2025-09-16" });
    const same = espnFight({ result: "win", eventDate: "2025-09-16" });
    const regional = espnFight({ result: "win" });

    expect(latestFight([ufc], [same])).toBe(ufc);
    expect(latestFight([], [regional])).toBe(regional);
    expect(latestFight([ufc], [])).toBe(ufc);
    expect(latestFight([], [])).toBeNull();
  });
});

// i7 «ficha honesta». BEFORE: stored ufc.com totals, else a UFC-ONLY count
// next to the CAREER record (Gilbert Yvel: «0 KO» with 32 in his history), a
// stored 0 beating the history (Oliveira: «0 finalizaciones en 1er asalto») and
// no guard against more finishes than wins (9110: 5-2 with 1 KO + 6 sub).
// NOW: the CAREER, from the stored figure or the merged history, and null
// (nothing drawn) when it is unknown or impossible.
describe("countCareerFinishes", () => {
  it("counts wins, KO, submissions and round-1 finishes over UFC + ESPN rows", () => {
    const history = [
      fight({ result: "win", method: "KO/TKO - Punches", endRound: 1 }),
      fight({ result: "win", method: "SUB - Heel Hook", endRound: 2, origin: "espn" }),
      fight({ result: "win", method: "U-DEC", endRound: 3 }),
      fight({ result: "loss", method: "KO/TKO", endRound: 1 }),
    ];
    expect(countCareerFinishes(history)).toEqual({ wins: 3, ko: 1, submission: 1, firstRound: 1 });
  });
});

describe("resolveFinishHighlights", () => {
  const none = { wins: 0, ko: 0, submission: 0, firstRound: 0 };

  it("keeps the stored ufc.com career totals when the history shows no more", () => {
    expect(
      resolveFinishHighlights({ winsByKo: 2, winsBySubmission: 1, firstRoundFinishes: 2 }, none, 5),
    ).toEqual({ winsByKo: 2, winsBySubmission: 1, firstRoundFinishes: 2 });
  });

  it("a stored 0 loses to a history that shows finishes (Oliveira's «0 en el 1er asalto»)", () => {
    expect(
      resolveFinishHighlights(
        { winsByKo: 3, winsBySubmission: 21, firstRoundFinishes: 0 },
        { wins: 30, ko: 3, submission: 21, firstRound: 9 },
        35,
      ),
    ).toEqual({ winsByKo: 3, winsBySubmission: 21, firstRoundFinishes: 9 });
  });

  it("a stored 0 stands when the history has none either (pure-decision fighter)", () => {
    expect(
      resolveFinishHighlights(
        { winsByKo: 0, winsBySubmission: 0, firstRoundFinishes: 0 },
        { wins: 6, ko: 0, submission: 0, firstRound: 0 },
        6,
      ),
    ).toEqual({ winsByKo: 0, winsBySubmission: 0, firstRoundFinishes: 0 });
  });

  it("nothing stored + a history with every career win → the history's count (Yvel)", () => {
    expect(
      resolveFinishHighlights({}, { wins: 38, ko: 32, submission: 2, firstRound: 20 }, 38),
    ).toEqual({ winsByKo: 32, winsBySubmission: 2, firstRoundFinishes: 20 });
  });

  it("nothing stored + a history short of the record → unknown (null), never a 0", () => {
    // A 10-3 prospect with only his 2 UFC wins on file.
    expect(
      resolveFinishHighlights({ winsByKo: null }, { wins: 2, ko: 0, submission: 0, firstRound: 0 }, 10),
    ).toEqual({ winsByKo: null, winsBySubmission: null, firstRoundFinishes: null });
  });

  it("impossible: KO + submissions above the wins → all three unknown (9110, 5-2 with 1 + 6)", () => {
    expect(
      resolveFinishHighlights({ winsByKo: 1, winsBySubmission: 6, firstRoundFinishes: 2 }, none, 5),
    ).toEqual({ winsByKo: null, winsBySubmission: null, firstRoundFinishes: null });
  });

  it("impossible: more round-1 finishes than finishes → that one unknown", () => {
    expect(
      resolveFinishHighlights({ winsByKo: 2, winsBySubmission: 1, firstRoundFinishes: 4 }, none, 8),
    ).toEqual({ winsByKo: 2, winsBySubmission: 1, firstRoundFinishes: null });
  });
});
