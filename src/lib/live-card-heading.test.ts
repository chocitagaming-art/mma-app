import { describe, expect, it } from "vitest";

import { cardHeading, combatesLabel } from "@/lib/live-card-heading";

describe("combatesLabel", () => {
  it("singular with one, plural otherwise", () => {
    expect(combatesLabel(1)).toBe("1 combate");
    expect(combatesLabel(12)).toBe("12 combates");
    expect(combatesLabel(0)).toBe("0 combates");
  });
});

describe("cardHeading: the card's Rótulo on /en-vivo", () => {
  it("previa: «Cartelera · N combates», in the singular with one fight", () => {
    expect(cardHeading({ state: "previa", resolved: 0, total: 12 })).toEqual({ title: "Cartelera", count: "12 combates" });
    expect(cardHeading({ state: "previa", resolved: 0, total: 1 })).toEqual({ title: "Cartelera", count: "1 combate" });
  });
  it("the night has begun (first fight on or sealing) → «Resultados · 0 de M», no longer «Cartelera»", () => {
    for (const state of ["combate", "sellando", "entre", "terminado"] as const) {
      expect(cardHeading({ state, resolved: 0, total: 12 }), state).toEqual({ title: "Resultados", count: "0 de 12" });
    }
    expect(cardHeading({ state: "sin", resolved: 0, total: 0 })).toEqual({ title: "Cartelera", count: "0 combates" });
  });
  it("with something decided: «Resultados · N de M»", () => {
    expect(cardHeading({ state: "entre", resolved: 3, total: 12 })).toEqual({ title: "Resultados", count: "3 de 12" });
  });
});
