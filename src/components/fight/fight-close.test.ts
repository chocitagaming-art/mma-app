import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightClose, previewDay } from "@/components/fight/fight-close";

// Slot 10, «Cierre» (mock-up A): a fought bout goes on to its night and to the
// two of them today; an upcoming one says «Antes del domingo» and offers the
// model first (review of 8-dic-2026, /fights/19243).

const base = { eventId: 335, card: "UFC 335", redId: 1, blueId: 2 };
const html = (p: Partial<Parameters<typeof FightClose>[0]>) =>
  renderToStaticMarkup(createElement(FightClose, { ...base, upcoming: false, ...p }));

describe("FightClose", () => {
  it("fought: «Sigue en UFC 335», the card and «Compararlos hoy»", () => {
    const out = html({});
    expect(out).toContain("Sigue en UFC 335");
    expect(out).toContain("Ver la cartelera de UFC 335");
    expect(out).toContain("Compararlos hoy");
  });

  it("🪤 upcoming: «Antes del domingo», «Predecir con el modelo» first and «Cartelera de UFC 335»", () => {
    const out = html({ upcoming: true, preview: { day: "domingo", predictHref: "#prediccion" } });
    expect(out).toContain("Antes del domingo");
    expect(out).toContain("Vuelve a pasar el combate por el modelo con los datos de ahora, o mira el resto de la cartelera de UFC 335.");
    expect(out).toMatch(/<a class="btn btn--go" href="#prediccion">Predecir con el modelo/u);
    expect(out).toMatch(/<a class="btn btn--line" href="\/eventos\/335">Cartelera de UFC 335/u);
    expect(out.indexOf("Predecir con el modelo")).toBeLessThan(out.indexOf("Cartelera de UFC 335"));
    expect(out).not.toContain("Sigue en");
  });

  it("upcoming without a known start: «Antes de la velada»", () => {
    expect(html({ upcoming: true, preview: { day: null, predictHref: "/enfrentamiento?red=1&blue=2" } })).toContain(
      "Antes de la velada",
    );
  });
});

describe("previewDay: the weekday of the card's first block, in Spain", () => {
  it("UFC at 02:00 UTC on a Sunday (03:00 in Madrid) is «domingo»", () => {
    expect(previewDay(new Date(Date.UTC(2026, 11, 13, 2, 0)))).toBe("domingo");
  });
  it("22:00 UTC on Saturday is still Saturday's 23:00 in Madrid", () => {
    expect(previewDay(new Date(Date.UTC(2026, 11, 12, 22, 0)))).toBe("sábado");
  });
  it("no start: null", () => expect(previewDay(null)).toBeNull());
});
