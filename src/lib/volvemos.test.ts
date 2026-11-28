import { describe, expect, it } from "vitest";

import { cuentaAtras, volvemos } from "@/lib/volvemos";

// Footer 3 «Volvemos el sábado» (remodelación s22) and the header countdown.
// Cases from final/cabecera-pie/notas.md: the headline says the REAL date when
// «el sábado» could be read as the next one.

const at = (iso: string) => Date.parse(iso);
// Saturday 5 dec 2026, prelims 16:00 in Madrid (15:00Z).
const VELADA = at("2026-12-05T15:00:00Z");

describe("volvemos", () => {
  it("7 days or more ahead → «Volvemos el sábado 5 de diciembre»", () => {
    expect(volvemos(VELADA, at("2026-11-27T11:00:00Z"))).toEqual({
      lead: "Volvemos el sábado",
      strong: "5 de diciembre",
    });
  });

  it("2 to 6 days ahead → «Volvemos el sábado a las 16:00»", () => {
    expect(volvemos(VELADA, at("2026-12-01T10:00:00Z"))).toEqual({ lead: "Volvemos el sábado a las", strong: "16:00" });
  });

  it("the day before → «Volvemos mañana a las 16:00»", () => {
    expect(volvemos(VELADA, at("2026-12-04T22:30:00Z"))).toEqual({ lead: "Volvemos mañana a las", strong: "16:00" });
  });

  it("the same day (Madrid) → «Volvemos hoy a las 16:00»", () => {
    expect(volvemos(VELADA, at("2026-12-05T08:00:00Z"))).toEqual({ lead: "Volvemos hoy a las", strong: "16:00" });
  });

  it("a Sunday card says «el domingo»", () => {
    const domingo = at("2026-12-13T01:00:00Z"); // 02:00 Madrid, Sunday 13
    expect(volvemos(domingo, at("2026-12-09T12:00:00Z")).lead).toBe("Volvemos el domingo a las");
  });

  it("the Madrid day decides, not the UTC one (23:30Z on Friday is already Saturday in Madrid)", () => {
    expect(volvemos(VELADA, at("2026-12-04T23:30:00Z")).lead).toBe("Volvemos hoy a las");
  });

  it("no card announced → «Volvemos pronto»", () => {
    expect(volvemos(null, at("2026-12-07T10:00:00Z"))).toEqual({ lead: "Volvemos", strong: "pronto" });
  });
});

describe("cuentaAtras", () => {
  it("splits the time left into days, hours and minutes", () => {
    expect(cuentaAtras(VELADA, at("2026-11-27T11:00:00Z"))).toEqual({ days: 8, hours: 4, minutes: 0 });
  });

  it("never goes negative once the time has passed", () => {
    expect(cuentaAtras(VELADA, at("2026-12-05T16:00:00Z"))).toEqual({ days: 0, hours: 0, minutes: 0 });
  });
});
