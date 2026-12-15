import { describe, expect, it } from "vitest";

import {
  championsById,
  rankedDivisionById,
  divisionInSentence,
  joinNames,
  metaMovementHeadline,
  metaNumberOneNotice,
  movementHeadline,
  poundForPoundHeadline,
  unbeatenHeadline,
  type RankingHeadline,
} from "@/lib/ranking-headlines";
import type { HeadSeg } from "@/lib/headline-segs";
import type { DivisionRanking, RankingEntry } from "@/lib/types";

// Los titulares de /clasificacion (s22): cada uno dice un hecho leído del
// ranking, nunca una etiqueta. Datos inventados para la prueba.

let nextId = 1;
function entry(name: string, extra: Partial<RankingEntry> = {}): RankingEntry {
  return {
    rankPosition: 1,
    isChampion: false,
    rankChange: null,
    fighterId: nextId++,
    fighterName: name,
    headshotUrl: null,
    nationality: null,
    nickname: null,
    wins: 10,
    losses: 2,
    draws: 0,
    ...extra,
  };
}

function division(slug: string, label: string, ranked: RankingEntry[], champion: RankingEntry | null = null): DivisionRanking {
  return { division: slug, label, champion, ranked };
}

// «Entonación» B (28-nov): each figure in <b> carries its tone. [x] = the key
// figure (red), [oro:x] = a figure about belts (gold), [=x] = a figure that
// only frames another (plain ink). Before, a headline had ONE figure and no tone.
const segText = (segs: HeadSeg[] | null) =>
  segs
    ? segs
        .map((s) => (typeof s === "string" ? s : `[${s.tone === "belt" ? "oro:" : s.tone === "plain" ? "=" : ""}${s.b}]`))
        .join("")
    : null;
const text = (h: RankingHeadline) => segText(h.segs);
// clas-2: a record inside a sentence never breaks at its hyphens (word joiners).
const rec = (record: string) => record.replaceAll("-", "\u2060-\u2060");

describe("divisionInSentence y joinNames", () => {
  it("lee la división dentro de una frase", () => {
    expect(divisionInSentence(division("welterweight", "Peso Wélter", []))).toBe("wélter");
    expect(divisionInSentence(division("womens_flyweight", "Peso Mosca (F)", []))).toBe("mosca femenino");
  });
  it("une nombres con comas y una «y»", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B", "C"])).toBe("A, B y C");
  });
});

describe("movementHeadline", () => {
  it("cuenta la mayor subida y el movimiento entero, sin la libra por libra", () => {
    const h = movementHeadline([
      division("mens_pound_for_pound", "Libra por libra", [entry("No Cuenta", { rankChange: 9 })]),
      division("featherweight", "Peso Pluma", [
        entry("Uno Dos"),
        entry("Ana Gómez", { rankChange: -1 }),
        entry("Jean Silva", { rankChange: 2 }),
        entry("Diego Lopes", { rankChange: 1 }),
        entry("Steve Garcia", { rankChange: 4 }),
      ]),
      division("lightweight", "Peso Ligero", [entry("Nuevo Uno", { rankChange: 999 }), entry("Nuevo Dos", { rankChange: 900 })]),
    ]);
    // The mock-up (final/v2/entonacion-titulares.html, B): the climb AND the place it reaches in red,
    // the movement's figures in the lede in bold.
    expect(h && text(h)).toBe("Garcia sube [4] puestos, hasta el [#5] del pluma");
    expect(segText(h?.lede ?? null)).toBe("En la última actualización, [3] suben, [1] baja y [2] entran en el top 15 (Uno y Dos).");
  });
  it("sin subidas, lo dice", () => {
    const h = movementHeadline([division("flyweight", "Peso Mosca", [entry("A B")]), division("bantamweight", "Peso Gallo", [])]);
    expect(h && text(h)).toBe("[2] divisiones, sin cambios en la última actualización");
    expect(h?.lede).toBeNull();
  });
  it("sin divisiones, nada", () => {
    expect(movementHeadline([])).toBeNull();
  });
});

// [dat-1] The «Meta» ranking's headline (maqueta-pub/a.html, option A, chosen
// by the owner 15-dic): the same facts, «del Meta» in the lede, and a newcomer
// straight into a place at least as high as the biggest climb reaches is the
// headline (Diego Lopes, #1 of the lightweights on 12-dic, without a fight).
describe("metaMovementHeadline", () => {
  const lopes = { fighterId: 6682, fighterName: "Diego Lopes" };
  it("el que entra directo arriba es el titular, y si está en otra división se dice (el 12-dic)", () => {
    const h = metaMovementHeadline([
      division("featherweight", "Peso Pluma", [
        entry("Alexander Volkanovski"),
        entry("Diego Lopes", { ...lopes }),
        entry("Movsar Evloev", { rankChange: 2 }),
      ]),
      division("lightweight", "Peso Ligero", [
        entry("Diego Lopes", { ...lopes, rankChange: 999 }),
        entry("Ilia Topuria", { rankChange: -1 }),
        entry("Arman Tsarukyan", { rankChange: -1 }),
      ]),
    ]);
    expect(h && text(h)).toBe("Lopes entra directo al [#1] del ligero");
    expect(segText(h?.lede ?? null)).toBe(
      "En la última actualización del Meta, [1] sube, [2] bajan y [1] entra en el top 15 (Lopes). Lopes sigue, además, [#2] del pluma.",
    );
  });
  it("una subida que llega más arriba que el que entra gana, como en el de periodistas", () => {
    const h = metaMovementHeadline([
      division("featherweight", "Peso Pluma", [entry("A Uno"), entry("Jean Silva", { rankChange: 3 }), entry("C Tres"), entry("Nuevo Cuatro", { rankChange: 999 })]),
    ]);
    expect(h && text(h)).toBe("Silva sube [3] puestos, hasta el [#2] del pluma");
    expect(segText(h?.lede ?? null)).toBe("En la última actualización del Meta, [1] sube, [0] bajan y [1] entra en el top 15 (Cuatro).");
  });
  it("sin nadie nuevo: el titular de siempre, con «del Meta»", () => {
    const h = metaMovementHeadline([division("featherweight", "Peso Pluma", [entry("A Uno"), entry("Jean Silva", { rankChange: 1 })])]);
    expect(h && text(h)).toBe("Silva sube [1] puesto, hasta el [#2] del pluma");
    expect(segText(h?.lede ?? null)).toBe("En la última actualización del Meta, [1] sube y [0] bajan.");
  });
  it("sin movimientos: lo dice, del Meta", () => {
    const h = metaMovementHeadline([division("flyweight", "Peso Mosca", [entry("A B")])]);
    expect(h && text(h)).toBe("[1] división, sin cambios en la última actualización del Meta");
  });
  it("el que entra y no está en otra división: sin la frase de «además»", () => {
    const h = metaMovementHeadline([division("lightweight", "Peso Ligero", [entry("Nuevo Uno", { rankChange: 999 })])]);
    expect(h && text(h)).toBe("Uno entra directo al [#1] del ligero");
    expect(segText(h?.lede ?? null)).toBe("En la última actualización del Meta, [0] suben, [0] bajan y [1] entra en el top 15 (Uno).");
  });
  it("el de periodistas no cambia: movementHeadline sigue igual (la prueba de arriba)", () => {
    const divisions = [division("lightweight", "Peso Ligero", [entry("Nuevo Uno", { rankChange: 999 })])];
    expect(movementHeadline(divisions) && text(movementHeadline(divisions)!)).toBe(
      "[1] división, sin cambios en la última actualización",
    );
  });
});

describe("poundForPoundHeadline", () => {
  // Campeones de mentira, uno por división, para montar las listas.
  function campeones(n: number) {
    const slugs = ["flyweight", "bantamweight", "featherweight", "lightweight", "welterweight", "middleweight"];
    const list = slugs.slice(0, n).map((slug, i) => entry(`Campeon Numero${i + 1}`, { wins: 20 + i, losses: 1 }));
    return { list, divisiones: list.map((c, i) => division(slugs[i], `Peso ${i}`, [], c)) };
  }
  const reina = () =>
    division("womens_pound_for_pound", "Libra por libra femenino", [entry("Kayla Harrison", { wins: 19, losses: 1 })]);

  it("cuenta la racha de cinturones desde el #1 con una excepción dentro, y la nombra (como la maqueta)", () => {
    const { list: [c1, c2, c3, c4, c5], divisiones } = campeones(5);
    const men = division("mens_pound_for_pound", "Libra por libra", [
      { ...c1 },
      { ...c2 },
      entry("Ilia Topuria", { wins: 17, losses: 0 }),
      { ...c3 },
      { ...c4 },
      { ...c5 },
      entry("Islam Makhachev", { wins: 28, losses: 1 }),
      entry("Otro Aspirante"),
    ]);
    const h = poundForPoundHeadline(men, reina(), championsById(divisiones));
    // Belts: the figure in gold, and the 6 that frames it in bold plain ink (the mock-up's «neutro»).
    expect(h && text(h)).toBe("[oro:5] de los [=6] primeros llevan cinturón");
    expect(segText(h?.lede ?? null)).toBe(`La excepción: Topuria. En el femenino manda Kayla Harrison, con ${rec("19-1-0")}.`);
  });
  it("si los primeros son todos campeones, la racha entera, sin excepción", () => {
    const { list: [c1, c2, c3], divisiones } = campeones(3);
    const men = division("mens_pound_for_pound", "Libra por libra", [
      { ...c1, wins: 17, losses: 0 },
      { ...c2 },
      { ...c3 },
      entry("Sin Cinturon"),
      entry("Tampoco Cinturon"),
    ]);
    const h = poundForPoundHeadline(men, undefined, championsById(divisiones));
    expect(h && text(h)).toBe("Los [oro:3] primeros llevan cinturón");
    expect(segText(h?.lede ?? null)).toBe(`El número 1 es Campeon Numero1, con ${rec("17-0-0")}.`);
  });
  it("sin racha (menos de 2 cinturones arriba), cuenta los cinturones de toda la lista", () => {
    const { list: [c1], divisiones } = campeones(1);
    const men = division("mens_pound_for_pound", "Libra por libra", [
      entry("Ilia Topuria", { wins: 17, losses: 0 }),
      entry("Islam Makhachev", { wins: 28, losses: 1 }),
      { ...c1 },
    ]);
    const h = poundForPoundHeadline(men, reina(), championsById(divisiones));
    expect(h && text(h)).toBe("[oro:1] de los [=3] lleva cinturón");
    expect(segText(h?.lede ?? null)).toBe(
      `El número 1 es Ilia Topuria, con ${rec("17-0-0")}. En el femenino manda Kayla Harrison, con ${rec("19-1-0")}.`,
    );
  });
  it("sin lista, nada", () => {
    expect(poundForPoundHeadline(undefined, undefined, new Map())).toBeNull();
  });
});

describe("unbeatenHeadline", () => {
  it("nombra a los aspirantes invictos con su récord y su puesto", () => {
    const h = unbeatenHeadline(
      [
        division("welterweight", "Peso Wélter", [entry("A A"), entry("B B"), entry("Michael Morales", { wins: 19, losses: 0 })]),
        division("light_heavyweight", "Peso Semipesado", [entry("Sin Peleas", { wins: 0, losses: 0 })]),
      ],
      false,
    );
    expect(h && text(h)).toBe("[1] aspirante sigue invicto");
    expect(segText(h?.lede ?? null)).toBe(`Michael Morales (${rec("19-0-0")}, #3 del wélter).`);
  });
  it("en femenino, «invictas»", () => {
    const h = unbeatenHeadline(
      [division("womens_flyweight", "Peso Mosca (F)", [entry("A", { losses: 0 }), entry("B", { losses: 0 })])],
      true,
    );
    expect(h && text(h)).toBe("[2] aspirantes siguen invictas");
  });
  it("sin invictos, nada", () => {
    expect(unbeatenHeadline([division("flyweight", "Peso Mosca", [entry("A")])], false)).toBeNull();
  });
});

// La división de cada fila del libra por libra que NO es campeona: la placa
// tenue de final/v2/clasificacion-medio-cuerpo.html («Ligero» junto al país).
describe("rankedDivisionById", () => {
  it("cada luchador, a la división en la que está clasificado (sin las libra por libra)", () => {
    const topuria = entry("Ilia Topuria", { rankPosition: 1 });
    const merab = entry("Merab Dvalishvili", { rankPosition: 2 });
    const campeonLigero = entry("Campeon Ligero");
    const mapa = rankedDivisionById([
      division("mens_pound_for_pound", "Libra por libra", [topuria, merab]),
      division("lightweight", "Peso Ligero", [topuria], campeonLigero),
      division("bantamweight", "Peso Gallo", [merab]),
    ]);
    expect(mapa.get(topuria.fighterId!)?.division).toBe("lightweight");
    expect(mapa.get(merab.fighterId!)?.division).toBe("bantamweight");
    expect(mapa.get(campeonLigero.fighterId!)?.division).toBe("lightweight");
  });
  it("si sale en dos divisiones, manda la de mejor puesto", () => {
    const doble = entry("Doble Division", { rankPosition: 9 });
    const mapa = rankedDivisionById([
      division("welterweight", "Peso Wélter", [{ ...doble, rankPosition: 9 }]),
      division("middleweight", "Peso Medio", [{ ...doble, rankPosition: 3 }]),
    ]);
    expect(mapa.get(doble.fighterId!)?.division).toBe("middleweight");
  });
});

// [dat-1] El aviso de arriba de /clasificacion en «Periodistas» (el dueño,
// 15-dic: teme que nadie pulse el interruptor): un nº 1 del Meta que en el de
// periodistas no es nº 1 de esa división. Si hay varios, el más llamativo: el
// que entra nuevo directo al nº 1; si no, la división de más peso; si empatan,
// la primera de la página.
describe("metaNumberOneNotice", () => {
  const lopes = { fighterId: 6682 };
  it("el nº 1 nuevo del Meta (12-dic): Lopes, que entra directo al nº 1 del ligero", () => {
    const n = metaNumberOneNotice(
      [
        division("mens_pound_for_pound", "Libra por libra", [entry("Islam Makhachev")]),
        division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: 5828 })]),
      ],
      [division("lightweight", "Peso Ligero", [entry("Diego Lopes", { ...lopes, rankChange: 999 }), entry("Ilia Topuria", { fighterId: 5828 })])],
    );
    expect(n).toEqual({ fighterName: "Diego Lopes", division: "lightweight", inSentence: "ligero", anchor: "peso-ligero", isNew: true, others: 0 });
  });
  it("los mismos nº 1 en los dos (por id, aunque el nombre se escriba distinto): ningún aviso", () => {
    expect(
      metaNumberOneNotice(
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: 5828 })])],
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria Jr", { fighterId: 5828 })])],
      ),
    ).toBeNull();
  });
  it("sin id, por el nombre", () => {
    expect(
      metaNumberOneNotice(
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: null })])],
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: null })])],
      ),
    ).toBeNull();
  });
  it("sin Meta, o sin la división en el de periodistas, o una lista vacía: nada", () => {
    const media = [division("lightweight", "Peso Ligero", [entry("Ilia Topuria")])];
    expect(metaNumberOneNotice(media, [])).toBeNull();
    expect(metaNumberOneNotice(media, [division("welterweight", "Peso Wélter", [entry("Carlos Prates")])])).toBeNull();
    expect(metaNumberOneNotice(media, [division("lightweight", "Peso Ligero", [])])).toBeNull();
  });
  it("varios: manda el que entra nuevo al nº 1 aunque sea más ligero, y cuenta los demás", () => {
    const n = metaNumberOneNotice(
      [
        division("flyweight", "Peso Mosca", [entry("Alexandre Pantoja")]),
        division("lightweight", "Peso Ligero", [entry("Ilia Topuria")]),
        division("heavyweight", "Peso Pesado", [entry("Tom Aspinall")]),
      ],
      [
        division("flyweight", "Peso Mosca", [entry("Manel Kape")]),
        division("lightweight", "Peso Ligero", [entry("Diego Lopes", { rankChange: 999 })]),
        division("heavyweight", "Peso Pesado", [entry("Otro Pesado", { rankChange: 2 })]),
      ],
    );
    expect(n).toMatchObject({ fighterName: "Diego Lopes", division: "lightweight", isNew: true, others: 2 });
  });
  it("sin nadie nuevo: la división de más peso (el pesado masculino pesa más que cualquier femenina)", () => {
    const n = metaNumberOneNotice(
      [
        division("welterweight", "Peso Wélter", [entry("Ian Machado Garry")]),
        division("light_heavyweight", "Peso Semipesado", [entry("Magomed Ankalaev")]),
        division("womens_bantamweight", "Peso Gallo (F)", [entry("Amanda Nunes")]),
      ],
      [
        division("welterweight", "Peso Wélter", [entry("Carlos Prates")]),
        division("light_heavyweight", "Peso Semipesado", [entry("Alex Pereira")]),
        division("womens_bantamweight", "Peso Gallo (F)", [entry("Joselyne Edwards")]),
      ],
    );
    expect(n).toMatchObject({ fighterName: "Alex Pereira", division: "light_heavyweight", inSentence: "semipesado", anchor: "peso-semipesado", isNew: false, others: 2 });
  });
  it("mismo peso (mosca y mosca femenino): la primera de la página", () => {
    const n = metaNumberOneNotice(
      [
        division("flyweight", "Peso Mosca", [entry("Alexandre Pantoja")]),
        division("womens_flyweight", "Peso Mosca (F)", [entry("Valentina Shevchenko")]),
      ],
      [
        division("womens_flyweight", "Peso Mosca (F)", [entry("Natalia Silva")]),
        division("flyweight", "Peso Mosca", [entry("Manel Kape")]),
      ],
    );
    expect(n).toMatchObject({ fighterName: "Natalia Silva", inSentence: "mosca femenino", anchor: "peso-mosca-femenino", others: 1 });
  });
  // Codex (15-dic): a snapshot that lacks a division's #1 (it starts at the
  // #2) must not announce that #2 as «ya es nº1».
  it("un Meta sin su puesto 1 en una división (empieza en el 2): no anuncia al nº 2 como nº 1", () => {
    expect(
      metaNumberOneNotice(
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: 1 })])],
        [division("lightweight", "Peso Ligero", [entry("Arman Tsarukyan", { fighterId: 4, rankPosition: 2 })])],
      ),
    ).toBeNull();
    // Y la que sí lo trae, en el mismo Meta, cuenta sola (others: 0).
    const n = metaNumberOneNotice(
      [
        division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: 1 })]),
        division("welterweight", "Peso Wélter", [entry("Ian Machado Garry", { fighterId: 5 })]),
      ],
      [
        division("lightweight", "Peso Ligero", [entry("Arman Tsarukyan", { fighterId: 4, rankPosition: 2 })]),
        division("welterweight", "Peso Wélter", [entry("Carlos Prates", { fighterId: 6 })]),
      ],
    );
    expect(n).toMatchObject({ fighterName: "Carlos Prates", division: "welterweight", others: 0 });
  });
  it("con la división en «Periodistas» pero su lista vacía (o sin su nº 1): no hay noticia", () => {
    expect(
      metaNumberOneNotice(
        [division("lightweight", "Peso Ligero", [])],
        [division("lightweight", "Peso Ligero", [entry("Diego Lopes", { rankChange: 999 })])],
      ),
    ).toBeNull();
    expect(
      metaNumberOneNotice(
        [division("lightweight", "Peso Ligero", [entry("Arman Tsarukyan", { rankPosition: 2 })])],
        [division("lightweight", "Peso Ligero", [entry("Diego Lopes", { rankChange: 999 })])],
      ),
    ).toBeNull();
  });
  it("el campeón no cuenta: solo el nº 1 de la lista", () => {
    expect(
      metaNumberOneNotice(
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: 1 })], entry("Justin Gaethje", { fighterId: 2 }))],
        [division("lightweight", "Peso Ligero", [entry("Ilia Topuria", { fighterId: 1 })], entry("Otro Campeon", { fighterId: 3 }))],
      ),
    ).toBeNull();
  });
});
