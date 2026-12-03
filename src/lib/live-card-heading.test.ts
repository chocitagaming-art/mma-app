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
  it("with something decided: «Resultados · N de M»", () => {
    expect(cardHeading({ state: "entre", resolved: 3, total: 12 })).toEqual({ title: "Resultados", count: "3 de 12" });
  });
});
