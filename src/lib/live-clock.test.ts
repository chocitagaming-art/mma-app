import { describe, expect, it } from "vitest";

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

  it("un «-» suelto en mitad del asalto no es descanso: no hay reloj", () => {
    expect(liveClock(1, "-", "STATUS_IN_PROGRESS_2")).toEqual({ round: 1, left: null, rest: false });
    expect(liveClock(1, null, null)).toEqual({ round: 1, left: null, rest: false });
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
    expect(liveClockLine(liveClock(1, "-", "STATUS_IN_PROGRESS_2"))).toBe("Asalto 1");
    expect(liveClockLine(liveClock(null, "1:48", null))).toBe("Quedan 1:48");
    expect(liveClockLine(liveClock(null, "-", "STATUS_END_OF_ROUND"))).toBe("Descanso");
    expect(liveClockLine(liveClock(null, null, null))).toBeNull();
  });
});
