import { describe, expect, it } from "vitest";

import {
  buildMainFigures,
  buildNightFigures,
  controlWords,
  formatFightTime,
  methodKind,
  nightTitle,
  resolveMainStats,
  type MainFightRaw,
  type OfficialStatRow,
} from "@/lib/event-figures";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// «El estelar, en cifras» and «La noche, en 4 cifras» (t1/estelar-cifras,
// mock-up A of 6-dic-2026). The figures are the REAL ones of event 1105
// (UFC Fight Night: Adesanya vs. Kopylov, 5-dic-2026), read from Neon on
// 6-dic: no official record yet, so the main event comes from the last live
// sample (live_fight_stat_samples, 01:34:53 UTC, state 'post').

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

type Row = [
  fightId: number,
  order: number,
  red: [number, string],
  blue: [number, string],
  winnerId: number | null,
  method: string | null,
  endRound: number | null,
  endTime: string | null,
  oddsRed: number | null,
  oddsBlue: number | null,
];

function bout([fightId, order, red, blue, winnerId, method, endRound, endTime, oddsRed, oddsBlue]: Row): EventBout {
  return {
    fightId,
    weightClass: "Middleweight",
    method,
    endRound,
    endTime,
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId,
    boutOrder: order,
    cardSegment: order <= 6 ? "main" : "prelims",
    status: null,
    isTitleFight: false,
    oddsRed,
    oddsBlue,
    red: fighter(red[0], red[1]),
    blue: fighter(blue[0], blue[1]),
  };
}

// fights of event 1105 with status IS DISTINCT FROM 'cancelled', by bout_order.
const CARD_1105: Row[] = [
  [22315, 1, [7090, "Israel Adesanya"], [6271, "Roman Kopylov"], 6271, "Decision", 5, "5:00", 1.63, 2.339],
  [21246, 2, [6232, "Ian Machado Garry"], [6191, "Yaroslav Amosov"], 6232, "Submission", 4, "3:44", 1.696, 2.209],
  [21785, 3, [6242, "Luke Riley"], [7085, "Gabriel Santos"], 6242, "Decision", 3, "5:00", 1.776, 2.096],
  [21248, 4, [9019, "Levan Chokheli"], [6939, "Islam Dulatov"], 9019, "Decision", 3, "5:00", 2.337, 1.632],
  [21249, 5, [6229, "Mairon Santos"], [9151, "Akbar Abdullaev"], 6229, "KO/TKO", 2, "0:44", 3.542, 1.317],
  [21250, 6, [9020, "Magomed Tuchalov"], [7006, "Ion Cutelaba"], 9020, "Decision", 3, "5:00", 1.548, 2.518],
  [21252, 7, [6855, "Uran Satybaldiev"], [9153, "Ivan Gnizditskiy"], 6855, "KO/TKO", 2, "3:46", 1.69, 2.225],
  [21256, 8, [9099, "Abdul Hussein"], [7237, "Hecher Sosa"], 9099, "Decision", 3, "5:00", 1.515, 2.618],
  [21792, 9, [6349, "Mateusz Rebecki"], [6896, "Elves Brener"], 6896, "KO/TKO", 2, "4:01", 1.727, 2.158],
  [21255, 10, [9154, "Modestino Rodrigues"], [3706, "Matthieu Duclos"], 3706, "Decision", 3, "5:00", 2.065, 1.795],
  [21251, 11, [1807, "Bruno Silva"], [6543, "Jafel Filho"], 6543, "Submission", 1, "3:24", 2.153, 1.727],
  [21254, 12, [9135, "Pavel Andrusca"], [9130, "Mehemmedeli Osmanli"], 9135, "Decision", 3, "5:00", 1.777, 2.083],
  [21253, 13, [6295, "Marco Tulio"], [6347, "JunYong Park"], 6347, "Decision", 3, "5:00", 1.552, 2.512],
  [22143, 14, [9161, "Anvarbek Daniyalbekov"], [7265, "Robert Bryczek"], 9161, "Decision", 3, "5:00", 1.345, 3.332],
];
const card1105 = () => CARD_1105.map(bout);
const main1105 = () => card1105()[0];

// live_fight_stat_samples.stats of fight 22315, last sample (verbatim).
const SAMPLE_22315 = {
  "6271": { ba: 37, bl: 23, ha: 113, hl: 47, kd: 0, la: 9, ll: 6, ssa: 159, ssl: 76, sub: 0, tda: 6, tdl: 5, tsa: 176, tsl: 89, ctrl: 112 },
  "7090": { ba: 41, bl: 31, ha: 110, hl: 40, kd: 0, la: 51, ll: 43, ssa: 202, ssl: 114, sub: 0, tda: 0, tdl: 0, tsa: 210, tsl: 120, ctrl: 0 },
};

const raw = (over: Partial<MainFightRaw> = {}): MainFightRaw => ({
  official: [],
  sample: SAMPLE_22315,
  scorecards: [],
  ...over,
});

function official(fighterId: number, o: Partial<OfficialStatRow> = {}): OfficialStatRow {
  return {
    fighter_id: fighterId,
    sig_strikes_landed: 50,
    sig_strikes_attempted: 100,
    takedowns_landed: 0,
    takedowns_attempted: 0,
    control_time_seconds: 0,
    knockdowns: 0,
    sig_str_head_landed: 30,
    sig_str_body_landed: 10,
    sig_str_leg_landed: 10,
    ...o,
  };
}

// Sunday 6-dic, the day after the event.
const NOW = new Date("2026-12-06T20:00:00Z");

/** «56 %» as the page writes it: a no-break space (U+00A0) before the sign. */
const pct = (n: number) => `${n}${String.fromCharCode(0xa0)}%`;

describe("El estelar, en cifras", () => {
  it("perdió golpeando más (1105)", () => {
    const f = buildMainFigures({ bout: main1105(), raw: raw(), eventDate: "2026-12-05", now: NOW })!;
    expect(f.source).toBe("sample");
    expect(f.headline).toEqual({ pre: "Adesanya conectó ", figure: "38", post: " golpes más, y perdió" });
    expect(f.lede).toBe("Kopylov ganó con la lucha: 5 derribos de 6 y casi 2 minutos de control.");
    expect(f.redName).toBe("Adesanya");
    expect(f.blueName).toBe("Kopylov");
    expect(f.winnerCorner).toBe("blue");
    expect(f.rows.map((r) => [r.label, r.red, r.blue, r.redSub ?? "", r.blueSub ?? ""])).toEqual([
      ["Golpes significativos", "114", "76", pct(56), pct(48)],
      ["Derribos", "0 de 0", "5 de 6", "", ""],
      ["Control en el suelo", "0:00", "1:52", "", ""],
      ["A la cabeza", "40", "47", "", ""],
      ["Al cuerpo", "31", "23", "", ""],
      ["A las piernas", "43", "6", "", ""],
    ]);
    // The bars: 0 is a number (no bar), not a missing figure.
    expect(f.rows[1]).toMatchObject({ redNum: 0, blueNum: 5 });
    // A decision without cards, the day after: the empty slots.
    expect(f.scorecards).toEqual({ kind: "pending" });
  });

  it("ganó golpeando más", () => {
    const b = main1105();
    b.winnerId = 7090;
    const f = buildMainFigures({ bout: b, raw: raw(), eventDate: "2026-12-05", now: NOW })!;
    expect(f.headline).toEqual({ pre: "Adesanya conectó ", figure: "38", post: " golpes más" });
    // Adesanya won without takedowns or control, by decision: no lede.
    expect(f.lede).toBeNull();
  });

  it("estelar por KO: entradilla del asalto", () => {
    const b = main1105();
    Object.assign(b, { winnerId: 7090, method: "KO/TKO - Punches", endRound: 2, endTime: "1:10" });
    const f = buildMainFigures({ bout: b, raw: raw(), eventDate: "2026-12-05", now: NOW })!;
    expect(f.lede).toBe("Lo acabó en el 2.º asalto.");
    // A KO has no cards: no line, not the empty slots.
    expect(f.scorecards).toBeNull();
    // Kopylov by KO after his 5 takedowns: still the round, not «con la lucha».
    const k = main1105();
    Object.assign(k, { method: "KO/TKO", endRound: 4, endTime: "2:10" });
    expect(buildMainFigures({ bout: k, raw: raw(), eventDate: "2026-12-05", now: NOW })!.lede).toBe(
      "Lo acabó en el 4.º asalto.",
    );
  });

  it("estelar por sumisión tras dominar en el suelo: la lucha manda en la entradilla", () => {
    const b = main1105();
    Object.assign(b, { method: "SUB - Rear Naked Choke", endRound: 3, endTime: "4:02" });
    const f = buildMainFigures({ bout: b, raw: raw(), eventDate: "2026-12-05", now: NOW })!;
    expect(f.lede).toBe("Kopylov ganó con la lucha: 5 derribos de 6 y casi 2 minutos de control.");
  });

  it("golpes igualados (menos de 5): frase neutra sin cifra en rojo", () => {
    const f = buildMainFigures({
      bout: main1105(),
      raw: raw({ official: [official(7090, { sig_strikes_landed: 40 }), official(6271, { sig_strikes_landed: 38 })] }),
      eventDate: "2026-12-05",
      now: NOW,
    })!;
    expect(f.headline).toEqual({ pre: "Igualados en el golpeo: 40 a 38", figure: "", post: "" });
  });

  it("KO relámpago 3 a 0: no dice «igualados»", () => {
    const b = main1105();
    Object.assign(b, { winnerId: 7090, method: "KO/TKO - Punch", endRound: 1, endTime: "0:20" });
    const f = buildMainFigures({
      bout: b,
      raw: raw({ official: [official(7090, { sig_strikes_landed: 3 }), official(6271, { sig_strikes_landed: 0 })] }),
      eventDate: "2026-12-05",
      now: NOW,
    })!;
    expect(f.headline).toEqual({ pre: "Apenas hubo golpeo: 3 a 0", figure: "", post: "" });
    expect(f.lede).toBe("Lo acabó en el 1.er asalto.");
    // A sample of 0 against 0 (all over at the first strike): not «igualados» either.
    const zero = buildMainFigures({
      bout: b,
      raw: raw({ sample: { "7090": { ssl: 0, ssa: 1 }, "6271": { ssl: 0, ssa: 0 } } }),
      eventDate: "2026-12-05",
      now: NOW,
    })!;
    expect(zero.headline.pre).toBe("Apenas hubo golpeo: 0 a 0");
    // The real close ones of the 22 official main events: still «igualados».
    for (const [r, bl] of [
      [39, 40],
      [14, 12],
      [13, 11],
      [25, 22],
    ]) {
      const close = buildMainFigures({
        bout: main1105(),
        raw: raw({ official: [official(7090, { sig_strikes_landed: r }), official(6271, { sig_strikes_landed: bl })] }),
        eventDate: "2026-12-05",
        now: NOW,
      })!;
      expect(close.headline.pre).toBe(`Igualados en el golpeo: ${r} a ${bl}`);
    }
  });

  it("empate: sin titular de ganador", () => {
    const b = main1105();
    Object.assign(b, { winnerId: null, method: "M-DEC" });
    const f = buildMainFigures({ bout: b, raw: raw(), eventDate: "2026-12-05", now: NOW })!;
    expect(f.headline.post).toBe(" golpes más");
    expect(f.winnerCorner).toBeNull();
    expect(f.lede).toBeNull();
  });

  it("sin estadísticas: no hay bloque del estelar", () => {
    expect(buildMainFigures({ bout: main1105(), raw: raw({ sample: null }), eventDate: "2026-12-05", now: NOW })).toBeNull();
    // Only one corner in the sample: no block either.
    expect(
      buildMainFigures({ bout: main1105(), raw: raw({ sample: { "7090": SAMPLE_22315["7090"] } }), eventDate: "2026-12-05", now: NOW }),
    ).toBeNull();
    // A corrupt JSON degrades to «no stats».
    expect(buildMainFigures({ bout: main1105(), raw: raw({ sample: "roto" }), eventDate: "2026-12-05", now: NOW })).toBeNull();
  });

  it("oficiales mandan sobre la muestra", () => {
    const stats = resolveMainStats(
      raw({
        official: [
          official(7090, { sig_strikes_landed: 113, sig_strikes_attempted: 200 }),
          official(6271, { sig_strikes_landed: 77, takedowns_landed: 5, takedowns_attempted: 7, control_time_seconds: 120 }),
        ],
      }),
      7090,
      6271,
    )!;
    expect(stats.source).toBe("official");
    expect(stats.red.ssl).toBe(113);
    expect(stats.blue).toMatchObject({ ssl: 77, tdl: 5, tda: 7, ctrl: 120 });
  });

  it("muestra cuando no hay oficiales", () => {
    const stats = resolveMainStats(raw(), 7090, 6271)!;
    expect(stats.source).toBe("sample");
    expect(stats.red).toMatchObject({ ssl: 114, ssa: 202, tdl: 0, ctrl: 0, hl: 40, bl: 31, ll: 43 });
    expect(stats.blue).toMatchObject({ ssl: 76, ssa: 159, tdl: 5, tda: 6, ctrl: 112, hl: 47, bl: 23, ll: 6 });
    // An official record with ONE corner only does not win over a full sample.
    expect(resolveMainStats(raw({ official: [official(7090)] }), 7090, 6271)!.source).toBe("sample");
  });

  it("tarjetas: si las hay, salen las de verdad", () => {
    const cards = [
      { judgeName: "Sal D'amato", redScore: 47, blueScore: 48 },
      { judgeName: "Derek Cleary", redScore: 47, blueScore: 48 },
      { judgeName: "Mike Bell", redScore: 48, blueScore: 47 },
    ];
    const f = buildMainFigures({ bout: main1105(), raw: raw({ scorecards: cards }), eventDate: "2026-12-05", now: new Date("2027-03-01T00:00:00Z") })!;
    expect(f.scorecards).toEqual({ kind: "cards", cards });
  });

  it("tarjetas: a los 7 días sin tarjetas aún salen los huecos", () => {
    const f = buildMainFigures({ bout: main1105(), raw: raw(), eventDate: "2026-12-05", now: new Date("2026-12-12T23:00:00Z") })!;
    expect(f.scorecards).toEqual({ kind: "pending" });
  });

  it("tarjetas: a los 8 días sin tarjetas la línea no sale", () => {
    const f = buildMainFigures({ bout: main1105(), raw: raw(), eventDate: "2026-12-05", now: new Date("2026-12-13T09:00:00Z") })!;
    expect(f.scorecards).toBeNull();
  });
});

describe("La noche, en 4 cifras", () => {
  it("la 1105 entera: 3 · 2 · 9, la más rápida, la sorpresa y el tiempo", () => {
    const night = buildNightFigures(card1105())!;
    expect(night.boxes.map((b) => b.key)).toEqual(["methods", "fastest", "upset", "time"]);
    const [methods, fastest, upset] = night.boxes;
    expect(methods.figure).toBe("3 · 2 · 9");
    expect(methods.split).toEqual({ ko: 3, sub: 2, dec: 9 });
    expect(methods.text).toBe("por KO/TKO · por sumisión · a los puntos, de 14 combates");
    expect(fastest.figure).toBe("3:24");
    expect(fastest.text).toBe("Jafel Filho somete a Silva en el 1.er asalto.");
    expect(fastest.short).toBe("La más rápida: Jafel Filho, 1.er asalto");
    expect(upset.figure).toBe(pct(27));
    expect(upset.text).toBe("Mairon Santos tumba a Abdullaev en el 2.º asalto.");
    expect(upset.lead).toBe("La mayor sorpresa para las casas.");
    expect(upset.short).toBe("Sorpresa para las casas: Mairon Santos, KO en el 2.º");
    // [cartel] the two figures with an owner carry him and his corner; the other two, nobody
    expect(night.boxes.map((b) => b.who?.name ?? null)).toEqual([null, "Jafel Filho", "Mairon Santos", null]);
    for (const box of [fastest, upset]) {
      const bout = card1105().find((b) => b[box.who!.corner].name === box.who!.name)!;
      expect(bout.winnerId, "el dueño de la cifra es el que ganó").toBe(bout[box.who!.corner].id);
    }
    expect(nightTitle(night.boxes.length)).toBe("La noche, en 4 cifras");
  });

  it("3 h 10 min con los tiempos de la 1105", () => {
    const time = buildNightFigures(card1105())!.boxes.find((b) => b.key === "time")!;
    // 190 min 39 s: whole minutes, rounded down.
    expect(time.figure).toBe("3 h 10 min");
    expect(time.text).toBe("dentro de la jaula, sumando los 14 combates.");
    expect(formatFightTime(48 * 60 + 59)).toBe("48 min");
    expect(formatFightTime(2 * 3600)).toBe("2 h");
  });

  it("noche sin finalizaciones: no hay caja de la más rápida", () => {
    const decisions = card1105().filter((b) => b.method === "Decision");
    const night = buildNightFigures(decisions)!;
    expect(night.boxes.map((b) => b.key)).not.toContain("fastest");
    expect(night.boxes[0].figure).toBe("0 · 0 · 9");
  });

  it("sin sorpresa (todos ganan favoritos): no hay caja", () => {
    const favourites = card1105().map((b) => {
      const market = b.oddsRed! < b.oddsBlue! ? b.red : b.blue;
      return { ...b, winnerId: market.id };
    });
    const night = buildNightFigures(favourites)!;
    expect(night.boxes.map((b) => b.key)).not.toContain("upset");
  });

  it("un combate sin cuotas no cuenta para la sorpresa", () => {
    const card = card1105();
    // Mairon Santos without odds: the next biggest upset is JunYong Park (38 %).
    card[4] = { ...card[4], oddsRed: null, oddsBlue: null };
    const upset = buildNightFigures(card)!.boxes.find((b) => b.key === "upset")!;
    expect(upset.figure).toBe(pct(38));
    expect(upset.text).toBe("JunYong Park gana a Tulio a los puntos.");
  });

  it("los finales raros (DQ, anulado, empate) cuentan en el total pero no en las tres cifras", () => {
    const card = card1105();
    card[2] = { ...card[2], method: "DQ" };
    card[3] = { ...card[3], method: "Overturned - Punch", winnerId: null };
    card[5] = { ...card[5], method: "M-DEC", winnerId: null };
    const methods = buildNightFigures(card)!.boxes[0];
    expect(methods.figure).toBe("3 · 2 · 6");
    expect(methods.text).toBe("por KO/TKO · por sumisión · a los puntos, de 14 combates (3 acabaron de otra forma)");
  });

  it("un resultado sin su tiempo: no hay caja del tiempo total", () => {
    const card = card1105();
    card[7] = { ...card[7], endTime: null };
    expect(buildNightFigures(card)!.boxes.map((b) => b.key)).not.toContain("time");
  });

  it("sin ningún resultado: no hay bloque de la noche", () => {
    const pending = card1105().map((b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }));
    expect(buildNightFigures(pending)).toBeNull();
  });

  it("los métodos de la base, clasificados", () => {
    expect(methodKind("KO/TKO - Punches", 1)).toBe("ko");
    expect(methodKind("SUB - Rear Naked Choke", 1)).toBe("sub");
    expect(methodKind("SUB - Injury", 1)).toBe("sub");
    expect(methodKind("U-DEC", 1)).toBe("dec");
    expect(methodKind("S-DEC", null)).toBe("other");
    expect(methodKind("Overturned - Rear Naked Choke", null)).toBe("other");
    expect(methodKind("DQ - Rear Naked Choke", 1)).toBe("other");
    expect(methodKind("CNC", null)).toBe("other");
    expect(methodKind(null, null)).toBeNull();
  });

  it("el control, en palabras", () => {
    expect(controlWords(112)).toBe("casi 2 minutos");
    expect(controlWords(60)).toBe("un minuto");
    expect(controlWords(70)).toBe("algo más de un minuto");
    expect(controlWords(95)).toBe("minuto y medio");
    expect(controlWords(45)).toBe("45 segundos");
  });

  it("el control, en palabras: el «y medio» va centrado en el medio minuto", () => {
    expect(controlWords(74)).toBe("algo más de un minuto");
    expect(controlWords(75)).toBe("algo más de un minuto");
    expect(controlWords(84)).toBe("algo más de un minuto");
    expect(controlWords(85)).toBe("minuto y medio");
    expect(controlWords(104)).toBe("minuto y medio");
    expect(controlWords(105)).toBe("casi 2 minutos");
    expect(controlWords(504)).toBe("algo más de 8 minutos");
    // 8:39 (Allen, 1098): nine seconds past the half, still «y medio».
    expect(controlWords(519)).toBe("8 minutos y medio");
  });

  it("la sorpresa acaba siempre en punto, sea el 1.er asalto o el 2.º", () => {
    const card = card1105();
    card[4] = { ...card[4], endRound: 1 };
    const first = buildNightFigures(card)!.boxes.find((b) => b.key === "upset")!;
    expect(first.text).toBe("Mairon Santos tumba a Abdullaev en el 1.er asalto.");
    const second = buildNightFigures(card1105())!.boxes.find((b) => b.key === "upset")!;
    expect(second.text).toBe("Mairon Santos tumba a Abdullaev en el 2.º asalto.");
    // The sentences all end in a period (the methods box is a caption under its figure, as in the mock-up).
    for (const box of buildNightFigures(card1105())!.boxes.filter((b) => b.key !== "methods")) {
      expect(box.text).toMatch(/\.$/);
    }
  });
});
