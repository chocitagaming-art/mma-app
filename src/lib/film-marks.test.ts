import { describe, expect, it } from "vitest";

import {
  buildFightTimeline,
  mapFightTimelineSample,
  type FightTimelineSample,
} from "@/lib/fight-timeline";
import {
  filmAxisMax,
  filmClock,
  filmMarks,
  filmTotals,
} from "@/lib/film-marks";

// B6 (tanda 6b): the marks of «La película» on /en-vivo. They live in lib, not
// in the .tsx, because vitest runs in node and React keys never reach the
// markup: «ids estables» can only be checked here (critica-plan-t6 P2-14).

const RED = 201;
const BLUE = 202;

type Side = { ssl?: number; kd?: number; tdl?: number; sub?: number; ctrl?: number };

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
