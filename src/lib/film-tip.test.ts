import { describe, expect, it } from "vitest";

import {
  buildFilmTipStops,
  filmTipText,
  nearestFilmStop,
  pointerToSeconds,
  stepFilmStop,
  type FilmTipStop,
} from "@/lib/film-tip";

// d-5 · the film's label (final/pelea.html, #pel-tip): the fight minute and
// each corner's strikes at the point under the pointer, the finger or the
// keyboard.

const label = (s: number) => `t${s}`;

describe("buildFilmTipStops: one stop per second that either corner drew", () => {
  it("joins both corners on the same seconds", () => {
    const stops = buildFilmTipStops(
      [
        { seconds: 0, value: 0 },
        { seconds: 60, value: 4 },
      ],
      [
        { seconds: 0, value: 0 },
        { seconds: 60, value: 9 },
      ],
      label,
    );
    expect(stops).toEqual([
      { seconds: 0, label: "t0", red: 0, blue: 0 },
      { seconds: 60, label: "t60", red: 4, blue: 9 },
    ]);
  });

  it("a corner with no point yet reads «no data» (null), never a made-up 0", () => {
    const stops = buildFilmTipStops(
      [{ seconds: 20, value: 2 }],
      [
        { seconds: 0, value: 1 },
        { seconds: 40, value: 3 },
      ],
      label,
    );
    expect(stops.map((s) => [s.seconds, s.red, s.blue])).toEqual([
      [0, null, 1],
      [20, 2, 1],
      [40, 2, 3],
    ]);
  });

  it("two points on the same second (a knockdown, the closing sample): the LAST one counts", () => {
    const stops = buildFilmTipStops(
      [
        { seconds: 300, value: 11 },
        { seconds: 300, value: 12 },
      ],
      [{ seconds: 300, value: 26 }],
      label,
    );
    expect(stops).toEqual([{ seconds: 300, label: "t300", red: 12, blue: 26 }]);
  });

  it("a corner without a series (no fighter id) stays null all along", () => {
    const stops = buildFilmTipStops([], [{ seconds: 0, value: 0 }, { seconds: 30, value: 5 }], label);
    expect(stops.map((s) => s.red)).toEqual([null, null]);
  });

  it("no data at all: no stops", () => {
    expect(buildFilmTipStops([], [], label)).toEqual([]);
  });
});

const STOPS: FilmTipStop[] = [
  { seconds: 0, label: "R1 · 0:00", red: 0, blue: 0 },
  { seconds: 120, label: "R1 · 2:00", red: 5, blue: 8 },
  // The break: every break sample sits on period·300.
  { seconds: 300, label: "R1 · 5:00", red: 11, blue: 26 },
  { seconds: 320, label: "R2 · 0:20", red: 11, blue: 27 },
  { seconds: 598, label: "R2 · 4:58", red: 23, blue: 48 },
];

describe("nearestFilmStop: the stop closest to a second of the fight", () => {
  it("at the very start, and before it, the first stop", () => {
    expect(nearestFilmStop(STOPS, 0)).toBe(0);
    expect(nearestFilmStop(STOPS, -40)).toBe(0);
  });

  it("at the end, and past it, the last stop", () => {
    expect(nearestFilmStop(STOPS, 598)).toBe(4);
    expect(nearestFilmStop(STOPS, 9999)).toBe(4);
  });

  it("between rounds: just after the bell it is still the end of R1", () => {
    expect(STOPS[nearestFilmStop(STOPS, 305)].label).toBe("R1 · 5:00");
    expect(STOPS[nearestFilmStop(STOPS, 311)].label).toBe("R2 · 0:20");
  });

  it("a tie goes to the earlier stop (what already happened)", () => {
    expect(nearestFilmStop(STOPS, 310)).toBe(2);
    expect(nearestFilmStop(STOPS, 60)).toBe(0);
  });

  it("in the middle, the closest one", () => {
    expect(nearestFilmStop(STOPS, 100)).toBe(1);
    expect(nearestFilmStop(STOPS, 500)).toBe(4);
  });

  it("without data, -1; a single stop is always that one", () => {
    expect(nearestFilmStop([], 100)).toBe(-1);
    expect(nearestFilmStop([STOPS[2]], 0)).toBe(0);
  });

  it("a NaN second (a pointer off the chart) never picks a stop at random: -1", () => {
    expect(nearestFilmStop(STOPS, Number.NaN)).toBe(-1);
  });
});

describe("pointerToSeconds: a pointer on the canvas, as a second of the fight", () => {
  // FULL layout: 760 wide, 44 left, 700 of plot.
  const geom = { width: 760, padLeft: 44, plotWidth: 700, totalSeconds: 598 };

  it("the plot's left edge is 0 and its right edge the whole fight", () => {
    expect(pointerToSeconds(44 / 760, geom)).toBe(0);
    expect(pointerToSeconds(744 / 760, geom)).toBeCloseTo(598);
  });

  it("over the axis labels or past the end, clamped to the fight", () => {
    expect(pointerToSeconds(0, geom)).toBe(0);
    expect(pointerToSeconds(1, geom)).toBe(598);
  });

  it("a degenerate canvas does not divide by zero", () => {
    expect(pointerToSeconds(0.5, { ...geom, plotWidth: 0 })).toBe(0);
  });
});

describe("stepFilmStop: the keyboard walks the stops", () => {
  it("arrows move one stop, without running off either end", () => {
    expect(stepFilmStop(2, "ArrowRight", 5)).toBe(3);
    expect(stepFilmStop(2, "ArrowLeft", 5)).toBe(1);
    expect(stepFilmStop(4, "ArrowRight", 5)).toBe(4);
    expect(stepFilmStop(0, "ArrowLeft", 5)).toBe(0);
  });

  it("Home and End jump to the start and the final result", () => {
    expect(stepFilmStop(2, "Home", 5)).toBe(0);
    expect(stepFilmStop(2, "End", 5)).toBe(4);
  });

  it("from nothing selected, any arrow starts at the final result", () => {
    expect(stepFilmStop(null, "ArrowLeft", 5)).toBe(4);
  });

  it("another key is not ours (null); without stops, nothing", () => {
    expect(stepFilmStop(2, "Tab", 5)).toBeNull();
    expect(stepFilmStop(null, "ArrowRight", 0)).toBeNull();
  });
});

describe("filmTipText: what the label says (and what a screen reader hears)", () => {
  it("minute, then red and blue with their strikes", () => {
    expect(filmTipText(STOPS[2], "Prochazka", "Stirling")).toEqual({
      when: "R1 · 5:00",
      who: "Prochazka 11 · Stirling 26",
      spoken: "R1 · 5:00: Prochazka 11 golpes, Stirling 26 golpes.",
    });
  });

  it("a corner with no data says so with a dash, never 0", () => {
    const stop = { seconds: 0, label: "R1 · 0:00", red: null, blue: 3 };
    expect(filmTipText(stop, "A", "B")).toEqual({
      when: "R1 · 0:00",
      who: "A — · B 3",
      spoken: "R1 · 0:00: A sin datos, B 3 golpes.",
    });
  });

  // d-14 (Codex, 3-dic): the keyboard and the screen reader hear the marks of the sample too.
  it("with events: a third line for the label and the events after the strikes, in what is read aloud", () => {
    const stop = { seconds: 70, label: "R1 · 1:10", red: 8, blue: 5, events: ["Derribo de Sousa", "Caída (KD) de Miranda"] };
    expect(filmTipText(stop, "Sousa", "Miranda")).toEqual({
      when: "R1 · 1:10",
      who: "Sousa 8 · Miranda 5",
      events: "Derribo de Sousa · Caída (KD) de Miranda",
      spoken: "R1 · 1:10: Sousa 8 golpes, Miranda 5 golpes. Derribo de Sousa; Caída (KD) de Miranda.",
    });
  });

  it("no events (or only blanks): exactly what d-5 said, no events key", () => {
    for (const events of [undefined, [], ["  "]]) {
      const out = filmTipText({ seconds: 10, label: "R1 · 0:10", red: 1, blue: 0, events }, "A", "B");
      expect(out).not.toHaveProperty("events");
      expect(out.spoken).toBe("R1 · 0:10: A 1 golpe, B 0 golpes.");
    }
  });

  it("one strike is singular", () => {
    const stop = { seconds: 10, label: "R1 · 0:10", red: 1, blue: 0 };
    expect(filmTipText(stop, "A", "B").spoken).toBe("R1 · 0:10: A 1 golpe, B 0 golpes.");
  });
});
