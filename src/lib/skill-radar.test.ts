import { describe, expect, it } from "vitest";

import {
  axisGapNote,
  biggestGapIndex,
  buildFightRadar,
  buildRadarView,
  diamondPoints,
  RADAR_GEOMETRY,
  radarAxisValue,
  radarHeadline,
  radarLabelLayout,
  radarShapePoints,
  clampValue,
  radarAxisPoint,
  radarPoint,
  radarPolygonPoints,
  SKILL_AXES,
  type SkillAxes,
  type SkillRadarEntry,
} from "./skill-radar";

const AXES: SkillAxes = {
  striking: 80,
  grappling: 60,
  defense: 40,
  experience: 90,
  cardio: 50,
};

describe("radarPoint", () => {
  it("el eje 0 al 100% apunta hacia arriba", () => {
    const { x, y } = radarPoint(0, 5, 100, 200, 150, 100);
    expect(x).toBeCloseTo(200, 6);
    expect(y).toBeCloseTo(50, 6);
  });

  it("valor 0 queda en el centro sea cual sea el eje", () => {
    for (let i = 0; i < 5; i++) {
      const { x, y } = radarPoint(i, 5, 0, 200, 150, 100);
      expect(x).toBeCloseTo(200, 6);
      expect(y).toBeCloseTo(150, 6);
    }
  });

  it("valor 50 queda a mitad de radio", () => {
    const full = radarPoint(2, 5, 100, 0, 0, 100);
    const half = radarPoint(2, 5, 50, 0, 0, 100);
    expect(half.x).toBeCloseTo(full.x / 2, 6);
    expect(half.y).toBeCloseTo(full.y / 2, 6);
  });
});

describe("radarAxisPoint", () => {
  it("acepta radios ABSOLUTOS mayores que el radio del pentágono (sin clamp)", () => {
    // Regresión: las etiquetas de eje viven al 118% del radio; radarPoint las
    // acotaba a 100% y caían sobre los vértices.
    const label = radarAxisPoint(0, 5, 200, 150, 118);
    expect(label.x).toBeCloseTo(200, 6);
    expect(label.y).toBeCloseTo(32, 6);
  });

  it("coincide con radarPoint al 100% del radio", () => {
    const a = radarAxisPoint(2, 5, 200, 150, 100);
    const b = radarPoint(2, 5, 100, 200, 150, 100);
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
  });
});

describe("radarPolygonPoints", () => {
  it("genera un par x,y por eje", () => {
    const points = radarPolygonPoints([100, 100, 100, 100, 100], 0, 0, 100);
    expect(points.split(" ")).toHaveLength(5);
    expect(points.split(" ")[0]).toBe("0,-100");
  });
});

describe("clampValue", () => {
  it("acota fuera de rango y NaN", () => {
    expect(clampValue(-5)).toBe(0);
    expect(clampValue(140)).toBe(100);
    expect(clampValue(Number.NaN)).toBe(0);
    expect(clampValue(63)).toBe(63);
  });
});

describe("SKILL_AXES", () => {
  it("mantiene el orden de la maqueta aprobada", () => {
    expect(SKILL_AXES.map((axis) => axis.key)).toEqual([
      "striking",
      "grappling",
      "defense",
      "experience",
      "cardio",
    ]);
  });
});

describe("buildFightRadar", () => {
  const entries: SkillRadarEntry[] = [
    { fighterId: 1, division: "lightweight", axes: AXES },
    { fighterId: 2, division: "lightweight", axes: { ...AXES, striking: 70 } },
  ];

  it("resuelve ambos lados y la etiqueta de división", () => {
    const radar = buildFightRadar(entries, 1, 2);
    expect(radar.red).toEqual(AXES);
    expect(radar.blue?.striking).toBe(70);
    expect(radar.divisionLabel).toBe("Peso ligero");
  });

  it("lado sin entrada o TBD queda a null", () => {
    const radar = buildFightRadar(entries, 1, null);
    expect(radar.red).toEqual(AXES);
    expect(radar.blue).toBeNull();
    expect(radar.divisionLabel).toBe("Peso ligero");
  });

  it("sin ninguna entrada no hay etiqueta", () => {
    const radar = buildFightRadar(entries, 99, null);
    expect(radar.red).toBeNull();
    expect(radar.blue).toBeNull();
    expect(radar.divisionLabel).toBeNull();
  });

  it("divisiones distintas entre esquinas -> etiqueta null (cada uno puntúa contra la suya)", () => {
    const mixed: SkillRadarEntry[] = [
      { fighterId: 1, division: "lightweight", axes: AXES },
      { fighterId: 2, division: "welterweight", axes: AXES },
    ];
    const radar = buildFightRadar(mixed, 1, 2);
    expect(radar.red).not.toBeNull();
    expect(radar.blue).not.toBeNull();
    expect(radar.divisionLabel).toBeNull();
  });

  it("división desconocida no rompe (etiqueta null)", () => {
    const radar = buildFightRadar(
      [{ fighterId: 3, division: "superweight", axes: AXES }],
      3,
      null,
    );
    expect(radar.red).toEqual(AXES);
    expect(radar.divisionLabel).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// d-4 · the new radar (final/pelea.html §17): view model of the .rdr block.
// ---------------------------------------------------------------------------

const RED: SkillAxes = { striking: 84, grappling: 43, defense: 28, experience: 74, cardio: 66 };
const BLUE: SkillAxes = { striking: 82, grappling: 33, defense: 72, experience: 33, cardio: 65 };
const NAMES = {
  red: { name: "Jiri Prochazka", short: "Prochazka" },
  blue: { name: "Jamahal Stirling", short: "Stirling" },
};

function view(red: SkillAxes | null, blue: SkillAxes | null, divisionLabel: string | null = "Peso semipesado") {
  return buildRadarView({ red, blue, divisionLabel }, NAMES.red, NAMES.blue);
}

describe("SKILL_AXES labels", () => {
  it("«Striking» se dice «Golpeo», como en la maqueta", () => {
    expect(SKILL_AXES.map((axis) => axis.label)).toEqual([
      "Golpeo",
      "Grappling",
      "Defensa",
      "Experiencia",
      "Cardio",
    ]);
  });
});

describe("radarAxisValue", () => {
  it("redondea y acota; lo que no es un número es un eje que falta (null)", () => {
    expect(radarAxisValue(72.4)).toBe(72);
    expect(radarAxisValue(140)).toBe(100);
    expect(radarAxisValue(-3)).toBe(0);
    expect(radarAxisValue(Number.NaN)).toBeNull();
    expect(radarAxisValue(undefined)).toBeNull();
    expect(radarAxisValue(null)).toBeNull();
  });
});

describe("biggestGapIndex", () => {
  it("el eje de mayor diferencia (Defensa, 44 puntos)", () => {
    expect(biggestGapIndex([84, 43, 28, 74, 66], [82, 33, 72, 33, 65])).toBe(2);
  });

  it("empate entre diferencias: gana el primero en el orden de los ejes", () => {
    expect(biggestGapIndex([50, 70, 50, 30, 50], [50, 50, 50, 50, 50])).toBe(1);
  });

  it("empate total: no hay eje destacado", () => {
    expect(biggestGapIndex([60, 60, 60, 60, 60], [60, 60, 60, 60, 60])).toBeNull();
  });

  it("todos parejos (≤ 3 puntos): no hay eje destacado", () => {
    expect(biggestGapIndex([60, 61, 62, 63, 64], [63, 60, 60, 60, 61])).toBeNull();
  });

  it("ejes en 0 por los dos lados: no hay eje destacado", () => {
    expect(biggestGapIndex([0, 0, 0, 0, 0], [0, 0, 0, 0, 0])).toBeNull();
  });

  it("falta un luchador: no hay diferencia que medir", () => {
    expect(biggestGapIndex([84, 43, 28, 74, 66], null)).toBeNull();
    expect(biggestGapIndex(null, [84, 43, 28, 74, 66])).toBeNull();
  });

  it("un eje que falta en un lado no cuenta para la diferencia", () => {
    expect(biggestGapIndex([90, 43, 28, 74, 66], [null, 33, 72, 33, 65])).toBe(2);
  });

  it("valores 100 frente a 0: diferencia máxima", () => {
    expect(biggestGapIndex([100, 50, 50, 50, 50], [0, 50, 50, 50, 50])).toBe(0);
  });
});

describe("axisGapNote", () => {
  it("«Parejos» hasta 3 puntos; si no, «+N Apellido» del que va por delante", () => {
    expect(axisGapNote(84, 82, "Prochazka", "Stirling")).toBe("Parejos");
    expect(axisGapNote(66, 63, "Prochazka", "Stirling")).toBe("Parejos");
    expect(axisGapNote(43, 33, "Prochazka", "Stirling")).toBe("+10 Prochazka");
    expect(axisGapNote(28, 72, "Prochazka", "Stirling")).toBe("+44 Stirling");
  });

  it("sin uno de los dos valores no hay nota", () => {
    expect(axisGapNote(84, null, "Prochazka", "Stirling")).toBeNull();
    expect(axisGapNote(null, null, "Prochazka", "Stirling")).toBeNull();
  });
});

describe("radarShapePoints", () => {
  it("ejes en 0: los cinco puntos en el centro", () => {
    const pts = radarShapePoints([0, 0, 0, 0, 0]).split(" ");
    expect(pts).toHaveLength(5);
    const { cx, cy } = RADAR_GEOMETRY;
    for (const p of pts) expect(p).toBe(`${cx},${cy}`);
  });

  it("valores 100: el primer vértice en lo alto del anillo exterior", () => {
    const { cx, cy, radius } = RADAR_GEOMETRY;
    expect(radarShapePoints([100, 100, 100, 100, 100]).split(" ")[0]).toBe(`${cx},${cy - radius}`);
  });

  it("un eje que falta se dibuja en el centro (0), no rompe el polígono", () => {
    const pts = radarShapePoints([100, null, 100, 100, 100]).split(" ");
    expect(pts[1]).toBe(`${RADAR_GEOMETRY.cx},${RADAR_GEOMETRY.cy}`);
  });
});

describe("radarLabelLayout", () => {
  it("el eje de arriba centrado y encima; los de la derecha empiezan, los de la izquierda acaban", () => {
    expect(radarLabelLayout(0, 5).anchor).toBe("middle");
    expect(radarLabelLayout(1, 5).anchor).toBe("start");
    expect(radarLabelLayout(2, 5).anchor).toBe("start");
    expect(radarLabelLayout(3, 5).anchor).toBe("end");
    expect(radarLabelLayout(4, 5).anchor).toBe("end");
    const top = radarLabelLayout(0, 5);
    expect(top.yName).toBeLessThan(RADAR_GEOMETRY.cy - RADAR_GEOMETRY.radius);
    expect(top.yValue - top.yName).toBe(27);
  });
});

describe("diamondPoints", () => {
  it("rombo de 8 alrededor del vértice", () => {
    expect(diamondPoints(10, 20)).toBe("10,12 18,20 10,28 2,20");
  });
});

describe("buildRadarView", () => {
  it("los dos con datos: filas, eje destacado, notas y ventaja", () => {
    const v = view(RED, BLUE);
    expect(v.axes.map((a) => [a.label, a.red, a.blue, a.note])).toEqual([
      ["Golpeo", 84, 82, "Parejos"],
      ["Grappling", 43, 33, "+10 Prochazka"],
      ["Defensa", 28, 72, "+44 Stirling"],
      ["Experiencia", 74, 33, "+41 Prochazka"],
      ["Cardio", 66, 65, "Parejos"],
    ]);
    expect(v.maxIndex).toBe(2);
    expect(v.axes[2]).toMatchObject({ redLead: false, blueLead: true, redAdv: false, blueAdv: true });
    expect(v.hasRed && v.hasBlue).toBe(true);
  });

  it("la frase del percentil usa una cifra de la página: el que lidera el eje destacado", () => {
    expect(view(RED, BLUE).percentile).toBe(
      "el puesto de cada uno dentro de su división, de 0 a 100. Que Stirling tenga 72 en defensa quiere decir que defiende mejor que 72 de cada 100 luchadores del peso semipesado con datos; 50 es justo la mitad.",
    );
  });

  it("sin etiqueta de división (cada uno contra la suya) la frase dice «su división»", () => {
    expect(view(RED, BLUE, null).percentile).toContain("de cada 100 luchadores de su división con datos");
  });

  it("la etiqueta accesible del gráfico dice los diez valores y la mayor diferencia", () => {
    expect(view(RED, BLUE).ariaLabel).toBe(
      "Radar de percentiles frente al peso semipesado. Jiri Prochazka: golpeo 84, grappling 43, defensa 28, experiencia 74, cardio 66. Jamahal Stirling: golpeo 82, grappling 33, defensa 72, experiencia 33, cardio 65. Mayor diferencia: defensa, 44 a favor de Jamahal Stirling.",
    );
  });

  it("empate total: ningún eje destacado, nadie con ventaja en la cifra", () => {
    const v = view(RED, RED);
    expect(v.maxIndex).toBeNull();
    expect(v.axes.every((a) => a.note === "Parejos" && !a.redLead && !a.blueLead)).toBe(true);
    // equal bars are both full-strength, as in the mirrored tables
    expect(v.axes.every((a) => a.redAdv && a.blueAdv)).toBe(true);
    expect(v.ariaLabel).toContain("Sin diferencias de más de 3 puntos.");
    // the example quotes the highest figure, red first on ties: Golpeo 84
    expect(v.percentile).toContain("Que Prochazka tenga 84 en golpeo quiere decir que golpea mejor que 84 de cada 100");
  });

  it("falta un luchador: su lado va con «—» (null), sin notas ni eje destacado", () => {
    const v = view(RED, null);
    expect(v.hasRed).toBe(true);
    expect(v.hasBlue).toBe(false);
    expect(v.axes.every((a) => a.blue === null && a.note === null)).toBe(true);
    expect(v.maxIndex).toBeNull();
    expect(v.axes[0]).toMatchObject({ redAdv: true, redLead: false });
    expect(v.ariaLabel).toContain("Jamahal Stirling: sin datos.");
    expect(v.percentile).toContain("Que Prochazka tenga 84 en golpeo");
  });

  it("ejes en 0: la frase no dice «mejor que 0 de cada 100»", () => {
    const zero: SkillAxes = { striking: 0, grappling: 0, defense: 0, experience: 0, cardio: 0 };
    const v = view(zero, zero);
    expect(v.maxIndex).toBeNull();
    expect(v.percentile).toContain("Que Prochazka tenga 0 en golpeo quiere decir que es el último entre los luchadores del peso semipesado con datos");
  });

  it("valores 100: la frase no dice «mejor que 100 de cada 100»", () => {
    const top: SkillAxes = { striking: 100, grappling: 100, defense: 100, experience: 100, cardio: 100 };
    const v = view(top, BLUE);
    expect(v.maxIndex).toBe(1); // 100 vs 33: grappling (67) ties experience, first axis wins
    expect(v.percentile).toContain(
      "Que Prochazka tenga 100 en grappling quiere decir que ninguno de los luchadores del peso semipesado con datos le supera",
    );
  });

  it("falta un eje (dato corrupto): «—» en ese eje, el resto sigue", () => {
    const broken = { ...RED, defense: Number.NaN } as SkillAxes;
    const v = view(broken, BLUE);
    expect(v.axes[2]).toMatchObject({ red: null, blue: 72, note: null, redAdv: false, blueAdv: true });
    expect(v.maxIndex).toBe(3);
    expect(v.ariaLabel).toContain("defensa —");
  });
});


// Integration of the option A template (8-dic-2026): slot 7 «Quién es mejor en
// qué» opens with a headline written from the figures (mock-up opcion-a.html).
describe("radarHeadline", () => {
  const view = (red: SkillAxes | null, blue: SkillAxes | null, r = "Charles Oliveira", b = "Diego Lopes") =>
    buildRadarView(
      { red, blue, divisionLabel: "Peso ligero" },
      { name: r, short: r.split(" ").pop() as string },
      { name: b, short: b.split(" ").pop() as string },
    );
  const text = (h: ReturnType<typeof radarHeadline>) => h?.parts.map((p) => p.text).join("") ?? null;
  const OLIVEIRA: SkillAxes = { striking: 73, grappling: 79, defense: 41, experience: 97, cardio: 57 };

  it("Oliveira-Lopes, the mock-up's: «muy superior en el suelo: +25 en grappling», parity and the one axis Lopes wins", () => {
    const h = radarHeadline(view(OLIVEIRA, { striking: 73, grappling: 54, defense: 40, experience: 83, cardio: 70 }));
    expect(text(h)).toBe("Oliveira, muy superior en el suelo: +25 en grappling");
    expect(h?.parts.find((p) => p.b)).toEqual({ text: "+25", b: true, corner: "red" });
    expect(h?.sub).toBe(
      "Oliveira también le gana en experiencia (+14). En golpeo y defensa van parejos. Lopes solo le gana en cardio (+13).",
    );
  });

  it("Oliveira-Topuria: the blue leader in defence, his figure blue; the other one's two wins", () => {
    const h = radarHeadline(
      view(OLIVEIRA, { striking: 88, grappling: 69, defense: 71, experience: 77, cardio: 54 }, "Charles Oliveira", "Ilia Topuria"),
    );
    expect(text(h)).toBe("Topuria, muy superior en defensa: +30");
    expect(h?.parts.find((p) => p.b)?.corner).toBe("blue");
    // 🪤 3422 (review of 8-dic): the leader's OTHER edges are said too (golpeo +15).
    expect(h?.sub).toBe(
      "Topuria también le gana en golpeo (+15). En cardio van parejos. Oliveira le gana en grappling (+10) y experiencia (+20).",
    );
  });

  it("a gap under 20 is «por delante», and the other one winning nothing says so", () => {
    const h = radarHeadline(view({ striking: 70, grappling: 60, defense: 50, experience: 50, cardio: 50 }, { striking: 58, grappling: 58, defense: 50, experience: 50, cardio: 50 }));
    expect(text(h)).toBe("Oliveira, por delante de pie: +12 en golpeo");
    expect(h?.sub).toBe("En grappling, defensa, experiencia y cardio van parejos. Lopes no le gana en nada.");
  });

  it("nothing over the parity gap: «muy parejos», no figure in colour", () => {
    const h = radarHeadline(view(OLIVEIRA, OLIVEIRA));
    expect(text(h)).toBe("Muy parejos: ninguno saca más de 3 puntos en nada");
    expect(h?.parts.some((p) => p.b)).toBe(false);
    expect(h?.sub).toBeNull();
  });

  it("one side without figures: no headline (the notice says what is missing)", () => {
    expect(radarHeadline(view(OLIVEIRA, null))).toBeNull();
  });
});
