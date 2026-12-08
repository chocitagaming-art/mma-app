import { describe, expect, it } from "vitest";

import {
  buildFightTimeline,
  mapFightTimelineSample,
  type FightTimelineSample,
} from "@/lib/fight-timeline";
import { ANDRUSCA, FILM_21254, OSMANLI } from "@/lib/__fixtures__/film-21254";
import {
  filmAxisMax,
  filmClock,
  filmClockLeft,
  filmClockOn,
  filmMarks,
  filmRoundControl,
  filmRoundStrikes,
  filmRoundTakedowns,
  filmTotals,
} from "@/lib/film-marks";

// B6 (tanda 6b): the marks of «La película» on /en-vivo. They live in lib, not
// in the .tsx, because vitest runs in node and React keys never reach the
// markup: «ids estables» can only be checked here (critica-plan-t6 P2-14).

const RED = 201;
const BLUE = 202;

type Side = { ssl?: number; tsl?: number; kd?: number; tdl?: number; sub?: number; ctrl?: number };

function sample(
  period: number,
  clock: string,
  red: Side,
  blue: Side = {},
  state: "in" | "post" = "in",
): FightTimelineSample {
  const mapped = mapFightTimelineSample({
    state,
    status_name: state === "post" ? "STATUS_FINAL" : `STATUS_IN_PROGRESS_${period}`,
    period,
    display_clock: clock,
    stats: { [RED]: { ssl: 0, ...red }, [BLUE]: { ssl: 0, ...blue } },
    sampled_at: "2026-11-29 22:00:00+00",
  });
  if (!mapped) throw new Error("bad fixture");
  return mapped;
}

// A fight in the shape of the live loop: ~1 sample every 20-30 s, with a KD,
// takedowns (one double), a submission attempt and both corners moving.
const SAMPLES: FightTimelineSample[] = [
  sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
  sample(1, "4:10", { ssl: 5, tdl: 1 }, { ssl: 3 }),
  sample(1, "3:50", { ssl: 7, tdl: 1, ctrl: 20 }, { ssl: 4 }),
  sample(1, "3:20", { ssl: 9, tdl: 1, ctrl: 45, sub: 1 }, { ssl: 4 }),
  sample(1, "2:50", { ssl: 11, tdl: 1, ctrl: 60, sub: 1 }, { ssl: 8, kd: 1 }),
  sample(1, "2:10", { ssl: 12, tdl: 3, ctrl: 80, sub: 1 }, { ssl: 9, kd: 1 }),
  sample(2, "4:30", { ssl: 15, tdl: 3, ctrl: 80, sub: 1 }, { ssl: 14, kd: 1, tdl: 1 }),
  sample(2, "3:40", { ssl: 18, tdl: 3, ctrl: 95, sub: 2 }, { ssl: 16, kd: 1, tdl: 1 }),
];

function marksOf(samples: FightTimelineSample[]) {
  const timeline = buildFightTimeline(samples, RED, BLUE);
  if (!timeline) throw new Error("no timeline");
  return filmMarks(timeline);
}

describe("filmMarks", () => {
  it("ids estables: con N y N+1 muestras, los ids de las N primeras no cambian", () => {
    for (let n = 2; n < SAMPLES.length; n++) {
      const before = marksOf(SAMPLES.slice(0, n));
      const after = new Map(marksOf(SAMPLES.slice(0, n + 1)).map((m) => [m.id, m]));
      // every mark already on screen keeps its id (its React key), and does not
      // move or change: only the new sample's marks mount (and fade in)
      for (const mark of before) expect(after.get(mark.id)).toEqual(mark);
    }
  });

  it("ids únicos", () => {
    const ids = marksOf(SAMPLES).map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("marcas: derribos + candados + KD = suma de deltas, por esquina y tipo", () => {
    const timeline = buildFightTimeline(SAMPLES, RED, BLUE)!;
    const marks = filmMarks(timeline);
    const count = (corner: "red" | "blue", kind: "kd" | "td" | "sub") =>
      marks.filter((m) => m.corner === corner && m.kind === kind).reduce((a, m) => a + m.count, 0);
    const sum = (corner: "red" | "blue", key: "kdDelta" | "tdDelta" | "subDelta") =>
      timeline[corner].points.reduce((a, p) => a + p[key], 0);
    for (const corner of ["red", "blue"] as const) {
      expect(count(corner, "kd")).toBe(sum(corner, "kdDelta"));
      expect(count(corner, "td")).toBe(sum(corner, "tdDelta"));
      expect(count(corner, "sub")).toBe(sum(corner, "subDelta"));
    }
    // the fixture really has each kind (so the sums are not 0 = 0)
    expect(count("red", "td")).toBe(3);
    expect(count("red", "sub")).toBe(2);
    expect(count("blue", "kd")).toBe(1);
    expect(count("blue", "td")).toBe(1);
  });

  it("varias en la misma muestra: una marca con ×n, no n marcas", () => {
    const double = marksOf(SAMPLES).find((m) => m.corner === "red" && m.kind === "td" && m.count === 2);
    expect(double).toMatchObject({ clock: "R1 2:50" });
  });

  it("la marca cae en la muestra que la trae, con su reloj", () => {
    const kd = marksOf(SAMPLES).find((m) => m.kind === "kd")!;
    expect(kd).toMatchObject({ corner: "blue", count: 1, seconds: 130, value: 8, clock: "R1 2:10", level: 0 });
  });

  it("derribos y candados de una misma muestra se apilan hacia fuera de la línea", () => {
    // red leads, so its stack goes up; the blue one under the red line goes down
    const s = [
      sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
      sample(1, "4:10", { ssl: 9, tdl: 1, sub: 1 }, { ssl: 3, tdl: 1 }),
    ];
    const marks = marksOf(s);
    const red = marks.filter((m) => m.corner === "red");
    expect(red.map((m) => [m.kind, m.side, m.level])).toEqual([
      ["td", "up", 1],
      ["sub", "up", 2],
    ]);
    expect(marks.find((m) => m.corner === "blue")).toMatchObject({ kind: "td", side: "down", level: 1 });
  });

  it("descanso: dos muestras en 300 s, la 2.ª cambia al rival → la marca conserva su side", () => {
    // Every STATUS_END_OF_ROUND sample with clock «-» sits on period·300, and
    // the closing 'post' shares the last second too: the side must be read
    // against the other corner AT THE SAME SAMPLE, not at the same second.
    const brk = (red: Side, blue: Side) => {
      const mapped = mapFightTimelineSample({
        state: "in",
        status_name: "STATUS_END_OF_ROUND",
        period: 1,
        display_clock: "-",
        stats: { [RED]: { ssl: 0, ...red }, [BLUE]: { ssl: 0, ...blue } },
        sampled_at: "2026-11-29 22:05:00+00",
      });
      if (!mapped) throw new Error("bad fixture");
      return mapped;
    };
    const base = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 10 }),
      sample(1, "0:20", { ssl: 12 }, { ssl: 12 }),
      // 1st break sample: red's takedown is credited, red 14 over blue 12
      brk({ ssl: 14, tdl: 1 }, { ssl: 12 }),
    ];
    const before = marksOf(base).find((m) => m.id === "red-td-2");
    expect(before).toMatchObject({ side: "up", seconds: 300 });
    // 2nd break sample, same second: blue's late strikes land (12 → 17)
    const after = marksOf([...base, brk({ ssl: 14, tdl: 1 }, { ssl: 17 })]).find((m) => m.id === "red-td-2");
    expect(after).toEqual(before);
  });

  it("sin eventos → sin marcas", () => {
    expect(marksOf([sample(1, "4:00", { ssl: 1 }), sample(1, "3:00", { ssl: 4 })])).toEqual([]);
  });
});

describe("filmClock", () => {
  it("el corte de asalto se lee como el final del que acaba (R1 5:00, no R2 0:00)", () => {
    expect(filmClock(300)).toEqual({ round: 1, clock: "5:00", label: "R1 5:00" });
    expect(filmClock(0)).toEqual({ round: 1, clock: "0:00", label: "R1 0:00" });
    expect(filmClock(130)).toEqual({ round: 1, clock: "2:10", label: "R1 2:10" });
    expect(filmClock(331)).toEqual({ round: 2, clock: "0:31", label: "R2 0:31" });
  });
});

describe("filmAxisMax", () => {
  it("redondea a la veintena de arriba, con suelo de 20", () => {
    expect(filmAxisMax(0)).toBe(20);
    expect(filmAxisMax(18)).toBe(20);
    expect(filmAxisMax(20)).toBe(20);
    expect(filmAxisMax(21)).toBe(40);
  });
});

describe("filmTotals", () => {
  it("las cifras que dicen la etiqueta y la cabecera, por esquina", () => {
    const timeline = buildFightTimeline(SAMPLES, RED, BLUE)!;
    expect(filmTotals(SAMPLES, RED, BLUE, timeline)).toEqual({
      red: { ssl: 18, td: 3, sub: 2, kd: 0, ctrl: 95 },
      blue: { ssl: 16, td: 1, sub: 0, kd: 1, ctrl: 0 },
    });
  });
});

// [pelicula] [reloj] 6-dic-2026 · the owner's picks of directo-2-pelicula.html
// (option 2 without the faint line: the bars per round) and directo-3-reloj.html
// (option 1: the film says what the scoreboard says, the time LEFT, «quedan»).
describe("filmClockLeft: lo que queda del asalto, como la tele y ESPN", () => {
  it("16:03:12Z de la 1105 (period 3 · display_clock 1:48 = 3:12 jugados) → R3 1:48", () => {
    expect(filmClockLeft(600 + 192)).toEqual({ round: 3, clock: "1:48", label: "R3, quedan 1:48" });
  });
  it("el principio y el corte: 0 s → R1 5:00; 300 s → R1 0:00 (el corte es del asalto que acaba)", () => {
    expect(filmClockLeft(0)).toMatchObject({ round: 1, clock: "5:00" });
    expect(filmClockLeft(23)).toMatchObject({ round: 1, clock: "4:37" });
    expect(filmClockLeft(300)).toMatchObject({ round: 1, clock: "0:00" });
    expect(filmClockLeft(301)).toMatchObject({ round: 2, clock: "4:59" });
  });
  it("con la serie real: el reloj de la película = el display_clock de la última muestra", () => {
    for (const end of [3, 13, 20, 35, 39]) {
      const samples = FILM_21254.slice(0, end);
      const t = buildFightTimeline(samples, ANDRUSCA, OSMANLI);
      const last = samples[samples.length - 1];
      expect(filmClockLeft(t!.totalSeconds), `muestra ${end - 1}`).toMatchObject({
        round: last.period,
        clock: last.displayClock,
      });
    }
  });
});

describe("filmClockOn: el reloj de la película en curso = el del marcador (la última muestra de ESPN)", () => {
  // Codex 7-dic, real in fight 12895 (1361, 23-ago 02:48:45Z): the first sample
  // of a round comes with ESPN's clock still at «5:00». On the X axis that is
  // the cut (1200 s), which belongs to the round that ends: the film said
  // «R4, quedan 0:00» while the scoreboard said «Asalto 5 · 5:00».
  it("12895: R4 0:23 → End R4 «-» → R5 5:00 → «R5, quedan 5:00», no «R4, quedan 0:00»", () => {
    const end = mapFightTimelineSample({
      state: "in",
      status_name: "STATUS_END_OF_ROUND",
      period: 4,
      display_clock: "-",
      stats: { [RED]: { ssl: 40 }, [BLUE]: { ssl: 35 } },
      sampled_at: "2026-08-23 02:48:05+00",
    })!;
    const samples = [
      sample(4, "2:59", { ssl: 36 }, { ssl: 30 }),
      sample(4, "0:23", { ssl: 40 }, { ssl: 35 }),
      end,
      sample(5, "5:00", { ssl: 40 }, { ssl: 35 }),
    ];
    // the trap: on the X axis the last sample sits on the cut, R4's end
    const t = buildFightTimeline(samples, RED, BLUE)!;
    expect(filmClockLeft(t.totalSeconds)).toMatchObject({ round: 4, clock: "0:00" });
    const last = samples[samples.length - 1];
    expect(filmClockOn(last)).toEqual({ round: 5, clock: "5:00", label: "R5, quedan 5:00", left: true });
  });
  it("lo de siempre no cambia: R3 1:48 → «R3, quedan 1:48»; descanso «-» → «R2 —»", () => {
    expect(filmClockOn({ period: 3, displayClock: "1:48" })).toEqual({
      round: 3,
      clock: "1:48",
      label: "R3, quedan 1:48",
      left: true,
    });
    expect(filmClockOn({ period: 2, displayClock: "-" })).toEqual({ round: 2, clock: "—", label: "R2", left: false });
  });
  // [b-descanso] (the owner, 7-dic): the break says so, as the scoreboard's «Asalto 1 · Descanso».
  // [e-ko-mitad] (the owner, 7-dic): the KO frozen at «End R2 · 4:15» no longer keeps its clock. Changed on purpose.
  it("b-descanso + e-ko-mitad: «End R1» con «-» → «R1 Descanso»; un KO parado en «End R2 · 4:15» → «Fin del R2»", () => {
    expect(filmClockOn({ period: 1, displayClock: "-", statusName: "STATUS_END_OF_ROUND" })).toEqual({
      round: 1,
      clock: "Descanso",
      label: "R1, descanso",
      left: false,
    });
    // Review 7-dic: only once ESPN has held it (stoppageHeld); a single «End» with time left keeps its clock.
    expect(filmClockOn({ period: 2, displayClock: "4:15", statusName: "STATUS_END_OF_ROUND" })).toEqual({
      round: 2,
      clock: "4:15",
      label: "R2, quedan 4:15",
      left: true,
    });
    expect(filmClockOn({ period: 2, displayClock: "4:15", statusName: "STATUS_END_OF_ROUND" }, null, true)).toEqual({
      round: 2,
      clock: "Fin del R2",
      label: "R2, fin del asalto",
      left: false,
      ended: true,
    });
  });

  // Review 7-dic: the ficha's film did not know the last round and said «R3 Descanso» while the judges decided.
  it("tras el último asalto («End R3» de 3, «-») no es descanso: «R3 —»; IN_PROGRESS «-» en el R2 sí lo es", () => {
    expect(filmClockOn({ period: 3, displayClock: "-", statusName: "STATUS_END_OF_ROUND" }, 3)).toEqual({
      round: 3,
      clock: "—",
      label: "R3",
      left: false,
    });
    expect(filmClockOn({ period: 2, displayClock: "-", statusName: "STATUS_IN_PROGRESS" }, 3)).toMatchObject({
      clock: "Descanso",
      label: "R2, descanso",
    });
  });
});

describe("filmRoundStrikes: las barritas por asalto (sig. y totales de cada esquina)", () => {
  const night = FILM_21254.slice(0, 42);

  // [t6-4] review 8-dic: the mock-up said R2 17/26 · 11/51, R3 6/16 · 14/39. But
  // ESPN dropped Osmanli's R2 burst (+6 sig., +6 total) 4 s INTO the R3 (row 28,
  // «4:56», after two break samples at 31|28 and 31 s with no change after it):
  // the first FILM_LATE_BURST_SECONDS of a round belong to the round before. With
  // it, Osmanli's R2 is 17, as the official record (ACTA_21254: 13 · 17).
  it("la 1105: R1 14/24 · 17/72, R2 18/27 · 17/57, R3 5/15 · 8/33 (la ráfaga del R2 que llegó a 4:56 del R3, en el R2)", () => {
    expect(filmRoundStrikes(night, ANDRUSCA, OSMANLI)).toEqual([
      { round: 1, red: { ssl: 14, tsl: 24 }, blue: { ssl: 17, tsl: 72 } },
      { round: 2, red: { ssl: 18, tsl: 27 }, blue: { ssl: 17, tsl: 57 } },
      { round: 3, red: { ssl: 5, tsl: 15 }, blue: { ssl: 8, tsl: 33 } },
    ]);
  });

  it("los primeros segundos de un asalto son del anterior: a 4:56 del R3, el R2 ya trae la ráfaga y el R3 va a 0", () => {
    const at = filmRoundStrikes(FILM_21254.slice(0, 28), ANDRUSCA, OSMANLI);
    expect(at.map((r) => r.round)).toEqual([1, 2, 3]);
    expect(at[1]).toEqual({ round: 2, red: { ssl: 18, tsl: 27 }, blue: { ssl: 17, tsl: 57 } });
    expect(at[2]).toEqual({ round: 3, red: { ssl: 0, tsl: 0 }, blue: { ssl: 0, tsl: 0 } });
  });

  it("pasados esos segundos, ya es del asalto nuevo; y la muestra 'post' de un KO al empezar un asalto se queda en su asalto", () => {
    const later = [sample(1, "-", { ssl: 10 }, { ssl: 5 }), sample(2, "4:45", { ssl: 13 }, { ssl: 5 })];
    expect(filmRoundStrikes(later, RED, BLUE)[1]).toEqual({ round: 2, red: { ssl: 3, tsl: null }, blue: { ssl: 0, tsl: null } });
    const ko = [sample(1, "-", { ssl: 10 }, { ssl: 5 }), sample(2, "4:55", { ssl: 14 }, { ssl: 5 }, "post")];
    expect(filmRoundStrikes(ko, RED, BLUE)[1]).toEqual({ round: 2, red: { ssl: 4, tsl: null }, blue: { ssl: 0, tsl: null } });
  });

  it("suman lo mismo que la cifra grande de la película (37 | 42)", () => {
    const rounds = filmRoundStrikes(night, ANDRUSCA, OSMANLI);
    const t = buildFightTimeline(night, ANDRUSCA, OSMANLI)!;
    expect(rounds.reduce((s, r) => s + r.red.ssl, 0)).toBe(t.red.final);
    expect(rounds.reduce((s, r) => s + r.blue.ssl, 0)).toBe(t.blue.final);
  });

  it("en directo solo salen los asaltos empezados: en el descanso del R1, una fila; a 1:48 del R3, tres", () => {
    expect(filmRoundStrikes(FILM_21254.slice(0, 12), ANDRUSCA, OSMANLI)).toEqual([
      { round: 1, red: { ssl: 14, tsl: 24 }, blue: { ssl: 17, tsl: 72 } },
    ]);
    const at = filmRoundStrikes(FILM_21254.slice(0, 35), ANDRUSCA, OSMANLI);
    expect(at.map((r) => r.round)).toEqual([1, 2, 3]);
    expect(at[2]).toEqual({ round: 3, red: { ssl: 3, tsl: 6 }, blue: { ssl: 5, tsl: 19 } });
  });

  // [pelicula] fix 6-dic (revisión): the bars stop at ESPN's FIRST 'post' sample. A later
  // re-count (21254: 18:18Z, two hours after, 37|42 → 34|41) is not news of any round, and
  // dumped on the last one it gave R3 3/10 · 13/37 (and 18724, R3 «0/17» for Luna, who
  // landed 60 live). The mock-up and directo.md leave it out: «llegó dos horas después y no se usa».
  it("la corrección de ESPN horas después NO entra: se corta en la primera muestra 'post' (como la maqueta)", () => {
    expect(filmRoundStrikes(FILM_21254, ANDRUSCA, OSMANLI)).toEqual(filmRoundStrikes(night, ANDRUSCA, OSMANLI));
    expect(filmRoundStrikes(FILM_21254, ANDRUSCA, OSMANLI)[2]).toEqual({
      round: 3,
      red: { ssl: 5, tsl: 15 },
      blue: { ssl: 8, tsl: 33 },
    });
    // the first 'post' counts (it may bring the last burst of the round); what follows does not
    const tail = [
      sample(1, "1:00", { ssl: 10 }, { ssl: 4 }),
      sample(1, "5:00", { ssl: 12 }, { ssl: 5 }, "post"),
      sample(1, "5:00", { ssl: 3 }, { ssl: 1 }, "post"),
    ];
    expect(filmRoundStrikes(tail, RED, BLUE)).toEqual([{ round: 1, red: { ssl: 12, tsl: null }, blue: { ssl: 5, tsl: null } }]);
  });

  it("una corrección a la baja dentro del combate nunca da negativo", () => {
    // a correction that goes below the previous round's cut: 0, not −n
    const down = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 2 }),
      sample(1, "-", { ssl: 12 }, { ssl: 3 }),
      sample(2, "4:00", { ssl: 11 }, { ssl: 4 }),
    ];
    expect(filmRoundStrikes(down, RED, BLUE)[1].red.ssl).toBe(0);
  });

  it("sin golpes totales de ESPN: tsl null (la barra es solo la de significativos)", () => {
    const rounds = filmRoundStrikes(
      [sample(1, "4:00", { ssl: 2 }, { ssl: 1 }), sample(1, "3:00", { ssl: 5 }, { ssl: 3 })],
      RED,
      BLUE,
    );
    expect(rounds).toEqual([{ round: 1, red: { ssl: 5, tsl: null }, blue: { ssl: 3, tsl: null } }]);
  });

  // [pelicula] fix 6-dic (revisión): ESPN sometimes sends totals equal to the significant ones
  // (18724 of the 1100: 22/22, 74/74…). That is no total count: the bars would say «22/22» and
  // the legend a light bar that never shows. Equal in every round of both corners → no totals.
  it("totales iguales a los significativos en todo el combate: se tratan como «sin totales» (tsl null)", () => {
    const same = [
      sample(1, "4:00", { ssl: 2, tsl: 2 }, { ssl: 1, tsl: 1 }),
      sample(1, "-", { ssl: 22, tsl: 22 }, { ssl: 13, tsl: 13 }),
      sample(2, "3:00", { ssl: 30, tsl: 30 }, { ssl: 20, tsl: 20 }),
    ];
    expect(filmRoundStrikes(same, RED, BLUE)).toEqual([
      { round: 1, red: { ssl: 22, tsl: null }, blue: { ssl: 13, tsl: null } },
      { round: 2, red: { ssl: 8, tsl: null }, blue: { ssl: 7, tsl: null } },
    ]);
    // one real total anywhere keeps them all
    const one = [...same.slice(0, 2), sample(2, "3:00", { ssl: 30, tsl: 31 }, { ssl: 20, tsl: 20 })];
    expect(filmRoundStrikes(one, RED, BLUE)[1]).toEqual({ round: 2, red: { ssl: 8, tsl: 9 }, blue: { ssl: 7, tsl: 7 } });
  });

  it("una esquina sin id: ceros y sin totales, la otra entera", () => {
    const rounds = filmRoundStrikes(night, null, OSMANLI);
    expect(rounds[0]).toEqual({ round: 1, red: { ssl: 0, tsl: null }, blue: { ssl: 17, tsl: 72 } });
  });

  it("sin muestras: ninguna fila", () => {
    expect(filmRoundStrikes([], RED, BLUE)).toEqual([]);
  });
});

// [t6-4] Mejora 3: who did more in each closed round needs takedowns and control
// per round too. ESPN's `tdl` and `ctrl` are cumulative; they are cut with the
// same round cut as filmRoundStrikes (the film's own X axis, the break sample
// closing its round, the series stopping at the first 'post').
describe("filmRoundTakedowns y filmRoundControl: derribos y control de cada asalto", () => {
  const night = [
    sample(1, "4:00", { ssl: 2, tdl: 0, ctrl: 0 }, { ssl: 1, tdl: 1, ctrl: 20 }),
    sample(1, "-", { ssl: 10, tdl: 1, ctrl: 15 }, { ssl: 4, tdl: 1, ctrl: 45 }),
    sample(2, "3:00", { ssl: 14, tdl: 1, ctrl: 15 }, { ssl: 9, tdl: 2, ctrl: 70 }),
    sample(2, "-", { ssl: 20, tdl: 1, ctrl: 15 }, { ssl: 20, tdl: 3, ctrl: 105 }),
    sample(3, "1:00", { ssl: 30, tdl: 2, ctrl: 50 }, { ssl: 22, tdl: 3, ctrl: 105 }),
    sample(3, "5:00", { ssl: 31, tdl: 2, ctrl: 60 }, { ssl: 23, tdl: 3, ctrl: 105 }, "post"),
    // ESPN's re-count hours later: never counted
    sample(3, "5:00", { ssl: 31, tdl: 9, ctrl: 999 }, { ssl: 23, tdl: 9, ctrl: 999 }, "post"),
  ];

  it("derribos de cada asalto a partir del acumulado", () => {
    expect(filmRoundTakedowns(night, RED, 3)).toEqual([1, 0, 1]);
    expect(filmRoundTakedowns(night, BLUE, 3)).toEqual([1, 2, 0]);
  });

  it("segundos de control de cada asalto a partir del acumulado", () => {
    expect(filmRoundControl(night, RED, 3)).toEqual([15, 0, 45]);
    expect(filmRoundControl(night, BLUE, 3)).toEqual([45, 60, 0]);
  });

  it("un asalto sin muestra propia arrastra el anterior (0), y una corrección a la baja nunca da negativo", () => {
    expect(filmRoundTakedowns(night.slice(0, 2), RED, 3)).toEqual([1, 0, 0]);
    const down = [sample(1, "-", { tdl: 2, ctrl: 40 }), sample(2, "4:00", { tdl: 1, ctrl: 30 })];
    expect(filmRoundTakedowns(down, RED, 2)).toEqual([2, 0]);
    expect(filmRoundControl(down, RED, 2)).toEqual([40, 0]);
  });

  it("mismo corte que las barras: lo que sube en los primeros segundos de un asalto es del anterior", () => {
    const late = [
      sample(1, "-", { tdl: 1, ctrl: 40 }, { tdl: 0, ctrl: 0 }),
      sample(2, "4:56", { tdl: 2, ctrl: 50 }, { tdl: 0, ctrl: 0 }), // R1's late figures
      sample(2, "3:00", { tdl: 3, ctrl: 90 }, { tdl: 0, ctrl: 0 }),
    ];
    expect(filmRoundTakedowns(late, RED, 2)).toEqual([2, 1]);
    expect(filmRoundControl(late, RED, 2)).toEqual([50, 40]);
  });

  it("sin id o sin muestras: ceros", () => {
    expect(filmRoundTakedowns(night, null, 2)).toEqual([0, 0]);
    expect(filmRoundControl([], RED, 2)).toEqual([0, 0]);
  });
});

// ── Review (Codex, 8-dic) ───────────────────────────────────────────────────
describe("[review 8-dic] el corte de los 10 s solo con el reloj de la propia muestra", () => {
  const withStatus = (
    period: number,
    clock: string | null,
    red: Side,
    blue: Side,
    status: string,
    state: "in" | "post" = "in",
  ): FightTimelineSample => {
    const mapped = mapFightTimelineSample({
      state,
      status_name: status,
      period,
      display_clock: clock,
      stats: { [RED]: { ssl: 0, ...red }, [BLUE]: { ssl: 0, ...blue } },
      sampled_at: "2026-11-29 22:00:00+00",
    });
    if (!mapped) throw new Error("bad fixture");
    return mapped;
  };

  it("hallazgo 3: una muestra SIN reloj tras otra del R2 a 4:56 es del R2 (no hereda el traslado al R1)", () => {
    const night = [
      withStatus(1, "-", { ssl: 10 }, { ssl: 5 }, "STATUS_END_OF_ROUND"),
      sample(2, "4:56", { ssl: 12 }, { ssl: 5 }), // R1's late burst: R1
      sample(2, "", { ssl: 20 }, { ssl: 9 }), // no clock of its own: its period, the R2
    ];
    expect(filmRoundStrikes(night, RED, BLUE)).toEqual([
      { round: 1, red: { ssl: 12, tsl: null }, blue: { ssl: 5, tsl: null } },
      { round: 2, red: { ssl: 8, tsl: null }, blue: { ssl: 4, tsl: null } },
    ]);
  });

  it("hallazgo 4: KO a los 5 s del R2: los golpes de la finalización son del R2 en cuanto ESPN la confirma ('post')", () => {
    const night = [
      withStatus(1, "-", { ssl: 10 }, { ssl: 5 }, "STATUS_END_OF_ROUND"),
      sample(2, "4:55", { ssl: 14 }, { ssl: 5 }), // the KO's strikes
      withStatus(2, "4:55", { ssl: 14 }, { ssl: 5 }, "STATUS_END_OF_ROUND"),
      withStatus(2, "0:05", { ssl: 14 }, { ssl: 5 }, "STATUS_FINAL", "post"),
    ];
    expect(filmRoundStrikes(night, RED, BLUE)).toEqual([
      { round: 1, red: { ssl: 10, tsl: null }, blue: { ssl: 5, tsl: null } },
      { round: 2, red: { ssl: 4, tsl: null }, blue: { ssl: 0, tsl: null } },
    ]);
    // before ESPN confirms it, those seconds may still be the R1's late burst
    expect(filmRoundStrikes(night.slice(0, 2), RED, BLUE)[0].red.ssl).toBe(14);
  });

  it("hallazgo 2: un derribo o un control que ESPN no mandó es desconocido (null), no un cero", () => {
    const night = [
      withStatus(1, "-", { ssl: 10 }, { ssl: 10, tdl: 1, ctrl: 30 }, "STATUS_END_OF_ROUND"),
      sample(2, "3:00", { ssl: 12, tdl: 0, ctrl: 0 }, { ssl: 11, tdl: 1, ctrl: 30 }),
    ];
    expect(filmRoundTakedowns(night, RED, 2)).toEqual([null, null]);
    expect(filmRoundTakedowns(night, BLUE, 2)).toEqual([1, 0]);
    expect(filmRoundControl(night, RED, 2)).toEqual([null, null]);
  });
});
