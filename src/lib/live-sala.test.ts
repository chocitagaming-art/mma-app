import { describe, expect, it } from "vitest";

import type { EventForecasts, FrozenForecast } from "@/lib/forecasts";
import { groupBoutsBySegment } from "@/lib/event-sections";
import {
  brierPhrase,
  frozenMeta,
  latestFrozenAt,
  modelScore,
  previaView,
  salaLights,
  salaPesaje,
  salaPhase,
  salaTitle,
  salaWeek,
  scheduleCards,
  segmentHour,
  type ModelScore,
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
    // [d-20 retoques] with the Brier of each over the same decided fights (the draw is out):
    // model (0.6 - 1)² = 0.16 and (0.7 - 0)² = 0.49 → 0.325; casas 0.2025 and 0.16 → 0.18125.
    expect(score).toEqual({
      model: { ok: 1, n: 2 },
      casas: { ok: 2, n: 2 },
      pips: ["hit", "miss"],
      brier: { model: expect.closeTo(0.325, 10), casas: expect.closeTo(0.18125, 10) },
      sameFights: true,
    });
  });

  it("[d-20 retoques] the same n over different fights is not the same fights (no Brier phrase)", () => {
    // Three decided fights: the model froze 1 and 2, the bookmakers 2 and 3. Both count 2 of them.
    const three = [
      bout(1, "main", 1, "A Uno", "B Uno", { winnerId: 11, method: "KO/TKO" }),
      bout(2, "main", 2, "A Dos", "B Dos", { winnerId: 21, method: "KO/TKO" }),
      bout(3, "main", 3, "A Tres", "B Tres", { winnerId: 31, method: "KO/TKO" }),
    ];
    const forecasts: EventForecasts = {
      ours: [],
      model: [frozen("model", 11, 12, 0.9), frozen("model", 21, 22, 0.9)],
      casas: [frozen("casas", 21, 22, 0.6), frozen("casas", 31, 32, 0.6)],
    };
    const score = modelScore(groupBoutsBySegment(three), forecasts)!;
    expect(score.model.n).toBe(2);
    expect(score.casas.n).toBe(2);
    expect(score.sameFights).toBe(false);
    expect(brierPhrase(score)).toBeNull();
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

// ── [d-20] Retoques de «La sala» (the owner's picks on maqueta-envivo, 8-dic-2026) ──

describe("[d-20 retoques] salaTitle / salaWeek · «Revive la última» when the replay is on the page", () => {
  it("Sunday to Wednesday with the replay: «Revive la última»; without it (no record per round), the recap's words", () => {
    expect(salaTitle(hero(), madridNoon(8), { replay: true })).toBe("Revive la última");
    expect(salaTitle(hero(), madridNoon(8), { replay: false })).toBe("Así acabó la última");
    expect(salaTitle(hero(), madridNoon(8))).toBe("Así acabó la última");
    expect(salaTitle(null, madridNoon(8), { replay: true })).toBe("Revive la última");
  });

  it("the replay flag never changes the Thursday or the Friday", () => {
    expect(salaTitle(hero(), madridNoon(10), { replay: true })).toBe("Semana de la velada");
    expect(salaTitle(hero(), madridNoon(11), { replay: true })).toBe("Pesaje y pronóstico");
  });

  it("the strip's first day says the same as the h1", () => {
    expect(salaWeek(hero(), madridNoon(8), { replay: true })[0]).toMatchObject({ key: "revive", what: "Revive la última", today: true });
    expect(salaWeek(hero(), madridNoon(8), { replay: false })[0].what).toBe("Así acabó la última");
    expect(salaWeek(hero(), madridNoon(8))[0].what).toBe("Así acabó la última");
  });

  it("Thursday and Friday: the first day is named as the mock-up has it, «Revive la última» (the owner, 8-dec)", () => {
    for (const day of [10, 11]) {
      expect(salaWeek(hero(), madridNoon(day))[0]).toMatchObject({ key: "revive", what: "Revive la última", today: false });
      expect(salaWeek(hero(), madridNoon(day), { replay: false })[0].what).toBe("Revive la última");
    }
  });
});

describe("[d-20 retoques] salaPesaje · the day before the night and its own day, ONE threshold with salaTitle", () => {
  it("Friday and Saturday yes; Thursday and the revive days no; no next event no", () => {
    expect(salaPesaje(hero(), madridNoon(11))).toBe(true);
    expect(salaPesaje(hero(), madridNoon(12))).toBe(true);
    expect(salaPesaje(hero(), madridNoon(10))).toBe(false);
    expect(salaPesaje(hero(), madridNoon(8))).toBe(false);
    expect(salaPesaje(null, madridNoon(11))).toBe(false);
  });

  it("salaTitle says «Pesaje y pronóstico» exactly on salaPesaje's days", () => {
    for (let day = 1; day <= 12; day += 1) {
      expect(salaTitle(hero(), madridNoon(day)) === "Pesaje y pronóstico", `día ${day}`).toBe(salaPesaje(hero(), madridNoon(day)));
    }
  });
});

describe("[d-20 retoques] segmentHour · a segment's start in Spain's time («23:00»), as the schedule draws it", () => {
  it("each segment its own column; «cartelera» the first segment; none → null", () => {
    expect(segmentHour("early_prelims", hero())).toBe("23:00");
    expect(segmentHour("prelims", hero())).toBe("01:00");
    expect(segmentHour("main", hero())).toBe("03:00");
    expect(segmentHour("cartelera", hero())).toBe("23:00");
    expect(segmentHour("prelims", hero({ prelimsTime: null }))).toBeNull();
    expect(segmentHour("otra", hero())).toBeNull();
  });

  it("the schedule's cards carry the same hour", () => {
    const cards = scheduleCards(groupBoutsBySegment(CARD), hero());
    for (const c of cards) expect(c.hour).toBe(segmentHour(c.key, hero()));
  });
});

const score = (model: [number, number, number | null], casas: [number, number, number | null]): ModelScore => ({
  model: { ok: model[0], n: model[1] },
  casas: { ok: casas[0], n: casas[1] },
  pips: [],
  brier: { model: model[2], casas: casas[2] },
  sameFights: model[1] === casas[1],
});

describe("[d-20 retoques] brierPhrase · the model against the bookmakers, in hits and in Brier", () => {
  it("the mock-up's 1105: same hits, a better Brier", () => {
    expect(brierPhrase(score([9, 14, 0.2163], [9, 14, 0.2504]))).toBe(
      "Empate con las casas en aciertos, pero el modelo se equivocó menos con sus % (Brier 0,216 contra 0,250).",
    );
  });

  it("same hits, a worse Brier", () => {
    expect(brierPhrase(score([9, 14, 0.262], [9, 14, 0.231]))).toBe(
      "Empate con las casas en aciertos, pero el modelo se equivocó más con sus % (Brier 0,262 contra 0,231).",
    );
  });

  it("same hits, the same Brier (to three decimals)", () => {
    expect(brierPhrase(score([9, 14, 0.2312], [9, 14, 0.2309]))).toBe("Empate con las casas en aciertos y en Brier (0,231).");
  });

  it("more hits and a better Brier", () => {
    expect(brierPhrase(score([10, 14, 0.2], [9, 14, 0.24]))).toBe(
      "Más aciertos que las casas (10 contra 9), y además el modelo se equivocó menos con sus % (Brier 0,200 contra 0,240).",
    );
  });

  it("more hits but a worse Brier", () => {
    expect(brierPhrase(score([10, 14, 0.26], [9, 14, 0.24]))).toBe(
      "Más aciertos que las casas (10 contra 9), pero el modelo se equivocó más con sus % (Brier 0,260 contra 0,240).",
    );
  });

  it("more hits, the same Brier", () => {
    expect(brierPhrase(score([10, 14, 0.24], [9, 14, 0.24]))).toBe("Más aciertos que las casas (10 contra 9), con el mismo Brier (0,240).");
  });

  it("fewer hits but a better Brier", () => {
    expect(brierPhrase(score([8, 14, 0.22], [9, 14, 0.24]))).toBe(
      "Menos aciertos que las casas (8 contra 9), pero el modelo se equivocó menos con sus % (Brier 0,220 contra 0,240).",
    );
  });

  it("fewer hits and a worse Brier", () => {
    expect(brierPhrase(score([8, 14, 0.26], [9, 14, 0.24]))).toBe(
      "Menos aciertos que las casas (8 contra 9), y además el modelo se equivocó más con sus % (Brier 0,260 contra 0,240).",
    );
  });

  it("fewer hits, the same Brier", () => {
    expect(brierPhrase(score([8, 14, 0.24], [9, 14, 0.24]))).toBe("Menos aciertos que las casas (8 contra 9), con el mismo Brier (0,240).");
  });

  it("nothing of the bookmakers (or of the model) to set against: no phrase", () => {
    expect(brierPhrase(score([9, 14, 0.2], [0, 0, null]))).toBeNull();
    expect(brierPhrase(score([9, 14, null], [9, 14, 0.2]))).toBeNull();
    expect(brierPhrase(score([0, 0, null], [9, 14, 0.2]))).toBeNull();
  });

  it("the two counted over different fights: no phrase (it would set 9 of 14 against 9 of 12)", () => {
    expect(brierPhrase(score([9, 14, 0.2], [9, 12, 0.25]))).toBeNull();
  });

  it("the same n but not the same fights: no phrase", () => {
    expect(brierPhrase({ ...score([9, 14, 0.2], [9, 14, 0.25]), sameFights: false })).toBeNull();
  });
});

describe("[d-20 retoques] latestFrozenAt / frozenMeta · when the forecast was frozen, in Spain's time", () => {
  const withAt = (at: string | null | undefined, source: "model" | "casas" | "ours" = "model") =>
    ({ ...frozen(source, 11, 12, 0.6), frozenAt: at }) as FrozenForecast;

  it("the latest of every frozen row (any source); none → null", () => {
    const forecasts: EventForecasts = {
      ours: [],
      model: [withAt("2026-12-11T16:30:00.000Z"), withAt("2026-12-11T17:00:00.000Z")],
      casas: [withAt("2026-12-11T16:45:00.000Z", "casas"), withAt(null, "casas")],
    };
    expect(latestFrozenAt(forecasts)).toBe("2026-12-11T17:00:00.000Z");
    expect(latestFrozenAt({ ours: [], model: [withAt(undefined)], casas: [] })).toBeNull();
    expect(latestFrozenAt({ ours: [], model: [withAt("no es una fecha")], casas: [] })).toBeNull();
    expect(latestFrozenAt(null)).toBeNull();
  });

  it("«Guardado el vie 11 dic · 18:00 · ya no se mueve» (Madrid, UTC+1 in December)", () => {
    expect(frozenMeta("2026-12-11T17:00:00.000Z")).toBe("Guardado el vie 11 dic · 18:00 · ya no se mueve");
  });

  it("a summer freeze: Madrid is UTC+2", () => {
    expect(frozenMeta("2026-08-07T16:05:00.000Z")).toBe("Guardado el vie 7 ago · 18:05 · ya no se mueve");
  });

  it("no mark: today's words", () => {
    expect(frozenMeta(null)).toBe("Guardado antes de la velada · ya no se mueve");
  });
});
