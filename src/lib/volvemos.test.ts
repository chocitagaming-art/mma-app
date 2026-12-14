import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { cuentaCorta } from "@/lib/cuenta-atras";
import { cuentaAtras, faltan, horasDeLaVelada, volvemos } from "@/lib/volvemos";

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

describe("horasDeLaVelada (the footer's sentence)", () => {
  const at = (iso: string) => Date.parse(iso);
  it("preliminares y estelar, en hora de España", () => {
    expect(horasDeLaVelada(at("2027-01-16T22:00:00Z"), at("2027-01-17T01:00:00Z"), "Dallas")).toBe(
      "Preliminares de UFC Dallas a las 23:00 y estelar a las 02:00",
    );
  });
  it("la misma hora no se dice dos veces", () => {
    const t = at("2027-01-17T01:00:00Z");
    expect(horasDeLaVelada(t, t, "Dallas")).toBe("La velada de UFC Dallas, a las 02:00");
    expect(horasDeLaVelada(t, t, null)).toBe("La velada, a las 02:00");
  });
  it("sin hora de la estelar, solo las preliminares", () => {
    expect(horasDeLaVelada(at("2027-01-16T22:00:00Z"), NaN, null)).toBe("Preliminares a las 23:00");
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

// glob-11: the menu's badge said «0d 21h» on the eve.
describe("cuentaCorta (the menu's badge)", () => {
  const said = (from: string) => cuentaCorta(VELADA, at(from)).flat().join("");

  it("with days left: days and hours, the hours with two digits", () => {
    expect(said("2026-11-27T11:00:00Z")).toBe("8d04h");
    expect(said("2026-12-04T15:00:00Z")).toBe("1d00h");
  });

  it("the last day: only the hours, never «0d» nor «05h»", () => {
    expect(said("2026-12-04T18:00:00Z")).toBe("21h");
    expect(said("2026-12-05T10:00:00Z")).toBe("5h");
  });

  it("the last hour: the minutes", () => {
    expect(said("2026-12-05T14:15:00Z")).toBe("45m");
  });
});

// [v-3] The footer said «Faltan 0 días y 5 horas» on the day of the card. Like
// «La sala» of d-20 (never «00 días»), a zero unit is not said.
describe("faltan (the footer's sentence)", () => {
  const left = (days: number, hours: number, minutes = 0) => ({ days, hours, minutes });

  it("days and hours → «Faltan 2 días y 5 horas.»", () => {
    expect(faltan(left(2, 5))).toBe("Faltan 2 días y 5 horas.");
    expect(faltan(left(1, 1))).toBe("Faltan 1 día y 1 hora.");
  });

  it("0 days → only the hours: «Faltan 5 horas.», «Falta 1 hora.»", () => {
    expect(faltan(left(0, 5, 30))).toBe("Faltan 5 horas.");
    expect(faltan(left(0, 1))).toBe("Falta 1 hora.");
  });

  it("0 hours → only the days: «Faltan 3 días.», «Falta 1 día.»", () => {
    expect(faltan(left(3, 0, 12))).toBe("Faltan 3 días.");
    expect(faltan(left(1, 0))).toBe("Falta 1 día.");
  });

  it("0 days and 0 hours → «Falta menos de una hora.»", () => {
    expect(faltan(left(0, 0, 40))).toBe("Falta menos de una hora.");
  });

  it("nothing left → nothing (never «Falta menos de una hora» for a time already reached)", () => {
    expect(faltan(left(0, 0, 0))).toBeNull();
  });

  it("the footer uses it: it no longer builds «Faltan N días y N horas» by hand", () => {
    const fuente = readFileSync(fileURLToPath(new URL("../components/footer-show.tsx", import.meta.url)), "utf8");
    expect(fuente).not.toMatch(/Faltan \$\{left\.days\}/);
    expect(fuente).toMatch(/faltan\(left\)/);
  });
});
