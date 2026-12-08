import { describe, expect, it } from "vitest";

import { groupBoutsBySegment } from "@/lib/event-sections";
import type { EventForecasts, FrozenForecast } from "@/lib/forecasts";
import { foughtOrder, reviveCard } from "@/lib/live-revive-card";
import type { CardRoundRow } from "@/lib/queries/card-round-stats";
import type { EventBout, EventBoutFighter, LastEventResults } from "@/lib/types";

// [d-20] «Revive la última»: the last card as the replay plays it. Real data only: a fight with
// no result is left out, one with a record that is not whole has no film, one with no frozen
// forecast has no «Acierto/Fallo»; behind the Pro switch no % leaves the server.

function fighter(id: number, name: string, nationality: string | null = null): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality,
    wins: 10,
    losses: 2,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

function bout(
  fightId: number,
  order: number,
  segment: string,
  winner: "red" | "blue" | null,
  over: Partial<EventBout> = {},
): EventBout {
  const red = fighter(fightId * 10 + 1, `Red Fighter${fightId}`, "Brazil");
  const blue = fighter(fightId * 10 + 2, `Blue Fighter${fightId}`);
  return {
    fightId,
    weightClass: "Middleweight",
    method: winner ? "U-DEC" : null,
    endRound: 3,
    endTime: "5:00",
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: winner === "red" ? red.id : winner === "blue" ? blue.id : null,
    boutOrder: order,
    cardSegment: segment,
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red,
    blue,
    ...over,
  };
}

/** Full record of a fight: both corners, every round. */
function rows(b: EventBout, perRound: [number, number][], td: [number, number][] = []): CardRoundRow[] {
  return perRound.flatMap(([r, bl], i) => [
    { fightId: b.fightId, fighterId: b.red.id!, round: i + 1, sigStrikesLanded: r, takedownsLanded: td[i]?.[0] ?? 0 },
    { fightId: b.fightId, fighterId: b.blue.id!, round: i + 1, sigStrikesLanded: bl, takedownsLanded: td[i]?.[1] ?? 0 },
  ]);
}

const MAIN = bout(1, 1, "main", "blue", { endRound: 5, endTime: "5:00" });
const COMAIN = bout(2, 2, "main", "red", { method: "KO/TKO", endRound: 2, endTime: "0:44" });
const PRELIM_A = bout(3, 3, "prelims", "red");
const PRELIM_B = bout(4, 4, "prelims", "blue", { method: "SUB", endRound: 1, endTime: "3:23" });
const PENDING = bout(5, 5, "prelims", null, { endRound: null, endTime: null });

function event(bouts: EventBout[]): LastEventResults {
  return {
    id: 1105,
    name: "UFC Fight Night: Riad",
    eventDate: "2026-12-05",
    location: "Riyadh",
    bouts,
    sections: groupBoutsBySegment(bouts),
    modelForecastKept: true,
  };
}

const CARD = event([MAIN, COMAIN, PRELIM_A, PRELIM_B, PENDING]);
const RECORD: CardRoundRow[] = [
  ...rows(MAIN, [[19, 7], [21, 15], [30, 13], [26, 26], [18, 15]], [[0, 0], [0, 1], [0, 0], [0, 1], [0, 3]]),
  ...rows(COMAIN, [[11, 39], [1, 4]]),
  ...rows(PRELIM_A, [[32, 6], [26, 1], [25, 8]]),
  // PRELIM_B: only one corner in the record → not whole, no film
  { fightId: 4, fighterId: 41, round: 1, sigStrikesLanded: 5, takedownsLanded: 0 },
];

function forecast(b: EventBout, pRed: number, source: "model" | "casas" = "model"): FrozenForecast {
  return { source, fightId: b.fightId, redId: b.red.id!, blueId: b.blue.id!, pRed, reason: null, lowConfidence: false, factors: [] };
}

/** The model: right on the main event and the prelim A, wrong on the co-main, «a la par» on prelim B. */
const FORECASTS: EventForecasts = {
  ours: [],
  model: [forecast(MAIN, 0.43), forecast(COMAIN, 0.4), forecast(PRELIM_A, 0.6), forecast(PRELIM_B, 0.5)],
  casas: [],
};

describe("foughtOrder", () => {
  it("as the night was fought: prelims first, each segment from its first fight, the main event last", () => {
    expect(foughtOrder(CARD.sections).map((x) => [x.bout.fightId, x.segment])).toEqual([
      [5, "Preliminares"],
      [4, "Preliminares"],
      [3, "Preliminares"],
      [2, "Cartelera estelar"],
      [1, "Cartelera estelar"],
    ]);
  });

  it("early prelims before prelims", () => {
    const early = bout(9, 9, "early_prelims", "red");
    const order = foughtOrder(event([MAIN, PRELIM_A, early]).sections).map((x) => [x.bout.fightId, x.segment]);
    expect(order[0]).toEqual([9, "Preliminares tempranas"]);
  });
});

describe("reviveCard", () => {
  const card = reviveCard(CARD, RECORD, FORECASTS, false)!;

  it("no record read (the read failed): no card, so no player", () => {
    expect(reviveCard(CARD, null, FORECASTS, false)).toBeNull();
  });

  it("a fight with no result is left out; the main event closes the night, as «Estelar»", () => {
    expect(card.map((f) => f.fightId)).toEqual([4, 3, 2, 1]);
    expect(card[3].segment).toBe("Estelar");
    expect(card[2].segment).toBe("Cartelera estelar");
  });

  it("the record per round, both corners, with the takedowns", () => {
    expect(card[3].rounds).toHaveLength(5);
    expect(card[3].rounds[4]).toEqual({ red: 18, blue: 15, redTd: 0, blueTd: 3 });
    expect(card[1].rounds.map((r) => [r.red, r.blue])).toEqual([[32, 6], [26, 1], [25, 8]]);
  });

  it("the official end: a KO at 0:44 of the 2nd, a decision at 5:00 of the last", () => {
    expect(card[2]).toMatchObject({ endRound: 2, endSeconds: 44, outcome: "red", method: "KO/TKO" });
    expect(card[3]).toMatchObject({ endRound: 5, endSeconds: 300, outcome: "blue", method: "Decisión unánime", scheduledRounds: 5 });
  });

  it("a record that is not whole: no film (result only), never half a film", () => {
    expect(card[0].rounds).toEqual([]);
    expect(card[0]).toMatchObject({ outcome: "blue", endRound: 1, endSeconds: 203 });
  });

  it("the model's frozen pick and its verdict, with the tally's rules («a la par» is «even»)", () => {
    expect(card[3].model).toEqual({ corner: "blue", pct: 57, verdict: "hit" });
    expect(card[2].model).toEqual({ corner: "blue", pct: 60, verdict: "miss" });
    expect(card[1].model).toEqual({ corner: "red", pct: 60, verdict: "hit" });
    expect(card[0].model).toEqual({ corner: null, pct: 50, verdict: "even" });
  });

  it("no frozen forecast: no model at all (no «Acierto/Fallo»)", () => {
    const none = reviveCard(CARD, RECORD, null, false)!;
    expect(none.every((f) => f.model === null)).toBe(true);
    const some = reviveCard(CARD, RECORD, { ours: [], model: [forecast(MAIN, 0.43)], casas: [] }, false)!;
    expect(some.map((f) => f.model?.verdict ?? null)).toEqual([null, null, null, "hit"]);
  });

  it("[pro] with the switch on, no % leaves the server (the pick and the verdict stay)", () => {
    const pro = reviveCard(CARD, RECORD, FORECASTS, true)!;
    expect(pro.every((f) => f.model?.pct == null)).toBe(true);
    expect(pro[3].model).toEqual({ corner: "blue", pct: null, verdict: "hit" });
    expect(JSON.stringify(pro)).not.toMatch(/"pct":\d/);
  });

  it("a draw keeps the model's pick but no verdict (not counted)", () => {
    const draw = bout(7, 1, "main", null, { method: "M-DEC" });
    const out = reviveCard(event([draw]), rows(draw, [[1, 1], [2, 2], [3, 3]]), { ours: [], model: [forecast(draw, 0.7)], casas: [] }, false)!;
    expect(out[0]).toMatchObject({ outcome: "draw", model: { corner: "red", pct: 70, verdict: null } });
  });

  it("names by surname; the meta is the country in Spanish only, \"\" when unknown", () => {
    expect(card[1].red).toMatchObject({ name: "Fighter3", fullName: "Red Fighter3", meta: "Brasil" });
    expect(card[1].blue.meta).toBe("");
    expect(card[1].weightClass).toBe("Peso Medio");
    expect(card[1].division).toBe("Middleweight");
  });

  it("[review] no record in the meta: today's record already counts the fight being replayed (no spoiler)", () => {
    // The red corner WON this fight; the card's 10-2-0 is after it. Neither it nor a guess goes out.
    expect(card[1].outcome).toBe("red");
    for (const f of card) {
      expect(f.red.meta).not.toMatch(/\d+-\d+-\d+/);
      expect(f.blue.meta).not.toMatch(/\d+-\d+-\d+/);
    }
  });

  it("[review] the raw weight class goes with the fight: a women's fight draws the female silhouette", () => {
    const w = bout(8, 1, "main", "red", { weightClass: "Women's Strawweight" });
    const out = reviveCard(event([w]), rows(w, [[1, 1], [2, 2], [3, 3]]), null, false)!;
    expect(out[0].division).toBe("Women's Strawweight");
  });

  it("[review] an official end with no time: the round stays, no time; with no round, neither (never a guessed end)", () => {
    const noTime = bout(9, 1, "main", "red", { method: "KO/TKO", endRound: 1, endTime: null, scheduledRounds: 3 });
    const a = reviveCard(event([noTime]), [], null, false)!;
    expect(a[0]).toMatchObject({ endRound: 1, endSeconds: null, rounds: [], scheduledRounds: 3 });
    const bad = bout(10, 1, "main", "red", { method: "KO/TKO", endRound: 1, endTime: "garbage", scheduledRounds: 3 });
    expect(reviveCard(event([bad]), [], null, false)![0]).toMatchObject({ endRound: 1, endSeconds: null });
    const noEnd = bout(11, 1, "main", "red", { method: "KO/TKO", endRound: null, endTime: null, scheduledRounds: 3 });
    expect(reviveCard(event([noEnd]), [], null, false)![0]).toMatchObject({ endRound: null, endSeconds: null, scheduledRounds: 3 });
  });

  it("[review] an unknown schedule is not 3 by default: only the rounds the record knows", () => {
    const b = bout(12, 1, "main", "red", { method: "KO/TKO", endRound: null, endTime: null, scheduledRounds: null });
    expect(reviveCard(event([b]), [], null, false)![0].scheduledRounds).toBe(1);
    const two = reviveCard(event([b]), rows(b, [[5, 2], [9, 1]]), null, false)![0];
    expect(two).toMatchObject({ scheduledRounds: 2, endRound: null });
    expect(two.rounds).toHaveLength(2);
  });

  it("no fight with a result: no card", () => {
    expect(reviveCard(event([PENDING]), [], null, false)).toBeNull();
  });
});

// [d-20 retoques] Each fight carries its segment's start in Spain's time, for the card list's groups.
describe("reviveCard · the segment's hour", () => {
  it("from the last night's own times, in Madrid; the main event takes the main card's", () => {
    const timed: LastEventResults = {
      ...CARD,
      prelimsTime: "2026-12-05T15:00:00+00:00",
      startTime: "2026-12-05T18:00:00+00:00",
      earlyPrelimsTime: null,
    };
    const card = reviveCard(timed, RECORD, FORECASTS, false)!;
    expect(card.map((f) => [f.segment, f.hour])).toEqual([
      ["Preliminares", "16:00"],
      ["Preliminares", "16:00"],
      ["Cartelera estelar", "19:00"],
      ["Estelar", "19:00"],
    ]);
  });

  it("no times (an old event, or a read that brought none): null, never a guess", () => {
    const card = reviveCard(CARD, RECORD, FORECASTS, false)!;
    expect(card.every((f) => f.hour === null)).toBe(true);
  });
});
