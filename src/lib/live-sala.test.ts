import { describe, expect, it } from "vitest";

import type { EventForecasts, FrozenForecast } from "@/lib/forecasts";
import { groupBoutsBySegment } from "@/lib/event-sections";
import {
  modelScore,
  previaView,
  salaLights,
  salaPhase,
  salaTitle,
  salaWeek,
  scheduleCards,
} from "@/lib/live-sala";
import type { FightPreview } from "@/lib/previews";
import type { EventBout, EventBoutFighter, NextEventHero } from "@/lib/types";

// [d-20] «La sala» (/en-vivo with no event, phase 1 of the mock-up approved on
// 8-dic-2026, maqueta-envivo): what the page shows each day of the week, the
// hour it lights up in Spain, the schedule by segments, the model against the
// bookmakers on the last night and the model's preview of the next card.

/** UFC 335: early prelims Saturday 12 Dec at 23:00 in Madrid (22:00Z), prelims 01:00, main card 03:00. */
function hero(over: Partial<NextEventHero> = {}): NextEventHero {
  return {
    id: 1107,
    name: "UFC 335: Oliveira vs. Lopes",
    eventDate: "2026-12-12",
    startTime: "2026-12-13T02:00:00+00:00",
    prelimsTime: "2026-12-13T00:00:00+00:00",
    earlyPrelimsTime: "2026-12-12T22:00:00+00:00",
    location: "T-Mobile Arena, Las Vegas, Nevada, USA",
    imageUrl: null,
    broadcast: null,
    liveVideoId: null,
    liveVideoTitle: null,
    mainEvent: null,
    ...over,
  };
}

/** Noon in Madrid of a December day (UTC+1). */
const madridNoon = (day: number) => new Date(`2026-12-${String(day).padStart(2, "0")}T11:00:00Z`);

describe("salaPhase · what the room shows, by the days left to the night (Spain's logical day)", () => {
  it("Sunday to Wednesday (6 to 3 days): «revive», the last night", () => {
    for (const day of [6, 7, 8, 9]) expect(salaPhase(hero(), madridNoon(day)), `día ${day}`).toBe("revive");
  });

  it("Thursday and Friday (2 and 1 days): «semana», the next night", () => {
    expect(salaPhase(hero(), madridNoon(10))).toBe("semana");
    expect(salaPhase(hero(), madridNoon(11))).toBe("semana");
  });

  it("no next event, or one with no date, or far away: «revive»", () => {
    expect(salaPhase(null, madridNoon(10))).toBe("revive");
    expect(
      salaPhase(hero({ eventDate: null, startTime: null, prelimsTime: null, earlyPrelimsTime: null }), madridNoon(10)),
    ).toBe("revive");
    expect(salaPhase(hero(), madridNoon(1))).toBe("revive");
  });
});

describe("salaTitle · the h1's second line", () => {
  it("one per day of the week", () => {
    expect(salaTitle(hero(), madridNoon(8))).toBe("Así acabó la última");
    expect(salaTitle(hero(), madridNoon(10))).toBe("Semana de la velada");
    expect(salaTitle(hero(), madridNoon(11))).toBe("Pesaje y pronóstico");
    expect(salaTitle(null, madridNoon(10))).toBe("Así acabó la última");
  });
});

describe("salaLights · «Se enciende sola el sábado a las 23:00», the real hour in Spain", () => {
  it("the first segment, in Madrid's time", () => {
    expect(salaLights(hero())).toEqual({ day: "sábado", hour: "23:00", text: "el sábado a las 23:00" });
  });

  it("no early prelims: the prelims, past midnight, are still Saturday night → «en la madrugada del sábado al domingo, a la 01:00»", () => {
    expect(salaLights(hero({ earlyPrelimsTime: null }), madridNoon(10))).toEqual({
      day: "sábado",
      hour: "01:00",
      text: "en la madrugada del sábado al domingo, a la 01:00",
    });
  });

  it("real case 1104: only start_time at 01:00Z (02:00 of Sunday in Madrid) is named by the LOGICAL day, as the strip", () => {
    const h = hero({ eventDate: "2027-01-16", startTime: "2027-01-17T01:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    const thursday = new Date("2027-01-14T11:00:00Z");
    expect(salaLights(h, thursday)?.text).toBe("en la madrugada del sábado al domingo, a las 02:00");
    expect(salaLights(h, thursday)?.day).toBe("sábado");
    expect(salaWeek(h, thursday)[3]).toMatchObject({ day: "Sábado", what: "Directo, desde las 02:00 del domingo" });
  });

  it("a 23:00Z start (midnight in Madrid) is Sunday's madrugada too, and a 22:00Z one is Saturday at 23:00", () => {
    const at = (iso: string) => hero({ startTime: iso, prelimsTime: null, earlyPrelimsTime: null });
    expect(salaLights(at("2026-12-12T23:00:00+00:00"), madridNoon(10))?.text).toBe("en la madrugada del sábado al domingo, a las 00:00");
    expect(salaLights(at("2026-12-12T22:00:00+00:00"), madridNoon(10))?.text).toBe("el sábado a las 23:00");
  });

  it("a night more than a week away carries its date (never «el sábado», read as this one)", () => {
    const far = hero({ eventDate: "2027-01-16", startTime: "2027-01-16T22:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    expect(salaLights(far, madridNoon(13))?.text).toBe("el sábado 16 de enero a las 23:00");
    const farLate = hero({ eventDate: "2027-01-16", startTime: "2027-01-17T01:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    expect(salaLights(farLate, madridNoon(13))?.text).toBe("en la madrugada del sábado 16 al domingo 17 de enero, a las 02:00");
    const crossMonth = hero({ eventDate: "2027-07-31", startTime: "2027-08-01T00:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    expect(salaLights(crossMonth, madridNoon(13))?.text).toBe(
      "en la madrugada del sábado 31 de julio al domingo 1 de agosto, a las 02:00",
    );
  });

  it("this week's night (6 days or fewer) keeps the short text", () => {
    expect(salaLights(hero(), madridNoon(6))?.text).toBe("el sábado a las 23:00");
  });

  it("a summer night in Abu Dhabi (UTC+2 in Madrid): «el sábado a las 16:00»", () => {
    expect(
      salaLights(hero({ earlyPrelimsTime: null, prelimsTime: "2026-08-08T14:00:00+00:00", startTime: "2026-08-08T17:00:00+00:00" }))
        ?.text,
    ).toBe("el sábado a las 16:00");
  });

  it("no time yet: null (never a made-up hour)", () => {
    expect(salaLights(hero({ startTime: null, prelimsTime: null, earlyPrelimsTime: null }))).toBeNull();
    expect(salaLights(null)).toBeNull();
  });
});

describe("salaWeek · the strip of four days under the head", () => {
  it("a Saturday night: Dom-mié, Jueves, Viernes, Sábado; today marked", () => {
    const week = salaWeek(hero(), madridNoon(8));
    expect(week.map((d) => d.day)).toEqual(["Dom-mié", "Jueves", "Viernes", "Sábado"]);
    expect(week.map((d) => d.what)).toEqual([
      "Así acabó la última",
      "Semana de la velada",
      "Pesaje y pronóstico",
      "Directo, desde las 23:00",
    ]);
    expect(week.map((d) => d.today)).toEqual([true, false, false, false]);
    expect(salaWeek(hero(), madridNoon(10)).map((d) => d.today)).toEqual([false, true, false, false]);
    expect(salaWeek(hero(), madridNoon(11)).map((d) => d.today)).toEqual([false, false, true, false]);
  });

  it("a Friday night (no hour yet): the days move with it, and «Directo» has no hour", () => {
    const week = salaWeek(hero({ eventDate: "2026-12-11", startTime: null, prelimsTime: null, earlyPrelimsTime: null }), madridNoon(8));
    expect(week.map((d) => d.day)).toEqual(["Sáb-mar", "Miércoles", "Jueves", "Viernes"]);
    expect(week[3].what).toBe("Directo");
  });

  it("no next event: no strip", () => {
    expect(salaWeek(null, madridNoon(8))).toEqual([]);
  });

  it("a night more than a week away: no strip (its «Hoy» would say the night is this week)", () => {
    const far = hero({ eventDate: "2027-01-16", startTime: "2027-01-17T01:00:00+00:00", prelimsTime: null, earlyPrelimsTime: null });
    expect(salaWeek(far, madridNoon(13))).toEqual([]);
    expect(salaWeek(hero(), madridNoon(6))).toHaveLength(4);
  });
});

function fighter(id: number, name: string): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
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
  segment: string,
  order: number,
  red: string,
  blue: string,
  extra: Partial<EventBout> = {},
): EventBout {
  return {
    fightId,
    weightClass: "Lightweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: null,
    boutOrder: order,
    cardSegment: segment,
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: fighter(fightId * 10 + 1, red),
    blue: fighter(fightId * 10 + 2, blue),
    ...extra,
  };
}

const CARD = [
  bout(1, "main", 1, "Charles Oliveira", "Diego Lopes", { oddsRed: 1.7, oddsBlue: 2.25 }),
  bout(2, "main", 2, "Alex Pereira", "Sergei Pavlovich"),
  bout(3, "prelims", 6, "Chase Hooper", "Clay Padilla"),
  bout(4, "early_prelims", 8, "Cody Pasley", "Junior Tafa"),
];

describe("scheduleCards · the schedule by segments, in Spain's time", () => {
  it("earliest first, with its hour and day in Madrid; the main event marked with its rounds", () => {
    const cards = scheduleCards(groupBoutsBySegment(CARD), hero());
    expect(cards.map((c) => [c.label, c.hour, c.day])).toEqual([
      ["Preliminares tempranas", "23:00", "Sáb 12"],
      ["Preliminares", "01:00", "Dom 13"],
      ["Cartelera estelar", "03:00", "Dom 13"],
    ]);
    expect(cards[2].main).toBe(true);
    expect(cards[2].bouts[0]).toMatchObject({ red: "Oliveira", blue: "Lopes", main: true, rounds: 5 });
    expect(cards[2].bouts[1]).toMatchObject({ red: "Pereira", blue: "Pavlovich", main: false });
  });

  it("a segment without its time keeps its card, with no hour", () => {
    const cards = scheduleCards(groupBoutsBySegment(CARD), hero({ prelimsTime: null }));
    expect(cards.find((c) => c.key === "prelims")).toMatchObject({ hour: null, day: null });
  });

  it("no card: nothing", () => {
    expect(scheduleCards([], hero())).toEqual([]);
  });
});

function frozen(source: "model" | "casas" | "ours", redId: number, blueId: number, pRed: number): FrozenForecast {
  return { source, fightId: Math.floor(redId / 10), redId, blueId, pRed, reason: null, lowConfidence: false, factors: [] } as unknown as FrozenForecast;
}

describe("modelScore · «El modelo acertó X de N», against the bookmakers", () => {
  const done = [
    bout(1, "main", 1, "A Uno", "B Uno", { winnerId: 11, method: "KO/TKO" }), // red won
    bout(2, "main", 2, "A Dos", "B Dos", { winnerId: 22, method: "Decision - Unanimous" }), // blue won
    bout(3, "main", 3, "A Tres", "B Tres", { winnerId: null, method: "Decision - Split Draw" }), // a draw: out
  ];

  it("hits over the decided fights, for the model and for the bookmakers, and one pip per fight", () => {
    const forecasts: EventForecasts = {
      ours: [],
      model: [frozen("model", 11, 12, 0.6), frozen("model", 21, 22, 0.7), frozen("model", 31, 32, 0.5)],
      casas: [frozen("casas", 11, 12, 0.55), frozen("casas", 21, 22, 0.4)],
    };
    const score = modelScore(groupBoutsBySegment(done), forecasts);
    expect(score).toEqual({ model: { ok: 1, n: 2 }, casas: { ok: 2, n: 2 }, pips: ["hit", "miss"] });
  });

  it("nothing frozen, or nothing decided: null", () => {
    expect(modelScore(groupBoutsBySegment(done), { ours: [], model: [], casas: [] })).toBeNull();
    expect(modelScore(groupBoutsBySegment(CARD), { ours: [], model: [frozen("model", 11, 12, 0.6)], casas: [] })).toBeNull();
  });
});

function preview(pRed: number, lowConfidence = false): FightPreview {
  return {
    computedAt: "2026-12-10T06:00:00.000Z",
    model: {
      redProbability: pRed,
      blueProbability: 1 - pRed,
      lowConfidence,
      topFeatures: [],
      methodPrediction: null,
      featureContributions: null,
      modelTrainedAt: null,
      frozenAt: "2026-12-10T06:00:00.000Z",
    },
  };
}

describe("previaView · the model's preview of the next card (frozen > this morning's preview)", () => {
  it("the frozen model wins over the preview; a fight with neither is left out", () => {
    const forecasts: EventForecasts = { ours: [], model: [frozen("model", 11, 12, 0.47)], casas: [frozen("casas", 11, 12, 0.57)] };
    const view = previaView(groupBoutsBySegment(CARD), forecasts, { 1: preview(0.9), 2: preview(0.38) }, false)!;
    // one frozen row and one of this morning's: the block is not «congelado» as a whole
    expect(view.frozen).toBe(false);
    const rows = view.sections.flatMap((s) => s.rows);
    expect(rows.map((r) => r.bout.fightId)).toEqual([1, 2]);
    expect(rows[0]).toMatchObject({ source: "congelado", corner: "blue", pct: 53, redPct: 47, tier: "pareja", casas: { corner: "red", pct: 57 }, differs: true });
    expect(rows[1]).toMatchObject({ source: "previa", corner: "blue", pct: 62, redPct: 38, tier: "media", differs: false, casas: null });
  });

  it("with no frozen bookmakers, the odds of today (without the margin)", () => {
    const view = previaView(groupBoutsBySegment(CARD), null, { 1: preview(0.66) }, false)!;
    const row = view.sections[0].rows[0];
    expect(row).toMatchObject({ source: "previa", corner: "red", pct: 66, tier: "alta", casas: { corner: "red", pct: 57 } });
    expect(view.frozen).toBe(false);
  });

  it("few data never says «Alta»", () => {
    const view = previaView(groupBoutsBySegment(CARD), null, { 1: preview(0.8, true) }, false)!;
    expect(view.sections[0].rows[0].tier).toBe("media");
  });

  it("the main event's line: who each one backs", () => {
    const forecasts: EventForecasts = { ours: [], model: [frozen("model", 11, 12, 0.47)], casas: [frozen("casas", 11, 12, 0.57)] };
    const view = previaView(groupBoutsBySegment(CARD), forecasts, {}, false)!;
    expect(view.headline).toEqual({ model: "Lopes", casas: "Oliveira", differs: true, tier: "pareja" });
  });

  it("[pro] with the switch on, no figure leaves the server: no %, no red share", () => {
    const view = previaView(groupBoutsBySegment(CARD), null, { 1: preview(0.66) }, true)!;
    const row = view.sections[0].rows[0];
    expect(row.pct).toBeNull();
    expect(row.redPct).toBeNull();
    expect(row.casas).toBeNull();
    expect(row.corner).toBe("red");
    expect(row.tier).toBe("alta");
  });

  it("every row frozen: the block is «congelado»", () => {
    const forecasts: EventForecasts = { ours: [], model: [frozen("model", 11, 12, 0.47), frozen("model", 21, 22, 0.6)], casas: [] };
    expect(previaView(groupBoutsBySegment(CARD), forecasts, {}, false)!.frozen).toBe(true);
  });

  it("[pro] with the switch on, the headline names no bookmaker either (no «las casas», no «no coinciden»)", () => {
    const forecasts: EventForecasts = { ours: [], model: [frozen("model", 11, 12, 0.47)], casas: [frozen("casas", 11, 12, 0.57)] };
    const view = previaView(groupBoutsBySegment(CARD), forecasts, {}, true)!;
    expect(view.headline).toEqual({ model: "Lopes", casas: null, differs: false, tier: "pareja" });
    expect(view.sections[0].rows[0].differs).toBe(false);
  });

  it("a fight with only «ours» frozen (no model): this morning's preview, never «ours» labelled as the model", () => {
    const forecasts: EventForecasts = { ours: [frozen("ours", 11, 12, 0.62)], model: [], casas: [] };
    const view = previaView(groupBoutsBySegment(CARD), forecasts, { 1: preview(0.45) }, false)!;
    const row = view.sections[0].rows[0];
    expect(row).toMatchObject({ source: "previa", corner: "blue", pct: 55, redPct: 45 });
    expect(view.frozen).toBe(false);
    // with no preview either, the fight is left out
    expect(previaView(groupBoutsBySegment(CARD), forecasts, {}, false)).toBeNull();
  });

  it("«ours» with the model under it: the model's figure, frozen", () => {
    const forecasts: EventForecasts = { ours: [frozen("ours", 11, 12, 0.62)], model: [frozen("model", 11, 12, 0.4)], casas: [] };
    const row = previaView(groupBoutsBySegment(CARD), forecasts, {}, false)!.sections[0].rows[0];
    expect(row).toMatchObject({ source: "congelado", corner: "blue", pct: 60 });
  });

  it("nothing for any fight: null", () => {
    expect(previaView(groupBoutsBySegment(CARD), null, {}, false)).toBeNull();
  });

  // Review of 8-dic-2026, finding 5: the headline is the MAIN EVENT's line. With
  // no forecast for it and one for the co-main, the first row was the co-main
  // and became «En el estelar no coinciden» with Pereira's surname.
  it("the main event without a forecast: the list stays, the headline is not the co-main's", () => {
    const forecasts: EventForecasts = { ours: [], model: [frozen("model", 21, 22, 0.3)], casas: [frozen("casas", 21, 22, 0.6)] };
    const view = previaView(groupBoutsBySegment(CARD), forecasts, {}, false)!;
    expect(view.sections.flatMap((s) => s.rows).map((r) => r.bout.fightId)).toEqual([2]);
    expect(view.headline).toBeNull();
  });

  it("the main event is found by its bout order on the whole card, not by the first row", () => {
    // The card arrives with the co-main first; the main event (order 1) has its forecast.
    const card = [CARD[1], CARD[0], CARD[2], CARD[3]];
    const forecasts: EventForecasts = { ours: [], model: [frozen("model", 11, 12, 0.47), frozen("model", 21, 22, 0.8)], casas: [] };
    const view = previaView(groupBoutsBySegment(card), forecasts, {}, false)!;
    expect(view.headline).toMatchObject({ model: "Lopes", tier: "pareja" });
  });
});
