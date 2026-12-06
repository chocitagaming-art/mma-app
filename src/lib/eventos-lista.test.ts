import { describe, expect, it } from "vitest";

import {
  civilDay,
  eventBadge,
  fightsLabel,
  groupByMonth,
  pickFeatured,
  splitEventName,
} from "@/lib/eventos-lista";

// /eventos in the Retransmisión design (s22, final/eventos.html): the pure
// pieces of the list.

describe("fightsLabel", () => {
  it("«1 pelea» en singular y «N peleas» en plural (antes, «1 peleas»)", () => {
    expect(fightsLabel(1)).toBe("1 pelea");
    expect(fightsLabel(2)).toBe("2 peleas");
    expect(fightsLabel(14)).toBe("14 peleas");
  });
});

describe("splitEventName", () => {
  it("los rivales delante y la marca aparte", () => {
    expect(splitEventName("UFC Fight Night: Adesanya vs. Magomedov")).toEqual({
      headline: "Adesanya vs. Magomedov",
      brand: "UFC Fight Night",
      tbd: false,
    });
    expect(splitEventName("UFC Freedom 250")).toEqual({ headline: "UFC Freedom 250", brand: null, tbd: false });
  });

  it("«TBD vs. TBD» se dice en español", () => {
    expect(splitEventName("UFC 337: TBD vs. TBD")).toEqual({ headline: "Rivales por anunciar", brand: "UFC 337", tbd: true });
  });
});

describe("eventBadge", () => {
  it("el número del numerado, FN, NU o UFC", () => {
    expect(eventBadge("Polymarket UFC 334: Gane vs. Hokit")).toEqual({ code: "334", label: "UFC", numbered: true });
    expect(eventBadge("UFC Fight Night: Brady vs. Bonfim")).toMatchObject({ code: "FN", numbered: false });
    expect(eventBadge("Noche UFC: Silva vs. Delgado")).toMatchObject({ code: "NU" });
    expect(eventBadge("UFC Freedom 250")).toMatchObject({ code: "UFC", label: "Especial" });
  });
});

describe("pickFeatured", () => {
  it("destaca la primera que puede ser la velada de la semana, nunca un Contender Series", () => {
    const events = [
      { id: 1, tier: "dwcs" as const, fightCount: 10 },
      { id: 2, tier: "fight_night" as const, fightCount: 13 },
      { id: 3, tier: "numbered" as const, fightCount: 12 },
    ];
    const { featured, rest } = pickFeatured(events);
    expect(featured?.id).toBe(2);
    expect(rest.map((e) => e.id)).toEqual([1, 3]);
  });

  it("sin ninguna destacable, no hay velada de la semana", () => {
    expect(pickFeatured([{ id: 1, tier: "road_to_ufc" as const, fightCount: 2 }])).toEqual({
      featured: null,
      rest: [{ id: 1, tier: "road_to_ufc", fightCount: 2 }],
    });
  });

  // [n-1] Una velada anunciada sin ningún combate (fightCount ya descuenta las
  // canceladas) no puede encabezar /eventos: se queda en su fila, en su orden.
  it("🔴 un evento sin combates no es la velada de la semana: 1102 (0) y 1097 (10) → 1097", () => {
    const events = [
      { id: 1102, tier: "fight_night" as const, fightCount: 0 },
      { id: 1097, tier: "numbered" as const, fightCount: 10 },
    ];
    const { featured, rest } = pickFeatured(events);
    expect(featured?.id).toBe(1097);
    expect(rest.map((e) => e.id)).toEqual([1102]);
  });

  it("si ninguna tiene combates, no hay velada de la semana", () => {
    const events = [{ id: 1102, tier: "fight_night" as const, fightCount: 0 }];
    expect(pickFeatured(events)).toEqual({ featured: null, rest: events });
  });
});

describe("civilDay y groupByMonth", () => {
  it("el día de la sede, sin correrse por la zona horaria", () => {
    expect(civilDay("2026-12-05")).toEqual({ weekday: "Sáb", day: 5, month: "dic", year: 2026, monthIndex: 11 });
    expect(civilDay(null)).toBeNull();
  });

  it("agrupa por mes de la sede y deja las que no tienen fecha al final", () => {
    const groups = groupByMonth([
      { eventDate: "2026-12-11" },
      { eventDate: "2026-12-12" },
      { eventDate: "2027-01-16" },
      { eventDate: null },
    ]);
    expect(groups.map((g) => [g.month, g.year, g.events.length])).toEqual([
      ["Diciembre", 2026, 2],
      ["Enero", 2027, 1],
      ["Fecha por confirmar", null, 1],
    ]);
  });
});
