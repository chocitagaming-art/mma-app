import { describe, expect, it } from "vitest";

import { buildFightSilhouette, heatSize, type FightSilInput } from "@/lib/fight-silhouette-view";
import type { FighterStrikeBreakdown, StrikeZoneStat } from "@/lib/types";

// «Dónde pegó» (hueco 6 of the fight template, d-11): the data of the chosen
// mock-up (option A, maqueta-combate/datos.json). Oliveira vs Topuria is the
// past fight (fight_stats of THAT fight), Oliveira vs Lopes the upcoming one
// (career totals).

const NB = "\u00a0";
const z = (landed: number, attempted = landed): StrikeZoneStat => ({ landed, attempted });
function bd(
  zones: [StrikeZoneStat, StrikeZoneStat, StrikeZoneStat],
  pos: [StrikeZoneStat, StrikeZoneStat, StrikeZoneStat] = [z(0), z(0), z(0)],
): FighterStrikeBreakdown {
  const [head, body, leg] = zones;
  return {
    head,
    body,
    leg,
    distance: pos[0],
    clinch: pos[1],
    ground: pos[2],
    totalLanded: head.landed + body.landed + leg.landed,
  };
}
const EMPTY = bd([z(0), z(0), z(0)]);

const PAST: FightSilInput = {
  mode: "fight",
  red: { name: "Charles Oliveira", strikes: bd([z(3, 8), z(2, 4), z(4, 4)], [z(8, 14), z(1, 2), z(0, 0)]) },
  blue: { name: "Ilia Topuria", strikes: bd([z(17, 23), z(3, 3), z(1, 3)], [z(18, 24), z(0, 0), z(3, 5)]) },
};

const NEXT: FightSilInput = {
  mode: "career",
  red: {
    name: "Charles Oliveira",
    fights: 37,
    strikes: bd([z(565, 900), z(246, 300), z(143, 200)], [z(560, 1199), z(173, 231), z(221, 285)]),
  },
  blue: {
    name: "Diego Lopes",
    fights: 10,
    strikes: bd([z(334, 700), z(56, 80), z(72, 90)], [z(320, 777), z(34, 48), z(108, 157)]),
  },
  metBefore: false,
};

describe("heatSize", () => {
  it("the biggest zone is 108 % of the figure, smaller zones shrink on a curve, none vanishes", () => {
    expect(heatSize(1)).toBe(108);
    expect(heatSize(3 / 17)).toBeCloseTo(64, 0);
    expect(heatSize(1 / 17)).toBeCloseTo(55, 0);
    expect(heatSize(0.75)).toBeCloseTo(96, 0);
    expect(heatSize(0.0001)).toBeGreaterThanOrEqual(48);
  });
});

describe("buildFightSilhouette · a past fight (fight_stats of that fight)", () => {
  const view = buildFightSilhouette(PAST)!;

  it("the band says «Dónde pegó · esta pelea»", () => {
    expect(view.mode).toBe("fight");
    expect(view.title).toBe("Dónde pegó");
  });

  it("headline: the one who landed more, his zone, the count in his colour", () => {
    expect(view.headline).toEqual({
      lead: "Topuria fue a la cabeza:",
      figure: "17",
      rest: "de sus 21 golpes",
      tone: "blue",
      small: ["Oliveira buscó las piernas: ", { b: "4 de sus 9" }, " golpes fueron abajo."],
    });
  });

  it("the other one in the same zone says «también»", () => {
    const same = buildFightSilhouette({
      ...PAST,
      red: { name: "Charles Oliveira", strikes: bd([z(5, 9), z(1, 1), z(0, 0)]) },
    })!;
    expect(same.headline.small).toEqual(["Oliveira también fue a la cabeza: ", { b: "5 de sus 6" }, " golpes."]);
  });

  it("columns: what each one landed, shares summing to 100, «N de M lanzados»", () => {
    const [red, blue] = view.columns;
    expect(red.corner).toBe("red");
    expect(red.total).toBe("9");
    expect(red.caption).toBe("golpes de Oliveira que entraron");
    expect(red.zones!.map((r) => [r.label, r.share, r.note])).toEqual([
      ["Cabeza", `33${NB}%`, "3 de 8 lanzados"],
      ["Cuerpo", `22${NB}%`, "2 de 4 lanzados"],
      ["Piernas", `45${NB}%`, "4 de 4 lanzados"],
    ]);
    expect(red.zones!.map((r) => r.width)).toEqual(["33%", "22%", "45%"]);
    expect(blue.caption).toBe("golpes de Topuria que entraron");
    expect(blue.zones!.map((r) => r.share)).toEqual([`81${NB}%`, `14${NB}%`, `5${NB}%`]);
  });

  it("figures face to face: each body carries the RIVAL's strikes, as counts, in the rival's colour", () => {
    const [left, right] = view.figures;
    expect(left).toMatchObject({ body: "red", heat: "blue", neutral: false, caption: "Oliveira" });
    expect(left.spots.map((s) => [s.key, s.pin])).toEqual([
      ["head", "17"],
      ["body", "3"],
      ["leg", "1"],
    ]);
    expect(left.spots[0].size).toBe(108);
    expect(right).toMatchObject({ body: "blue", heat: "red", caption: "Topuria" });
    expect(right.spots.map((s) => s.pin)).toEqual(["3", "2", "4"]);
    expect(right.spots[2].size).toBe(108);
  });

  it("a zone with 0 strikes keeps its count but gets no hot spot", () => {
    const v = buildFightSilhouette({
      ...PAST,
      red: { name: "Charles Oliveira", strikes: bd([z(3, 8), z(0, 4), z(4, 4)]) },
    })!;
    const body = v.figures[1].spots.find((s) => s.key === "body")!;
    expect(body.pin).toBe("0");
    expect(body.size).toBeNull();
  });

  it("the legend and the accessible name tell who hit whom", () => {
    expect(view.legend).toEqual([
      { tone: "blue", text: "Puntos azules: golpes de Topuria sobre Oliveira" },
      { tone: "red", text: "Puntos rojos: golpes de Oliveira sobre Topuria" },
      { tone: null, text: "Cuanto más grande y brillante, más golpes en esa zona" },
    ]);
    expect(view.ariaLabel).toBe(
      "Topuria conectó 17 golpes a la cabeza, 3 al cuerpo y 1 a las piernas; Oliveira, 3 a la cabeza, 2 al cuerpo y 4 a las piernas",
    );
  });

  it("positions: landed «de» attempted; never tried says «sin intentos», not «de 0»", () => {
    expect(view.positions).toEqual([
      { key: "distance", label: "A distancia", red: { value: "8", note: "de 14" }, blue: { value: "18", note: "de 24" } },
      {
        key: "clinch",
        label: "Agarrados (clinch)",
        red: { value: "1", note: "de 2" },
        blue: { value: "0", note: "sin intentos" },
      },
      { key: "ground", label: "En el suelo", red: { value: "0", note: "sin intentos" }, blue: { value: "3", note: "de 5" } },
    ]);
  });

  it("one side landed nothing: its column says so, the headline says so, the rival's figure has no spots", () => {
    const v = buildFightSilhouette({ ...PAST, red: { name: "Charles Oliveira", strikes: bd([z(0, 6), z(0, 0), z(0, 0)]) } })!;
    expect(v.columns[0].zones).toBeNull();
    expect(v.columns[0].empty).toBe("No conectó ningún golpe significativo.");
    expect(v.headline.small).toEqual(["Oliveira no conectó ninguno de los ", { b: "6" }, " que lanzó."]);
    expect(v.figures[1].spots).toEqual([]);
  });

  // Review of 8-dic-2026, finding 8: the record has a row for red only. Blue was
  // not measured: never «no conectó ningún golpe significativo», never a «0».
  it("a corner NOT measured (no row in the record): «Sin datos de golpeo», no zero anywhere", () => {
    const v = buildFightSilhouette({ ...PAST, blue: { name: "Ilia Topuria", strikes: null } })!;
    expect(v).not.toBeNull();
    const col = v.columns[1];
    expect(col.zones).toBeNull();
    expect(col.total).toBe("—");
    expect(col.empty).toBe("Sin datos de golpeo");
    // The headline leads with the measured one and says the other has no data.
    expect(v.headline.lead).toMatch(/^Oliveira fue /);
    expect(v.headline.small).toEqual(["Topuria: sin datos de golpeo."]);
    expect(JSON.stringify(v.headline)).not.toMatch(/no conectó/);
    expect(v.ariaLabel).toContain("Topuria, sin datos de golpeo");
    expect(v.ariaLabel).not.toMatch(/Topuria no conectó/);
    // Red's body carries blue's strikes: unknown → no spots.
    expect(v.figures[0].spots).toEqual([]);
    for (const p of v.positions) expect(p.blue).toEqual({ value: "—", note: "sin datos" });
  });

  it("neither corner measured: null, the band is not drawn", () => {
    expect(buildFightSilhouette({ ...PAST, red: { ...PAST.red, strikes: null }, blue: { ...PAST.blue, strikes: null } })).toBeNull();
  });

  it("no zone data on either side (old fights): null, the band is not drawn", () => {
    expect(buildFightSilhouette({ ...PAST, red: { ...PAST.red, strikes: EMPTY }, blue: { ...PAST.blue, strikes: EMPTY } })).toBeNull();
  });

  it("a single strike reads in the singular", () => {
    const v = buildFightSilhouette({
      mode: "fight",
      red: { name: "A B", strikes: bd([z(1, 1), z(0, 0), z(0, 0)]) },
      blue: { name: "C D", strikes: EMPTY },
    })!;
    expect(v.headline.rest).toBe("golpe: el único que conectó");
    expect(v.columns[0].caption).toBe("golpe de B que entró");
  });
});

describe("buildFightSilhouette · career (upcoming bout and /enfrentamiento)", () => {
  const view = buildFightSilhouette(NEXT)!;

  it("the band says «Dónde pega cada uno · toda su carrera»", () => {
    expect(view.mode).toBe("career");
    expect(view.title).toBe("Dónde pega cada uno");
  });

  it("headline: the biggest share of either, the zone where the other one stands out, and the fights counted", () => {
    expect(view.headline).toEqual({
      lead: "Lopes va a por la cabeza:",
      figure: `72${NB}%`,
      rest: "de sus golpes",
      tone: "blue",
      small: [
        "Oliveira castiga más el cuerpo (",
        { b: `26${NB}%` },
        "). Cuentan todas sus peleas en la UFC con estadísticas: 37 de Oliveira y 10 de Lopes.",
      ],
    });
  });

  it("columns: shares of the career, «N golpes», and the fights counted", () => {
    const [red, blue] = view.columns;
    expect(red.total).toBe("954");
    expect(red.caption).toBe("golpes conectados por Oliveira en 37 peleas");
    expect(red.zones!.map((r) => [r.share, r.note])).toEqual([
      [`59${NB}%`, "565 golpes"],
      [`26${NB}%`, "246 golpes"],
      [`15${NB}%`, "143 golpes"],
    ]);
    expect(blue.zones!.map((r) => r.share)).toEqual([`72${NB}%`, `12${NB}%`, `16${NB}%`]);
  });

  it("figures: neutral bodies, each with ITS OWN strikes as shares, «Así pega»", () => {
    const [left, right] = view.figures;
    expect(left).toMatchObject({ body: "red", heat: "red", neutral: true, caption: "Así pega Oliveira" });
    expect(left.spots.map((s) => s.pin)).toEqual([`59${NB}%`, `26${NB}%`, `15${NB}%`]);
    expect(right).toMatchObject({ body: "blue", heat: "blue", neutral: true, caption: "Así pega Lopes" });
  });

  it("legend: whose body is whose and that it is not one hitting the other", () => {
    expect(view.legend).toEqual([
      { tone: "red", text: "Cuerpo de la izquierda: adónde suele pegar Oliveira" },
      { tone: "blue", text: "Cuerpo de la derecha: adónde suele pegar Lopes" },
      { tone: null, text: "Aún no se han enfrentado: es el reparto de toda su carrera, no golpes de uno al otro" },
    ]);
    const met = buildFightSilhouette({ ...NEXT, metBefore: true })!;
    expect(met.legend[2].text).toBe("Es el reparto de toda su carrera, no golpes de uno al otro");
    const unknown = buildFightSilhouette({ ...NEXT, metBefore: null })!;
    expect(unknown.legend[2].text).toBe("Es el reparto de toda su carrera, no golpes de uno al otro");
  });

  it("positions: accuracy with «landed de attempted», Spanish thousands", () => {
    expect(view.positions[0]).toEqual({
      key: "distance",
      label: "A distancia · acierto",
      red: { value: `47${NB}%`, note: "560 de 1.199" },
      blue: { value: `41${NB}%`, note: "320 de 777" },
    });
    expect(view.positions.map((p) => p.label)).toEqual([
      "A distancia · acierto",
      "Agarrados · acierto",
      "En el suelo · acierto",
    ]);
  });

  it("accessible name with both splits", () => {
    expect(view.ariaLabel).toBe(
      `Oliveira reparte sus golpes 59${NB}% cabeza, 26${NB}% cuerpo y 15${NB}% piernas; Lopes, 72${NB}% cabeza, 12${NB}% cuerpo y 16${NB}% piernas`,
    );
  });

  it("splits within 5 points read as the same", () => {
    const v = buildFightSilhouette({
      ...NEXT,
      red: { ...NEXT.red, strikes: bd([z(70), z(15), z(15)]) },
      blue: { ...NEXT.blue, strikes: bd([z(72), z(14), z(14)]) },
    })!;
    expect(v.headline.small[0]).toBe("Oliveira reparte casi igual: ");
    expect(v.headline.small[1]).toEqual({ b: `70${NB}%` });
  });

  it("one side without data: drawn alone, the headline says it, no fights sentence for an unknown count", () => {
    const v = buildFightSilhouette({ ...NEXT, blue: { name: "Diego Lopes", strikes: EMPTY, fights: null } })!;
    expect(v.columns[1].zones).toBeNull();
    expect(v.columns[1].empty).toBe("Sin golpes por zona en sus peleas de la UFC.");
    expect(v.headline.lead).toBe("Oliveira va a por la cabeza:");
    expect(v.headline.small).toEqual(["Lopes: sin golpes por zona en sus peleas de la UFC."]);
    expect(v.figures[1].spots).toEqual([]);
    expect(v.ariaLabel).toContain("; Lopes, sin datos");
  });

  it("a fight count of 1 and an unknown count", () => {
    const v = buildFightSilhouette({
      ...NEXT,
      red: { ...NEXT.red, fights: 1 },
      blue: { ...NEXT.blue, fights: null },
    })!;
    expect(v.columns[0].caption).toBe("golpes conectados por Oliveira en 1 pelea");
    expect(v.columns[1].caption).toBe("golpes conectados por Lopes en la UFC");
  });

  it("neither has data: null", () => {
    expect(
      buildFightSilhouette({ ...NEXT, red: { ...NEXT.red, strikes: EMPTY }, blue: { ...NEXT.blue, strikes: EMPTY } }),
    ).toBeNull();
  });
});
