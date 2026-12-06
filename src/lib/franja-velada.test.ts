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

  // [n-1b] The strip and the hero's «Próxima velada» card must count to the
  // SAME instant: the first block of the card (firstSegmentStart). On 6-dic the
  // strip said «Dom 13 dic» 01:00 (prelims) and the hero «Sáb 12 dic · 23:00»
  // (early prelims) for UFC 335.
  it("🔴 with early prelims → counts to the early prelims, not the prelims", () => {
    const ufc335 = {
      ...candidato,
      eventDate: "2026-12-12",
      earlyPrelimsTime: "2026-12-12 22:00:00+00",
      prelimsTime: "2026-12-13 00:00:00+00",
      startTime: "2026-12-13 02:00:00+00",
    };
    expect(datosDeFranja(ufc335, "none", at("2026-12-07T12:00:00Z")).prelimsAt).toBe(
      "2026-12-12T22:00:00.000Z",
    );
  });

  it("only the main card's time → counts to the main card", () => {
    const soloEstelar = { ...candidato, prelimsTime: null, earlyPrelimsTime: null };
    expect(datosDeFranja(soloEstelar, "none", at("2026-11-28T12:00:00Z")).prelimsAt).toBe(
      "2026-12-05T18:00:00.000Z",
    );
  });

  it("🔴 once the early prelims are past (phase none) the strip stops counting", () => {
    const conTempranas = { ...candidato, earlyPrelimsTime: "2026-12-05 13:00:00+00" };
    expect(datosDeFranja(conTempranas, "none", at("2026-12-05T14:00:00Z")).prelimsAt).toBeNull();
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
