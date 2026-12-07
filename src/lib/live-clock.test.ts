import { describe, expect, it } from "vitest";

import { ESPN_21253 } from "@/lib/__fixtures__/espn-ultimo-asalto";
import { liveClock, liveClockLine } from "@/lib/live-clock";

// [b-descanso] + [b-quedan-filas] (the owner, 7-dic): ONE function says ESPN's
// clock for the scoreboard, the film and the card's rows.
describe("liveClock", () => {
  it("un reloj que corre es lo que QUEDA", () => {
    expect(liveClock(2, "3:01", "STATUS_IN_PROGRESS_2")).toEqual({ round: 2, left: "3:01", rest: false });
  });

  it("el descanso: «End R1» con el reloj «-» (o 0:01)", () => {
    expect(liveClock(1, "-", "STATUS_END_OF_ROUND")).toEqual({ round: 1, left: null, rest: true });
    expect(liveClock(2, "0:01", "STATUS_END_OF_ROUND")).toEqual({ round: 2, left: null, rest: true });
  });

  // Review 7-dic: ESPN may open (or spend) the break with IN_PROGRESS and «-». Measured: 23
  // samples, always right after ≤ 1:00 of the same round, never mid-round. Changed on purpose:
  // this test said such a «-» was no break.
  it("IN_PROGRESS con «-» también es el descanso (21253: todo su descanso del R1 fue así)", () => {
    expect(liveClock(1, "-", "STATUS_IN_PROGRESS_2")).toEqual({ round: 1, left: null, rest: true });
    expect(liveClock(1, "-", "STATUS_IN_PROGRESS")).toEqual({ round: 1, left: null, rest: true });
    const lines = ESPN_21253.map((s) => liveClockLine(liveClock(s.period, s.displayClock, s.statusName, 3)));
    expect(lines[ESPN_21253.findIndex((s) => s.sampledAt.includes("15:25:31"))]).toBe("Asalto 1 · Descanso");
    expect(lines).not.toContain("Asalto 1");
    expect(lines).not.toContain("Asalto 2");
  });

  it("sin reloj y sin campana: no hay descanso", () => {
    expect(liveClock(1, null, "STATUS_IN_PROGRESS_2")).toEqual({ round: 1, left: null, rest: false });
    expect(liveClock(1, null, null)).toEqual({ round: 1, left: null, rest: false });
    expect(liveClock(3, "-", "STATUS_END_OF_FIGHT")).toEqual({ round: 3, left: null, rest: false });
  });

  // Review 7-dic: after the LAST round there is no break (the judges): the film of /fights said «R3 Descanso».
  it("tras el ÚLTIMO asalto no hay descanso: «End R3» de 3 con «-» es solo «Asalto 3»", () => {
    expect(liveClock(3, "-", "STATUS_END_OF_ROUND", 3)).toEqual({ round: 3, left: null, rest: false });
    expect(liveClock(3, "-", "STATUS_IN_PROGRESS", 3)).toEqual({ round: 3, left: null, rest: false });
    expect(liveClock(5, "0:01", "STATUS_END_OF_ROUND", 5)).toEqual({ round: 5, left: null, rest: false });
    expect(liveClock(2, "-", "STATUS_END_OF_ROUND", 3)).toEqual({ round: 2, left: null, rest: true });
    expect(liveClockLine(liveClock(3, "-", "STATUS_END_OF_ROUND", 3))).toBe("Asalto 3");
  });

  it("KO con ESPN parado en «End R2 · 4:15» (21249): no es descanso, es el reloj que dejó", () => {
    expect(liveClock(2, "4:15", "STATUS_END_OF_ROUND")).toEqual({ round: 2, left: "4:15", rest: false });
  });

  it("sin asalto", () => {
    expect(liveClock(null, "1:48", null)).toEqual({ round: null, left: "1:48", rest: false });
  });
});

describe("liveClockLine", () => {
  it("«Asalto 2 · quedan 3:01» (el «Asalto 2 · 1:59» de las filas pasa a decir lo que queda)", () => {
    expect(liveClockLine(liveClock(2, "3:01", "STATUS_IN_PROGRESS_2"))).toBe("Asalto 2 · quedan 3:01");
  });

  it("«Asalto 1 · Descanso», nunca «Asalto 1 · -»", () => {
    expect(liveClockLine(liveClock(1, "-", "STATUS_END_OF_ROUND"))).toBe("Asalto 1 · Descanso");
  });

  it("sin reloj: solo el asalto; sin nada: null", () => {
    expect(liveClockLine(liveClock(1, null, "STATUS_IN_PROGRESS_2"))).toBe("Asalto 1");
    expect(liveClockLine(liveClock(null, "1:48", null))).toBe("Quedan 1:48");
    expect(liveClockLine(liveClock(null, "-", "STATUS_END_OF_ROUND"))).toBe("Descanso");
    expect(liveClockLine(liveClock(null, null, null))).toBeNull();
  });
});
