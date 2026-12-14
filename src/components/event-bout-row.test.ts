import { createElement, isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventBoutRow } from "@/components/event-bout-row";
import { PlateFace } from "@/components/plate-face";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// LAS CARAS DE LA FILA DE CARTELERA, pintadas en servidor (sin DOM: la
// geometría de verdad, a cada ancho, la miden e2e/portada-cartelera.spec.ts y
// e2e/evento-caras.spec.ts).
//
// El dueño, el 29-oct-2026, sobre el «Último evento» de la portada: «ponemos
// las fotos de las cabezas más grandes y nítidas»; y el 30-oct, la misma fila
// grande en la cartelera de /eventos/[id] y en /ufc-hoy. Las «Peleas
// canceladas» de la ficha se quedan con la pequeña (quién pide qué lo fija
// src/lib/bout-row-callsites.test.ts). n-27 (el dueño, 14-dic): las caras
// dejan el cuadradito y van en la placa inclinada, del color de su esquina en
// la grande y GRIS en las canceladas. Lo que se juzga aquí:
//   · La fila grande: 72 px en el móvil y 96 desde sm, con el original de
//     ufc.com en el srcset y un `sizes` EXACTO (el ancho al que se pinta la
//     foto, no el de la placa).
//   · El perdedor, en gris, y solo él; el ganador dice GANA. Hasta el 14-dic,
//     un anillo verde.
//   · Con rankings (eventos futuros), el #12 va pegado al nombre: el nombre de
//     la fila grande no lleva flex-1.
//   · La fila grande con lo que añade el marcador del directo de /en-vivo: el
//     panel de estadísticas abierto (el combate en curso), con resultado
//     (terminado) y con rankings (por empezar).
//   · El HTML de las dos filas, guardado en __snapshots__/: e2e/
//     diseno-viejo.spec.ts y e2e/evento-caras.spec.ts lo meten en la página de
//     verdad, porque navegando no se llega (hace falta una velada en marcha, o
//     un evento con canceladas).

// El estelar del UFC 333 (consulta de solo lectura del 29-oct-2026): cara de
// ufc.com del estilo event_results en la roja, de ESPN en la azul.
const VOLKANOVSKI =
  "https://www.ufc.com/images/styles/event_results_athlete_headshot/s3/2026-01/VOLKANOVSKI_ALEXANDER_BELT_01-31.png?itok=GscR5oi8";
const EVLOEV = "https://a.espncdn.com/i/headshots/mma/players/full/4029275.png";

function luchador(datos: Partial<EventBoutFighter>): EventBoutFighter {
  return {
    id: 1,
    name: "Alexander Volkanovski",
    nickname: "The Great",
    headshotUrl: VOLKANOVSKI,
    nationality: "Australia",
    wins: 27,
    losses: 4,
    draws: 0,
    rank: 0,
    heightCm: 168,
    reachCm: 182,
    stance: "Orthodox",
    birthDate: "1988-09-29",
    ...datos,
  };
}

const ESTELAR: EventBout = {
  fightId: 9001,
  weightClass: "Featherweight",
  method: "KO/TKO - Punches",
  endRound: 2,
  endTime: "4:54",
  scheduledRounds: 5,
  winnerId: 1,
  boutOrder: 1,
  cardSegment: "main",
  status: null,
  isTitleFight: true,
  oddsRed: 1.913,
  oddsBlue: 1.915,
  red: luchador({}),
  blue: luchador({
    id: 2,
    name: "Movsar Evloev",
    nickname: null,
    headshotUrl: EVLOEV,
    nationality: "Russia",
    wins: 19,
    losses: 1,
    rank: 1,
  }),
};

// El ancho al que se PINTA la cara de ufc.com (1,6:1, del alto de la placa):
// 72 × 1,6 = 115,2 y 96 × 1,6 = 153,6.
const SIZES_GRANDE = "(min-width: 640px) 154px, 116px";

type Cara = { caja: string; img: string };

/** La placa (el <span class="pf …"> de PlateFace) y el <img> de la cara de `nombre`. */
function cara(html: string, nombre: string): Cara {
  for (const [, caja, img] of html.matchAll(/<span class="(pf [^"]*)"[^>]*><span class="pf__cut"><div class="[^"]*"><img ([^>]*)>/g)) {
    if (img.includes(`alt="Foto de ${nombre}"`)) return { caja, img };
  }
  throw new Error(`no encuentro la cara de ${nombre}`);
}

function atributo(img: string, nombre: string): string | null {
  return new RegExp(`\\s?${nombre}="([^"]*)"`, "i").exec(` ${img}`)?.[1] ?? null;
}

function fila(props: Partial<Parameters<typeof EventBoutRow>[0]> = {}): string {
  return renderToStaticMarkup(createElement(EventBoutRow, { bout: ESTELAR, ...props }));
}

/** La línea del nombre de `nombre`: la clase de su <span> y el ranking que le
 *  sigue en el marcado (null si no lleva). */
function lineaDelNombre(html: string, nombre: string): { clase: string; rango: string | null } {
  const encontrado = new RegExp(
    `<span class="([^"]*)">${nombre}</span>(?:<span class="[^"]*">([^<]*)</span>)?`,
  ).exec(html);
  if (!encontrado) throw new Error(`no encuentro la línea del nombre de ${nombre}`);
  return { clase: encontrado[1], rango: encontrado[2] ?? null };
}

// El mismo combate antes de pelearse: sin ganador, sin método y sin bonos.
const SIN_PELEAR: EventBout = {
  ...ESTELAR,
  winnerId: null,
  method: null,
  endRound: null,
  endTime: null,
};

describe("la fila de cartelera grande (headshotSize «large»)", () => {
  it("🔴 la cara de ufc.com: 72 px en el móvil y 96 desde sm, con el original y su sizes exacto", () => {
    const { caja, img } = cara(fila({ headshotSize: "large" }), "Alexander Volkanovski");
    expect(caja.split(" ")).toEqual(expect.arrayContaining(["pf--red", "[--h:72px]", "sm:[--h:96px]"]));
    expect(caja).not.toMatch(/36px|48px|rounded|border/);
    expect(img).toContain('data-headshot-quality="hd"');
    expect(atributo(img, "srcset")).toBe(
      `${VOLKANOVSKI} 256w, https://www.ufc.com/images/2026-01/VOLKANOVSKI_ALEXANDER_BELT_01-31.png 500w`,
    );
    expect(atributo(img, "sizes")).toBe(SIZES_GRANDE);
  });

  it("🔴 la cara de ESPN (sin original que ofrecer): la misma caja grande", () => {
    const { caja, img } = cara(fila({ headshotSize: "large" }), "Movsar Evloev");
    expect(caja.split(" ")).toEqual(expect.arrayContaining(["pf--blue", "[--h:72px]", "sm:[--h:96px]"]));
    // Un PNG de 600×436: ya es nítido a 3x en una caja de 96. No hay srcset HD.
    expect(img).not.toContain('data-headshot-quality="hd"');
    expect(img).not.toContain("500w");
  });

  it("el perdedor en gris (placa y nombre), y solo él", () => {
    const html = fila({ headshotSize: "large" });
    expect(cara(html, "Alexander Volkanovski").caja).not.toContain("pf--dim");
    expect(cara(html, "Movsar Evloev").caja).toMatch(/(^| )pf--dim( |$)/);
    expect(html.match(/bout__n--lose/g)).toHaveLength(1);
    expect(html.indexOf("bout__n--lose")).toBeGreaterThan(html.indexOf(">Alexander Volkanovski<"));
    // Con la azul ganadora, el gris cambia de esquina.
    const azul = fila({ headshotSize: "large", bout: { ...ESTELAR, winnerId: 2 } });
    expect(cara(azul, "Movsar Evloev").caja).not.toContain("pf--dim");
    expect(cara(azul, "Alexander Volkanovski").caja).toMatch(/(^| )pf--dim( |$)/);
    expect(azul.indexOf("bout__n--lose")).toBeLessThan(azul.indexOf(">Alexander Volkanovski<"));
  });

  // d-2 (1-dic-2026): la portada ya no pinta esta fila («Resultados» usa
  // EventCardRow, src/components/home/last-event-section.test.ts). La fila
  // grande la siguen pidiendo /eventos/[id] en directo, /ufc-hoy y /en-vivo.

  // 🪤 Apilada (por debajo de lg) la línea del nombre ocupa la esquina entera,
  // y con flex-1 el nombre se estiraba hasta el otro lado: el «#12» acababa
  // debajo del VS, a 27-135 px de su nombre (medido en /eventos/1099 a 390 y a
  // 768 el 29-oct). La portada no lo tenía porque no enseña rankings.
  it("🔴 con rankings, el ranking va pegado al nombre: el nombre de la fila grande no lleva flex-1", () => {
    const html = fila({ headshotSize: "large", showRanks: true, bout: SIN_PELEAR });
    const roja = lineaDelNombre(html, "Alexander Volkanovski");
    const azul = lineaDelNombre(html, "Movsar Evloev");
    expect(roja.clase.split(" ")).not.toContain("flex-1");
    expect(azul.clase.split(" ")).not.toContain("flex-1");
    expect(roja.clase.split(" ")).toEqual(expect.arrayContaining(["min-w-0", "truncate"]));
    expect(azul.clase.split(" ")).toEqual(expect.arrayContaining(["min-w-0", "truncate"]));
    // El ranking sigue justo detrás del nombre (0 = campeón, «C»).
    expect(roja.rango).toBe("C");
    expect(azul.rango).toBe("#1");
  });
});

// Lo que /en-vivo le pone a la fila, con la fila GRANDE: el panel de
// estadísticas del combate en curso, que llega ABIERTO (panelDefaultOpen), y el
// resultado de los que ya acabaron. /en-vivo pinta la grande desde el 30-oct
// por la noche (el dueño). Aquí, cada estado del marcado, sin red ni base.
describe("la fila grande con lo del marcador del directo: en curso, terminado y por empezar", () => {
  const STATS = createElement("div", { "data-stats-en-vivo": "" }, "Golpes significativos");

  function cajasGrandes(html: string): void {
    for (const nombre of ["Alexander Volkanovski", "Movsar Evloev"]) {
      const { caja } = cara(html, nombre);
      expect(caja.split(" "), nombre).toEqual(expect.arrayContaining(["[--h:72px]", "sm:[--h:96px]"]));
    }
  }

  it("en curso: el panel de estadísticas llega abierto, encima de la comparativa", () => {
    const html = fila({
      headshotSize: "large",
      showRanks: true,
      bout: SIN_PELEAR,
      statsPanel: STATS,
      panelDefaultOpen: true,
    });
    cajasGrandes(html);
    expect(html).toContain('aria-label="Ver estadísticas y comparativa"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("grid-rows-[1fr]");
    expect(html.indexOf("data-stats-en-vivo")).toBeGreaterThan(-1);
    expect(html.indexOf("data-stats-en-vivo")).toBeLessThan(html.indexOf("Altura"));
    // La columna del chevron va FUERA del enlace: desplegar nunca navega.
    expect(html).toMatch(/<\/a><\/div><button type="button"/);
    expect(html).not.toContain("GANA");
    expect(lineaDelNombre(html, "Alexander Volkanovski").rango).toBe("C");
  });

  it("terminado: GANA, el perdedor en gris y el resultado en el centro; el panel, cerrado", () => {
    const html = fila({
      headshotSize: "large",
      showRanks: true,
      statsPanel: STATS,
      panelDefaultOpen: false,
    });
    cajasGrandes(html);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("grid-rows-[0fr]");
    expect(cara(html, "Movsar Evloev").caja).toMatch(/(^| )pf--dim( |$)/);
    expect(html).toMatch(/text-win">GANA</);
    expect(html).toContain("R2 · 4:54");
  });

  it("por empezar: sin panel de estadísticas, la comparativa plegada y los rankings pegados", () => {
    const html = fila({ headshotSize: "large", showRanks: true, bout: SIN_PELEAR });
    cajasGrandes(html);
    expect(html).toContain('aria-label="Ver comparativa física"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("pf--dim");
    expect(lineaDelNombre(html, "Movsar Evloev").rango).toBe("#1");
  });
});

describe("la fila de cartelera sin pedir nada (las «Peleas canceladas» de /eventos/[id])", () => {
  // n-27 (el dueño, 14-dic): la placa inclinada PEQUEÑA y en GRIS, discreta.
  const DEFAULT_CAJA = "pf pf--none [--h:36px] opacity-75 sm:[--h:48px]";

  // 🪤 BYTE A BYTE: el HTML de la fila, guardado en __snapshots__/. Cualquier
  // clase de más, de menos o en otro orden lo pone en rojo. Se regeneró el
  // 14-dic con n-27 (la de antes sigue en e2e/fixtures/fila-vieja.html, como
  // control del juez); no se regenera (`vitest -u`) para «arreglar» un rojo:
  // un rojo aquí es la fila cambiando, y hay que mirarla en el navegador.
  const SIN_FICHA = (f: EventBoutFighter): EventBoutFighter => ({
    ...f,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  });
  const CASOS: Record<string, Partial<Parameters<typeof EventBoutRow>[0]>> = {
    "con-comparativa": {},
    "con-rankings": { showRanks: true },
    "en-vivo-abierta": {
      showRanks: true,
      statsPanel: createElement("div", null, "stats"),
      panelDefaultOpen: true,
    },
    "sin-comparativa": {
      bout: { ...SIN_PELEAR, red: SIN_FICHA(ESTELAR.red), blue: SIN_FICHA(ESTELAR.blue) },
    },
  };
  for (const [caso, props] of Object.entries(CASOS)) {
    it(`el HTML no cambia ni un byte: ${caso}`, async () => {
      await expect(fila(props)).toMatchFileSnapshot(
        `./__snapshots__/event-bout-row.fila-de-siempre.${caso}.html`,
      );
    });
  }
  const GRANDES: Record<string, Partial<Parameters<typeof EventBoutRow>[0]>> = {
    // With a favourite who lost: its line is the widest of the centre.
    terminada: { bout: { ...ESTELAR, oddsRed: 3.4, oddsBlue: 1.38 } },
    "por-empezar": { showRanks: true, bout: SIN_PELEAR },
  };
  for (const [caso, props] of Object.entries(GRANDES)) {
    it(`la fila grande, guardada para las pruebas de navegador: ${caso}`, async () => {
      await expect(fila({ headshotSize: "large", ...props })).toMatchFileSnapshot(
        `./__snapshots__/event-bout-row.fila-grande.${caso}.html`,
      );
    });
  }

  it("el nombre sigue con flex-1", () => {
    const html = fila({ showRanks: true });
    expect(lineaDelNombre(html, "Alexander Volkanovski").clase).toBe("min-w-0 flex-1 truncate");
    expect(lineaDelNombre(html, "Movsar Evloev").clase).toBe("min-w-0 flex-1 truncate");
  });

  it("las caras siguen a 36/48 px, en placa gris y sin el original de ufc.com", () => {
    const html = fila({ bout: SIN_PELEAR });
    expect(cara(html, "Alexander Volkanovski").caja).toBe(DEFAULT_CAJA);
    expect(cara(html, "Movsar Evloev").caja).toBe(DEFAULT_CAJA);
    expect(html).not.toMatch(/pf--(red|blue)/);
    expect(html).not.toContain('data-headshot-quality="hd"');
    expect(html).not.toContain("500w");
  });

  it("también con el panel de estadísticas de /en-vivo abierto", () => {
    const html = fila({
      statsPanel: createElement("div", null, "stats"),
      panelDefaultOpen: true,
      showRanks: true,
    });
    expect(cara(html, "Alexander Volkanovski").caja).toBe(DEFAULT_CAJA);
    expect(html).not.toContain('data-headshot-quality="hd"');
  });

  // El HTML igual no basta: lo que la fila NO pide (el original de ufc.com y su
  // ancho) tampoco debe llegar a la cara, ni como undefined.
  it("🔴 la cara pequeña no pide ni quality ni sizes", () => {
    for (const props of [{}, { statsPanel: createElement("div", null, "stats"), panelDefaultOpen: true }]) {
      const caras = propsDeLasCaras(EventBoutRow({ bout: ESTELAR, ...props }));
      expect(caras).toHaveLength(2);
      for (const cara of caras) {
        expect(Object.keys(cara)).toEqual(["name", "headshotUrl", "division", "corner", "dim", "className"]);
      }
    }
  });
});

/** Las props con que la fila llama a PlateFace, buscadas en el árbol de
 *  elementos SIN pintarlo (en cualquier prop: la fila va en `row` del acordeón). */
function propsDeLasCaras(nodo: unknown): Record<string, unknown>[] {
  if (Array.isArray(nodo)) return nodo.flatMap(propsDeLasCaras);
  if (!isValidElement(nodo)) return [];
  const props = nodo.props as Record<string, unknown>;
  const propias = nodo.type === PlateFace ? [props] : [];
  return [...propias, ...Object.values(props).flatMap(propsDeLasCaras)];
}

// i8 «rotular»: a draw and a no contest have NO winner, and the row says so
// in words (also on mobile), instead of leaving two grey corners. The verdict
// comes from boutOutcome (lib/fight-result.ts), the same rule as the history.
describe("i8: empate y sin resultado en la fila", () => {
  const SIN_GANADOR = (method: string | null): EventBout => ({
    ...ESTELAR,
    winnerId: null,
    method,
  });

  it.each(["S-DEC", "M-DEC", "Other"])("%s sin ganador → EMPATE, sin GANA ni caras en gris", (method) => {
    for (const headshotSize of ["default", "large"] as const) {
      const html = fila({ headshotSize, bout: SIN_GANADOR(method) });
      expect(html).toContain("EMPATE");
      expect(html).not.toContain("SIN RESULTADO");
      expect(html).not.toContain("GANA");
      expect(html).not.toMatch(/pf--dim|bout__n--lose/);
    }
  });

  it.each(["CNC", "Overturned - Guillotine Choke", "NC"])(
    "%s → SIN RESULTADO, nunca EMPATE",
    (method) => {
      const html = fila({ headshotSize: "large", bout: SIN_GANADOR(method) });
      expect(html).toContain("SIN RESULTADO");
      expect(html).not.toContain("EMPATE");
      expect(html).not.toContain("GANA");
      expect(html).not.toMatch(/pf--dim|bout__n--lose/);
    },
  );

  it("el rótulo se ve también en el móvil: no va escondido con hidden", () => {
    const html = fila({ bout: SIN_GANADOR("S-DEC") });
    const span = /<span class="([^"]*)"[^>]*>EMPATE<\/span>/.exec(html);
    expect(span).not.toBeNull();
    expect(span![1].split(" ")).not.toContain("hidden");
  });

  it("sin ganador ni método (por pelear) no hay rótulo", () => {
    const html = fila({ bout: SIN_PELEAR });
    expect(html).not.toContain("EMPATE");
    expect(html).not.toContain("SIN RESULTADO");
  });

  it("ganador con method null: GANA y el otro en gris, sin rótulo", () => {
    const html = fila({ bout: { ...ESTELAR, method: null, endRound: null, endTime: null } });
    expect(html).toMatch(/text-win">GANA</);
    expect(cara(html, "Movsar Evloev").caja).toMatch(/(^| )pf--dim( |$)/);
    expect(html).not.toContain("EMPATE");
    expect(html).not.toContain("SIN RESULTADO");
  });
});

// rotulo-casas: the % chip is the bookmakers' favourite (cardPick), never the
// model's, and a line that rounds to 50 % / 50 % names nobody (#cuotas does
// the same on the fight page).
describe("rotulo-casas: el chip de favorito de la fila", () => {
  const conCuotas = (oddsRed: number | null, oddsBlue: number | null): string =>
    fila({ headshotSize: "large", bout: { ...SIN_PELEAR, oddsRed, oddsBlue } });

  it("1,60 / 2,40 → «Favorito de las casas: X · cuota 1.60»", () => {
    const html = conCuotas(1.6, 2.4);
    expect(html).toContain('title="Favorito de las casas: Alexander Volkanovski · cuota 1.60"');
    expect(html).toContain("60\u00a0%");
  });

  // The review of 14-dic: without its old pill, «EVLOEV 71%» right under the
  // result read as the winner. The word goes with the name, won or lost.
  it.each([
    [{ ...ESTELAR, oddsRed: 3.4, oddsBlue: 1.38 }, "Favorito", "Evloev"],
    [{ ...SIN_PELEAR, oddsRed: 1.6, oddsBlue: 2.4 }, "Favorito", "Volkanovski"],
    [{ ...SIN_PELEAR, weightClass: "Women's Flyweight", oddsRed: 1.6, oddsBlue: 2.4 }, "Favorita", "Volkanovski"],
  ])("🔴 el chip DICE que es el favorito: nunca un nombre a secas", (bout, palabra, apellido) => {
    for (const headshotSize of ["default", "large"] as const) {
      const chip = /<span class="bout__fav[^>]*>(.*?)<\/span><\/span>/.exec(fila({ headshotSize, bout }))?.[1] ?? "";
      expect(chip.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).toMatch(new RegExp(`^${palabra} ${apellido} \\d+ %$`));
    }
  });

  it.each([
    [1.92, 1.91],
    [2.0, 2.0],
  ])("%s / %s → Igualada, sin nombrar a nadie", (red, blue) => {
    const html = conCuotas(red, blue);
    expect(html).toContain('title="Favorito de las casas: ninguno, cuotas igualadas"');
    expect(html).toContain("Igualada");
    expect(html).not.toMatch(/title="Favorito de las casas: (Alexander|Movsar)/);
  });

  it("sin cuotas → sin chip", () => {
    const html = conCuotas(null, null);
    expect(html).not.toContain("Favorito de las casas");
    expect(html).not.toContain("Igualada");
  });

  it("«Favorito del mercado» no aparece en ningún render", () => {
    const renders = [
      conCuotas(1.6, 2.4),
      conCuotas(2.4, 1.6),
      conCuotas(1.92, 1.91),
      conCuotas(null, null),
      fila(),
      fila({ showRanks: true, statsPanel: createElement("div", null, "stats") }),
    ];
    for (const html of renders) expect(html).not.toContain("Favorito del mercado");
  });
});

// banderas (the owner, 6-dic, lifts F4): the live card of /eventos and /ufc-hoy
// drew only the flag, hidden on the phone. Now the flag and the country in
// Spanish in each corner, at every width, in the record's line.
describe("EventBoutRow: bandera + país en cada esquina", () => {
  it("Australia → «Australia», Russia → «Rusia», visible on the phone too", () => {
    const html = fila();
    expect(html).not.toContain("hidden sm:inline-block");
    expect(html).toMatch(/<span class="pais pais--s"><img class="pais__b" src="https:\/\/flagcdn\.com\/au\.svg"[^>]*\/><span class="pais__n">Australia<\/span><\/span>/);
    expect(html).toMatch(/<span class="pais pais--s"><img class="pais__b" src="https:\/\/flagcdn\.com\/ru\.svg"[^>]*\/><span class="pais__n">Rusia<\/span><\/span>/);
  });
});
