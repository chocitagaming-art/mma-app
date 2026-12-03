import { describe, expect, it } from "vitest";

import {
  silhouetteHeadline,
  silhouetteSide,
  zoneShares,
} from "@/lib/strike-silhouette-view";
import type { FighterStrikeBreakdown, StrikeZoneStat } from "@/lib/types";

const NBSP = " ";

const z = (landed: number, attempted = landed): StrikeZoneStat => ({ landed, attempted });

function breakdown(
  head: number,
  body: number,
  leg: number,
  positions: [StrikeZoneStat, StrikeZoneStat, StrikeZoneStat] = [z(0), z(0), z(0)],
): FighterStrikeBreakdown {
  return {
    head: z(head),
    body: z(body),
    leg: z(leg),
    distance: positions[0],
    clinch: positions[1],
    ground: positions[2],
    totalLanded: head + body + leg,
  };
}

const EMPTY = breakdown(0, 0, 0);

// The mock-up's fighter (final/ficha.html): 645/274/394 landed, 609/224/216 received.
const ADESANYA = {
  offense: breakdown(645, 274, 394, [z(1212, 2580), z(64, 83), z(37, 51)]),
  defense: breakdown(609, 224, 216, [z(914, 2191), z(88, 121), z(47, 60)]),
};

describe("zoneShares", () => {
  it("whole percentages of the landed total per zone", () => {
    expect(zoneShares(ADESANYA.offense)).toEqual({ head: 49, body: 21, leg: 30 });
    expect(zoneShares(ADESANYA.defense)).toEqual({ head: 58, body: 21, leg: 21 });
  });

  it("thirds would round to 33+33+33 = 99: the largest remainder makes it 100", () => {
    const shares = zoneShares(breakdown(1, 1, 1));
    expect(shares).toEqual({ head: 34, body: 33, leg: 33 });
  });

  it("12,5 + 12,5 + 75 would round to 13+13+75 = 101: it stays at 100", () => {
    const shares = zoneShares(breakdown(1, 1, 6))!;
    expect(shares.head + shares.body + shares.leg).toBe(100);
    expect(shares).toEqual({ head: 13, body: 12, leg: 75 });
  });

  it("nothing landed → null (no row of zeros)", () => {
    expect(zoneShares(EMPTY)).toBeNull();
  });
});

describe("silhouetteSide", () => {
  it("zones with landed, share and an opacity relative to the biggest zone", () => {
    const side = silhouetteSide(ADESANYA.offense)!;
    expect(side.total).toBe(1313);
    expect(side.zones!.map((zone) => [zone.key, zone.landed, zone.share])).toEqual([
      ["head", 645, 49],
      ["body", 274, 21],
      ["leg", 394, 30],
    ]);
    expect(side.zones![0].opacity).toBe(1);
    expect(side.zones![1].opacity).toBe(0.6);
  });

  it("positions with landed of attempted and accuracy", () => {
    const side = silhouetteSide(ADESANYA.offense)!;
    expect(side.positions.map((p) => [p.label, p.landed, p.attempted, p.accuracy])).toEqual([
      ["Distancia", 1212, 2580, 47],
      ["Clinch", 64, 83, 77],
      ["Suelo", 37, 51, 73],
    ]);
  });

  it("a position never tried has no accuracy (null, not 0 %)", () => {
    const side = silhouetteSide(breakdown(10, 0, 0, [z(10, 20), z(0, 0), z(0, 0)]))!;
    expect(side.positions[1].accuracy).toBeNull();
    expect(side.positions[2].accuracy).toBeNull();
  });

  it("no strike at all → null", () => {
    expect(silhouetteSide(EMPTY)).toBeNull();
  });

  it("attempts but nothing landed: positions yes, figure no", () => {
    const side = silhouetteSide({
      ...breakdown(0, 0, 0, [z(0, 12), z(0, 0), z(0, 0)]),
      head: z(0, 12),
    })!;
    expect(side.zones).toBeNull();
    expect(side.positions[0]).toMatchObject({ landed: 0, attempted: 12, accuracy: 0 });
  });
});

describe("silhouetteHeadline", () => {
  it("the figure that stands out most, and what he hands out against what he takes", () => {
    expect(silhouetteHeadline(ADESANYA)).toEqual({
      figure: `58${NBSP}%`,
      text: "de lo que le conectan va a la cabeza",
      small: `Reparte más a las piernas: 30${NBSP}% de lo que conecta, frente al 21${NBSP}% de lo que recibe.`,
    });
  });

  it("when what he lands stands out more, the headline is about his offence", () => {
    const h = silhouetteHeadline({
      offense: breakdown(80, 10, 10),
      defense: breakdown(50, 25, 25),
    })!;
    expect(h.figure).toBe(`80${NBSP}%`);
    expect(h.text).toBe("de lo que conecta va a la cabeza");
    expect(h.small).toBe(
      `Reparte más a la cabeza: 80${NBSP}% de lo que conecta, frente al 50${NBSP}% de lo que recibe.`,
    );
  });

  it("the same top figure on both sides: the one he receives", () => {
    const h = silhouetteHeadline({ offense: breakdown(60, 20, 20), defense: breakdown(60, 30, 10) })!;
    expect(h.text).toBe("de lo que le conectan va a la cabeza");
  });

  it("two zones tied at the top: it names both", () => {
    const h = silhouetteHeadline({ offense: breakdown(20, 40, 40), defense: EMPTY })!;
    expect(h.figure).toBe(`40${NBSP}%`);
    expect(h.text).toBe("de lo que conecta va al cuerpo y otro tanto a las piernas");
  });

  it("the biggest gap tied: the zone where he hands out more wins", () => {
    // head 50 vs 60 (−10), leg 30 vs 20 (+10): it speaks of the legs.
    const h = silhouetteHeadline({ offense: breakdown(50, 20, 30), defense: breakdown(60, 20, 20) })!;
    expect(h.small).toContain("Reparte más a las piernas");
  });

  it("he hands out less in a zone: «Reparte menos»", () => {
    const h = silhouetteHeadline({ offense: breakdown(40, 30, 30), defense: breakdown(70, 15, 15) })!;
    expect(h.small).toBe(
      `Reparte menos a la cabeza: 40${NBSP}% de lo que conecta, frente al 70${NBSP}% de lo que recibe.`,
    );
  });

  it("almost the same split (every gap under 5 points): it says so", () => {
    const h = silhouetteHeadline({ offense: breakdown(60, 22, 18), defense: breakdown(58, 23, 19) })!;
    expect(h.small).toBe(
      `Reparte casi igual que recibe: 60${NBSP}% a la cabeza, 22${NBSP}% al cuerpo y 18${NBSP}% a las piernas.`,
    );
  });

  it("no data of what he receives: the headline on his offence, no comparison invented", () => {
    const h = silhouetteHeadline({ offense: ADESANYA.offense, defense: EMPTY })!;
    expect(h.figure).toBe(`49${NBSP}%`);
    expect(h.text).toBe("de lo que conecta va a la cabeza");
    expect(h.small).toBe("De 1.313 golpes significativos conectados; no hay datos de los que recibe.");
  });

  it("no data of what he lands: the headline on what he receives", () => {
    const h = silhouetteHeadline({ offense: EMPTY, defense: ADESANYA.defense })!;
    expect(h.text).toBe("de lo que le conectan va a la cabeza");
    expect(h.small).toBe("De 1.049 golpes significativos recibidos; no hay datos de los que conecta.");
  });

  // A debutant knocked out in 20 s: he threw 12, landed none. The column below
  // draws «conecta 0 de 12», so the headline must not say «no hay datos».
  const MISSED_12: FighterStrikeBreakdown = {
    ...EMPTY,
    head: z(0, 12),
    distance: z(0, 12),
  };

  it("he threw but landed nothing: it says so, not «no hay datos»", () => {
    const h = silhouetteHeadline({ offense: MISSED_12, defense: ADESANYA.defense })!;
    expect(h.text).toBe("de lo que le conectan va a la cabeza");
    expect(h.small).toBe("De 1.049 golpes significativos recibidos; no conecta ninguno de los 12 que lanza.");
  });

  it("they threw at him but landed nothing: it says so, not «no hay datos»", () => {
    const h = silhouetteHeadline({ offense: ADESANYA.offense, defense: MISSED_12 })!;
    expect(h.text).toBe("de lo que conecta va a la cabeza");
    expect(h.small).toBe(
      "De 1.313 golpes significativos conectados; no le conectan ninguno de los 12 que le lanzan.",
    );
  });

  it("a single attempt and nothing landed: singular wording", () => {
    const one: FighterStrikeBreakdown = { ...EMPTY, leg: z(0, 1), distance: z(0, 1) };
    expect(silhouetteHeadline({ offense: one, defense: ADESANYA.defense })!.small).toBe(
      "De 1.049 golpes significativos recibidos; no conecta el único que lanza.",
    );
    expect(silhouetteHeadline({ offense: ADESANYA.offense, defense: one })!.small).toBe(
      "De 1.313 golpes significativos conectados; no le conectan el único que le lanzan.",
    );
  });

  it("no data at all → null", () => {
    expect(silhouetteHeadline({ offense: EMPTY, defense: EMPTY })).toBeNull();
  });
});
