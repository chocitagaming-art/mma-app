import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RankingDivisionCard } from "@/components/ranking-division-card";
import type { RankingEntry } from "@/lib/types";

// LA ETIQUETA DEL CAMPEÓN EN /clasificacion, pintada en servidor (sin DOM: que
// «CAMPEONA» quepa a 360 px, en Chromium y en WebKit, lo mide
// e2e/clasificacion.spec.ts; que cada división real lleve la suya, contra la
// base, e2e/campeones-oro.spec.ts).
//
// El dueño, 30-oct-2026: «Campeona» a las campeonas también en la
// Clasificación, con la MISMA regla que ya usan las tarjetas de /fighters y del
// libra por libra (inferFighterGender de src/lib/fighter-silhouette.ts, que
// lee «women» en la división). Aquí la división es el slug del ranking
// («womens_bantamweight»), el mismo que la tarjeta ya le pasa a la silueta.

function campeon(datos: Partial<RankingEntry>): RankingEntry {
  return {
    rankPosition: 0,
    isChampion: true,
    rankChange: null,
    fighterId: 1,
    fighterName: "Kayla Harrison",
    headshotUrl: null,
    nationality: "United States",
    nickname: null,
    wins: 19,
    losses: 1,
    draws: 0,
    ...datos,
  };
}

/** Los textos «Campeón» / «Campeona» que pinta la tarjeta, en su orden. */
function etiquetas(division: string, nombre: string): string[] {
  const html = renderToStaticMarkup(
    createElement(RankingDivisionCard, {
      division: { division, label: "x", champion: campeon({ fighterName: nombre }), ranked: [] },
    }),
  );
  return html
    .split(/<[^>]+>/)
    .map((texto) => texto.trim())
    .filter((texto) => /^Campe(ón|ona)$/.test(texto));
}

describe("RankingDivisionCard: la etiqueta del campeón", () => {
  // Producción (a5d3ad2) decía «Campeón» sobre Kayla Harrison, Natalia Silva y
  // Mackenzie Dern: la línea era un texto fijo.
  it("dice «Campeona» en una división femenina", () => {
    expect(etiquetas("womens_bantamweight", "Kayla Harrison")).toEqual(["Campeona"]);
    expect(etiquetas("womens_strawweight", "Mackenzie Dern")).toEqual(["Campeona"]);
  });

  it("sigue diciendo «Campeón» en una masculina (control)", () => {
    expect(etiquetas("flyweight", "Joshua Van")).toEqual(["Campeón"]);
  });

  it("sin campeón (título vacante) no hay etiqueta", () => {
    const html = renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: { division: "womens_featherweight", label: "x", champion: null, ranked: [] },
      }),
    );
    expect(html).not.toMatch(/Campe(ón|ona)/);
  });
});

// Libra por libra: la placa dorada de una fila dice de qué división es
// campeón. En la femenina, «Campeona · Gallo», como la maqueta
// (final/clasificacion.html): el «(F)» de la barra de saltos sobraba al lado de
// «Campeona» (revisión de la Tanda 3, 28-nov).
describe("RankingDivisionCard: la placa de campeón en el libra por libra", () => {
  function placa(division: string, nombre: string): string {
    const reina = campeon({ fighterId: 7, fighterName: nombre });
    const champions = new Map([[7, { division, label: "x", champion: reina, ranked: [] }]]);
    const html = renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: {
          division: "womens_pound_for_pound",
          label: "x",
          champion: null,
          ranked: [{ ...reina, isChampion: false, rankPosition: 1 }],
        },
        champions,
      }),
    );
    const match = html.match(/<span class="plate plate--gold">(.*?)<\/span><\/span>/);
    return (match?.[1] ?? "").replace(/<[^>]+>/g, "");
  }

  it("dice «Campeona · Gallo», sin «(F)», en una división femenina", () => {
    expect(placa("womens_bantamweight", "Kayla Harrison")).toBe("Campeona · Gallo");
  });

  it("dice «Campeón · Wélter» en una masculina (control)", () => {
    expect(placa("welterweight", "Islam Makhachev")).toBe("Campeón · Wélter");
  });
});

// Libra por libra con foto de MEDIO CUERPO (opción B del dueño, 28-nov,
// final/v2/clasificacion-medio-cuerpo.html): cada fila del libra por libra
// lleva la foto de cuerpo de ufc.com (fighters.full_body_url, de la cabeza a
// medio muslo) recortada a medio cuerpo, así se ve el cinturón en los
// campeones. Las divisiones siguen con la cara. La caja de la foto va con
// width/height (460×700, la forma del fichero de ufc.com) para que no salte la
// página; las tres primeras filas, a la vista al llegar, sin lazy.
describe("RankingDivisionCard: el libra por libra con foto de medio cuerpo", () => {
  const CUERPO = "https://ufc.com/images/styles/athlete_bio_full_body/s3/2025-01/7/MAKHACHEV_ISLAM_L_BELT_01-18.png";

  function p4p(ranked: RankingEntry[]): string {
    return renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: { division: "mens_pound_for_pound", label: "x", champion: null, ranked },
        champions: new Map(),
      }),
    );
  }

  function fila(n: number, extra: Partial<RankingEntry> = {}): RankingEntry {
    return campeon({
      isChampion: false,
      rankPosition: n,
      fighterId: 100 + n,
      fighterName: `Luchador Numero${n}`,
      headshotUrl: "https://ufc.com/images/styles/event_results_athlete_headshot/s3/x.png",
      fullBodyUrl: `${CUERPO}?n=${n}`,
      nationality: "Russia",
      ...extra,
    });
  }

  /** Las <img> de cuerpo (class rk__body) de la tarjeta, en su orden. */
  function cuerpos(html: string): string[] {
    return html.match(/<img[^>]*class="rk__body"[^>]*>/g) ?? [];
  }

  it("cada fila pinta su full_body_url con la caja fija de 460×700 y oculta al lector", () => {
    const html = p4p([fila(1, { fighterName: "Islam Makhachev" })]);
    const [img] = cuerpos(html);
    expect(img, "la foto de cuerpo de la fila").toBeDefined();
    expect(img).toContain(`src="${CUERPO}?n=1"`);
    expect(img).toContain('width="460"');
    expect(img).toContain('height="700"');
    expect(img).toContain('alt="Foto de medio cuerpo de Islam Makhachev"');
    expect(html).toMatch(/<li[^>]*class="[^"]*\brk--mc\b/);
    expect(html).toMatch(/<span class="rk__ph rk__ph--mc"[^>]*aria-hidden="true"/);
  });

  it("las tres primeras filas cargan ya; de la cuarta en adelante, lazy", () => {
    const html = p4p(Array.from({ length: 6 }, (_, i) => fila(i + 1)));
    const carga = cuerpos(html).map((img) => img.match(/loading="(\w+)"/)?.[1]);
    expect(carga).toEqual(["eager", "eager", "eager", "lazy", "lazy", "lazy"]);
  });

  it("sin full_body_url, la cara recortada de siempre (sin hueco roto)", () => {
    const html = p4p([fila(1, { fullBodyUrl: null, fighterName: "Sin Cuerpo" })]);
    expect(cuerpos(html)).toEqual([]);
    expect(html).toMatch(/<img[^>]*alt="Foto de Sin Cuerpo"/);
  });

  it("sin ninguna foto, la silueta de la web", () => {
    const html = p4p([fila(1, { fullBodyUrl: null, headshotUrl: null, fighterName: "Nadie Nadie" })]);
    expect(cuerpos(html)).toEqual([]);
    expect(html).toMatch(/<img[^>]*alt="Silueta de Nadie Nadie \(sin foto\)"/);
  });

  it("la fila dice el apodo y el país también junto a la placa del campeón, como la maqueta", () => {
    const reina = fila(1, { fighterId: 7, fighterName: "Alexander Volkanovski", nickname: "The Great" });
    const html = renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: { division: "mens_pound_for_pound", label: "x", champion: null, ranked: [reina] },
        champions: new Map([[7, { division: "featherweight", label: "x", champion: reina, ranked: [] }]]),
      }),
    );
    expect(html).toContain('<span class="rk__nick">«The Great»</span>');
    const sub = html.match(/<span class="rk__sub">(.*?)<\/span><\/span><\/span>/)?.[1] ?? "";
    expect(sub.replace(/<[^>]+>/g, "")).toBe("Campeón · PlumaRusia");
  });

  it("las divisiones siguen con la cara, aunque haya foto de cuerpo (control)", () => {
    const html = renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: { division: "lightweight", label: "x", champion: null, ranked: [fila(1)] },
      }),
    );
    expect(cuerpos(html)).toEqual([]);
    expect(html).not.toContain("rk--mc");
    expect(html).not.toContain("rk__nick");
  });
});

// La placa tenue con la división de quien NO es campeón (maqueta aprobada,
// final/v2/clasificacion-medio-cuerpo.html: «Ligero» antes de «Georgia»).
describe("RankingDivisionCard: la división de cada fila del libra por libra", () => {
  const topuria = campeon({
    isChampion: false,
    rankPosition: 1,
    fighterId: 21,
    fighterName: "Ilia Topuria",
    nationality: "Georgia",
  });
  const sinDivision = campeon({ isChampion: false, rankPosition: 2, fighterId: 22, fighterName: "Sin Division", nationality: "Georgia" });

  function html(): string {
    return renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: { division: "mens_pound_for_pound", label: "x", champion: null, ranked: [topuria, sinDivision] },
        champions: new Map(),
        rankedDivisions: new Map([[21, { division: "lightweight", label: "Peso Ligero", champion: null, ranked: [topuria] }]]),
      }),
    );
  }

  it("quien no es campeón lleva la placa tenue con su división, antes del país", () => {
    const filas = html().match(/<span class="rk__sub">.*?<\/span><\/span><\/span>/g) ?? [];
    expect(filas[0]).toContain('<span class="plate plate--dim">Ligero</span>');
    expect((filas[0] ?? "").replace(/<[^>]+>/g, "")).toBe("LigeroGeorgia");
  });

  it("sin división encontrada, ninguna placa (solo la bandera y el país)", () => {
    const filas = html().match(/<span class="rk__sub">.*?<\/span><\/span><\/span>/g) ?? [];
    expect(filas[1]).not.toContain("plate");
    expect((filas[1] ?? "").replace(/<[^>]+>/g, "")).toBe("Georgia");
  });
});

// banderas (the owner, 6-dic, option 1 of banderas.html): in the divisions the
// row had only the flag (the country for the screen reader) and the champion's
// block only the flag; now the flag and the country in Spanish, on screen.
describe("RankingDivisionCard: bandera + país en las divisiones y en el campeón", () => {
  const html = () =>
    renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: {
          division: "womens_bantamweight",
          label: "x",
          champion: campeon({}),
          ranked: [campeon({ isChampion: false, rankPosition: 1, fighterId: 2, fighterName: "Julianna Pena", nationality: "England" })],
        },
      }),
    );

  it("el campeón: bandera, «Estados Unidos» y el récord", () => {
    const ch = html().match(/<span class="ch__rec">.*?<\/span><\/span>/)?.[0] ?? "";
    expect(ch).toMatch(/<span class="pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/us\.svg"[^>]*\/><span class="pais__n">Estados Unidos<\/span><\/span>/);
  });

  it("cada fila: bandera y país en pantalla (no solo para el lector)", () => {
    const fila = html().match(/<span class="rk__sub">.*?<\/span><\/span><\/span>/)?.[0] ?? "";
    expect(fila).toMatch(/<span class="pais pais--s rk__pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/gb-eng\.svg"[^>]*\/><span class="pais__n">Inglaterra<\/span><\/span>/);
    expect(fila).not.toContain('class="sr"');
  });
});

// d-8 (7-dic-2026, el dueño eligió la opción A de la maqueta
// https://claude.ai/artifact/J9syh3TWWrZWtHP367CMwr): el campeón SIN el cuadro
// gris de la web anterior. Recortado, más grande, de pie sobre una raya dorada
// que cruza la columna, como las tarjetas de /fighters.
describe("RankingDivisionCard: el campeón sin cuadro (d-8)", () => {
  const html = (headshotUrl: string | null) =>
    renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: { division: "flyweight", label: "x", champion: campeon({ headshotUrl }), ranked: [] },
      }),
    );
  const espn = "https://a.espncdn.com/i/headshots/mma/players/full/5120301.png";

  it("no pinta el cuadro (.ch__frame)", () => {
    expect(html(espn)).not.toContain("ch__frame");
  });

  it("el recorte entra entero, apoyado abajo (contain), no recortado por los lados (cover)", () => {
    const img = html(espn).match(/<img[^>]*alt="Foto de Kayla Harrison"[^>]*>/)?.[0] ?? "";
    expect(img).toMatch(/object-contain/);
    expect(img).toMatch(/object-bottom/);
    expect(img).not.toMatch(/object-cover/);
  });
});

describe("RankingDivisionCard: el tamaño de la foto del campeón que se pide (Codex sobre d-8)", () => {
  it("anuncia 190 px también en el móvil (se pinta hasta 190, antes se pedían 160)", () => {
    const html = renderToStaticMarkup(
      createElement(RankingDivisionCard, {
        division: {
          division: "flyweight",
          label: "x",
          champion: campeon({ headshotUrl: "https://a.espncdn.com/i/headshots/mma/players/full/5120301.png" }),
          ranked: [],
        },
      }),
    );
    const img = html.match(/<img[^>]*alt="Foto de Kayla Harrison"[^>]*>/)?.[0] ?? "";
    expect(img).toMatch(/sizes="\(max-width: 700px\) 190px, 198px"/);
  });
});
