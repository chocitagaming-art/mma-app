import { describe, expect, it } from "vitest";

import { datosDeFranja, etiquetaFranja } from "@/lib/franja-velada";
import { volvemos } from "@/lib/volvemos";

// Header strip and footer of the remodel (s22): what /api/live/now hands them.
// Cases from the adversarial review of 28-nov (findings 1 and 2).

const candidato = {
  eventDate: "2026-12-05",
  startTime: "2026-12-05 18:00:00+00",
  prelimsTime: "2026-12-05 15:00:00+00",
  earlyPrelimsTime: null,
  location: "The Venue, Riyadh, Saudi Arabia",
  mainEventFinished: false,
};
const at = (iso: string) => new Date(iso);

describe("etiquetaFranja", () => {
  it("live → «En directo»", () => {
    expect(etiquetaFranja(true, 0)).toBe("En directo");
  });

  it("phase pre but TOMORROW (the eve, 18:00) → «Mañana hay velada», never «Hoy»", () => {
    expect(etiquetaFranja(false, 1)).toBe("Mañana hay velada");
  });

  it("phase pre and today → «Hoy hay velada»", () => {
    expect(etiquetaFranja(false, 0)).toBe("Hoy hay velada");
  });

  it("unknown day → does not claim one", () => {
    expect(etiquetaFranja(false, null)).toBe("Velada a la vista");
  });
});

describe("datosDeFranja", () => {
  it("an upcoming card: ISO times and the city in Spanish", () => {
    expect(datosDeFranja(candidato, "none", at("2026-11-28T12:00:00Z"))).toEqual({
      prelimsAt: "2026-12-05T15:00:00.000Z",
      mainAt: "2026-12-05T18:00:00.000Z",
      city: "Riad",
    });
  });

  it("the main event already finished → no times (no «0d 00h» countdown, no «Volvemos hoy»)", () => {
    expect(
      datosDeFranja({ ...candidato, mainEventFinished: true }, "none", at("2026-12-06T05:30:00Z")),
    ).toEqual({ prelimsAt: null, mainAt: null, city: "Riad" });
  });

  it("phase none with the prelims already past (main + 8 h, not marked finished) → no times", () => {
    expect(datosDeFranja(candidato, "none", at("2026-12-06T03:00:00Z")).prelimsAt).toBeNull();
  });

  it("phase live with the prelims past → keeps the times (the card is on)", () => {
    expect(datosDeFranja(candidato, "live", at("2026-12-05T16:00:00Z")).prelimsAt).toBe(
      "2026-12-05T15:00:00.000Z",
    );
  });

  it("no candidate → all null", () => {
    expect(datosDeFranja(null, "none", at("2026-11-28T12:00:00Z"))).toEqual({
      prelimsAt: null,
      mainAt: null,
      city: null,
    });
  });
});

describe("volvemos con un objetivo ya pasado", () => {
  it("never says «Volvemos hoy» for a card that already started", () => {
    expect(volvemos(Date.parse("2026-12-05T15:00:00Z"), Date.parse("2026-12-05T23:00:00Z"))).toEqual({
      lead: "Volvemos",
      strong: "pronto",
    });
  });
});
