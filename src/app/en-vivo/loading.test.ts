import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Link from "next/link";
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import LivePageLoading from "@/app/en-vivo/loading";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { LiveBoutRow } from "@/components/live/live-bout-row";
import { LIVE_ROW_LAYOUT } from "@/components/live/live-row-layout";
import { cardPick } from "@/lib/event-card";
import { LIVE_PLAYER_COLUMN } from "@/lib/live-player-column";
import type { LiveRow } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// THE SKELETON OF /en-vivo (tanda 6b, piece B7 + amendment 14 of plan-t6b).
//
// /en-vivo now draws its own row (LiveBoutRow, final/v2/directo.html: the 150 px
// state column, the corner marks, a 40/36 px face in every row) and, above the
// card, the block AHORA (header, state line, the duel and the player). The
// skeleton copies both, with the system's .sk blocks (the shine of
// retransmision.css §17 runs on them) and NO <h1>:
// - each skeleton row has the SAME boxes as LiveBoutRow, from LIVE_ROW_LAYOUT,
//   so directo-fila.css lays them out alike and the card does not jump;
// - the block AHORA is reserved with its height (the duel's stage and the
//   player's 16:9 box), so the video does not jump when the page arrives.
// It replaces the four `it` that pinned the old big row (ROW_LAYOUTS.large).

type El = ReactElement<{ className?: string; children?: unknown; [k: string]: unknown }>;
type Nodo = { el: El; padres: Nodo[] };

/** Components that are walked as elements (their children), never called: they use hooks. */
const OPACOS = new Set<unknown>([Link, FighterHeadshot]);

function elementos(raiz: unknown, padres: Nodo[] = []): Nodo[] {
  if (Array.isArray(raiz)) return raiz.flatMap((hijo) => elementos(hijo, padres));
  if (!isValidElement(raiz)) return [];
  if (typeof raiz.type === "function" && !OPACOS.has(raiz.type)) {
    return elementos((raiz.type as (props: unknown) => unknown)(raiz.props), padres);
  }
  const nodo: Nodo = { el: raiz as El, padres };
  return [nodo, ...elementos(nodo.el.props.children, [...padres, nodo])];
}

/** A component's element, called down to the element it draws (opaque ones stay). */
function resolver(el: El): El {
  let actual: unknown = el;
  while (isValidElement(actual) && typeof actual.type === "function" && !OPACOS.has(actual.type)) {
    actual = (actual.type as (props: unknown) => unknown)(actual.props);
  }
  return actual as El;
}

function hijos(el: El): El[] {
  const lista = ([] as unknown[]).concat(el.props.children ?? []).flat(Infinity);
  return (lista.filter(isValidElement) as El[]).map(resolver).filter(isValidElement) as El[];
}

function clases(el: El): string[] {
  return (el.props.className ?? "").split(/\s+/).filter(Boolean);
}

const tiene = (el: El, cls: string) => cls.split(" ").every((c) => clases(el).includes(c));

/** The class list of each child of a row, as the boxes of the grid. */
function cajas(fila: El): string[] {
  return hijos(fila).map((h) => clases(h).join(" "));
}

/** The real row, to compare against: a pending fight (what the skeleton stands for). */
function filaReal(): El {
  const f = (id: number, name: string): EventBoutFighter => ({
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 1,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  });
  const bout: EventBout = {
    fightId: 1,
    weightClass: "Lightweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: 1,
    cardSegment: "prelims",
    status: null,
    isTitleFight: false,
    oddsRed: 1.5,
    oddsBlue: 2.6,
    red: f(1, "Uno Rojo"),
    blue: f(2, "Dos Azul"),
  };
  const row: LiveRow = {
    bout,
    state: "pending",
    confirmed: false,
    outcome: null,
    pick: cardPick(bout),
    position: 1,
    total: 12,
    clock: null,
    endedAt: null,
  };
  const fila = elementos(createElement(LiveBoutRow, { row })).find((n) => n.el.props["data-testid"] === "bout-row");
  expect(fila, "LiveBoutRow draws no bout-row").toBeDefined();
  return fila!.el;
}

const CSS = readFileSync(fileURLToPath(new URL("./directo-fila.css", import.meta.url)), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** directo-fila.css + the system's sheet (.res and the .carga blocks live there). */
const CSS_TODO =
  CSS +
  readFileSync(fileURLToPath(new URL("../retransmision.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

describe("el esqueleto de /en-vivo", () => {
  const arbol = elementos(LivePageLoading());
  const filas = arbol.filter((n) => n.el.props["data-skeleton-row"] != null);

  it("tiene filas de cartelera, dentro del tablero de la fila del directo", () => {
    expect(filas.length).toBeGreaterThanOrEqual(4);
    for (const fila of filas) {
      const tablero = fila.padres.at(-2);
      expect(tablero && tiene(tablero.el, LIVE_ROW_LAYOUT.board), "sin el ol.board--dir").toBe(true);
      expect(fila.padres.at(-1)?.el.type).toBe("li");
    }
  });

  it("🔴 cada fila, con las cajas de LiveBoutRow (LIVE_ROW_LAYOUT): estado, roja, vs, azul e info", () => {
    const real = filaReal();
    const esperado = cajas(real).map((c) => c.split(" ").filter((x) => !/^(win|lose)$/.test(x)).join(" "));
    expect(esperado).toEqual([
      LIVE_ROW_LAYOUT.state,
      LIVE_ROW_LAYOUT.corner.r,
      LIVE_ROW_LAYOUT.vs,
      LIVE_ROW_LAYOUT.corner.b,
      LIVE_ROW_LAYOUT.info,
    ]);
    for (const fila of filas) {
      expect(tiene(fila.el, LIVE_ROW_LAYOUT.row)).toBe(true);
      expect(cajas(fila.el)).toEqual(esperado);
      // The same column grid as the real row: the state class of a pending one.
      expect(clases(fila.el)).toContain("fr--pend");
    }
  });

  it("🔴 cada esquina, con la columna de la marca, la caja de la cara (40/36 px, la regla de la fila) y el nombre", () => {
    // The mark lives in its fixed slot (LIVE_ROW_LAYOUT.mark, 5-dic): a loose mark in the skeleton
    // would put its face and name ~16 px off the real row's, so the slot is named apart here.
    const pieza = (h: El) =>
      tiene(h, LIVE_ROW_LAYOUT.mark)
        ? "columna"
        : tiene(h, LIVE_ROW_LAYOUT.face)
          ? "cara"
          : tiene(h, LIVE_ROW_LAYOUT.name)
            ? "nombre"
            : "marca suelta";
    const real = filaReal();
    const esquinaReal = hijos(real)[1];
    const ordenReal = hijos(esquinaReal).map(pieza);
    expect(ordenReal).toEqual(["columna", "cara", "nombre"]);
    // The real row's slot holds one mark (the corner dot of a pending fight).
    expect(hijos(hijos(esquinaReal)[0])).toHaveLength(1);
    let caras = 0;
    for (const fila of filas) {
      const [, roja, , azul] = hijos(fila.el);
      for (const esquina of [roja, azul]) {
        const orden = hijos(esquina).map(pieza);
        expect(orden).toEqual(ordenReal);
        // The skeleton's slot holds one grey .res box (the V/D box's size), nothing else.
        expect(hijos(hijos(esquina)[0]).map((h) => clases(h))).toEqual([expect.arrayContaining(["sk", "res"])]);
        const cara = hijos(esquina)[1];
        // The face box holds one grey block that fills it.
        expect(hijos(cara).map((h) => clases(h))).toEqual([expect.arrayContaining(["sk"])]);
        caras++;
      }
    }
    expect(caras).toBe(filas.length * 2);
  });

  it("🔴 sin hover ni desplegable (no son enlaces ni botones, D3)", () => {
    for (const nodo of arbol) {
      expect(nodo.el.type, "un enlace en el esqueleto").not.toBe("a");
      expect(nodo.el.type, "un Link en el esqueleto").not.toBe(Link);
      expect(nodo.el.type, "un botón en el esqueleto").not.toBe("button");
    }
    for (const fila of filas) expect(fila.el.type).toBe("div");
    // The board of the skeleton switches off the row's hover background.
    expect(filas.every((f) => tiene(f.padres.at(-2)!.el, "board--sk"))).toBe(true);
    expect(CSS).toMatch(/\.dir \.board--sk \.fr:hover\s*\{[^}]*background:\s*none/);
  });

  // P0-4, third pass (2-dic, review): the skeleton's monitor sat 26-105 px
  // above the real player (the ticker's 45 px band was missing, .dks__top was
  // not .ev's height and, on the tablet, the monitor did not bleed to the
  // edges), so the video jumped when the page arrived. The block AHORA is now
  // the PAGE's own boxes (.ahora > .wrap.ahora__g: .ev, .st, the duel's area,
  // .tvw, the odds' area) after a .ticker band, and directo-pagina.css lays it
  // out as the page at every width. e2e/directo-estados measures it.
  const PAGINA = readFileSync(fileURLToPath(new URL("./page.tsx", import.meta.url)), "utf8");
  const LOADING = readFileSync(fileURLToPath(new URL("./loading.tsx", import.meta.url)), "utf8");
  const EMBED = readFileSync(fileURLToPath(new URL("../../components/event-live-embed.tsx", import.meta.url)), "utf8");
  const DUELO = readFileSync(fileURLToPath(new URL("./directo-duelo.css", import.meta.url)), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

  it("🔴 enmienda 14 + P0-4: el bloque AHORA es el de la página (.ahora__g), tras la banda de la cinta", () => {
    const raiz = arbol[0];
    const [cinta, ahora] = hijos(raiz.el);
    expect(clases(cinta), "la banda de la cinta, antes de AHORA").toEqual(["ticker", "dks__tk"]);
    expect(cinta.props["aria-hidden"]).toBe("true");
    expect(clases(ahora)).toEqual(["ahora", "air", "dks"]);
    const [rejilla] = hijos(ahora);
    expect(clases(rejilla)).toEqual(["wrap", "ahora__g"]);
    // The page's own order: the ticker before .ahora.air > .wrap.ahora__g.
    expect(PAGINA.indexOf("<LiveTicker")).toBeGreaterThan(-1);
    expect(PAGINA.indexOf("<LiveTicker")).toBeLessThan(PAGINA.indexOf('className="ahora air"'));
    expect(PAGINA).toContain('<div className="wrap ahora__g">');
    // Its cells, in the page's order: the event, the state line, the duel, the player, the odds.
    expect(hijos(rejilla).map((h) => clases(h)[0])).toEqual(["ev", "st", "dks__stage", "tvw", "dks__side"]);
    const tvw = hijos(rejilla)[3];
    // The monitor sits in the player's own column (P0-4, fourth pass): at 769-900 px .tvw bleeds
    // to the edges but the player stays in its 768 px column, centred, so a bare monitor was
    // wider and taller (900 × 506 against 768 × 432) and off to the left.
    const [columna] = hijos(tvw);
    expect(hijos(tvw)).toHaveLength(1);
    expect(clases(columna)).toEqual(`mx-auto w-full ${LIVE_PLAYER_COLUMN.page}`.split(" "));
    expect(hijos(columna).map((h) => clases(h))).toEqual([["sk", "dks__mon"]]);
    // …the very column the embed draws on /en-vivo (its default, «page»).
    expect(EMBED).toContain('column = "page"');
    expect(EMBED).toContain("<div className={`mx-auto w-full ${LIVE_PLAYER_COLUMN[column]}`}>");
    expect(PAGINA).not.toMatch(/<EventLiveEmbed[^>]*column=/);
    // .ev with the real boxes: the h1's line and the meta (one .sk--l each), the side's counts and plate.
    const ev = hijos(rejilla)[0];
    const [izq, lado] = hijos(ev);
    const [h, meta] = hijos(izq);
    expect(clases(h)).toEqual(["ev__h"]);
    expect(h.type).not.toBe("h1");
    expect(hijos(h).map((x) => clases(x).includes("sk--l"))).toEqual([true, true, true]);
    expect(clases(meta)).toEqual(["ev__meta"]);
    expect(hijos(meta).length).toBe(3);
    expect(clases(lado)).toEqual(["ev__side"]);
    expect(hijos(lado).filter((x) => tiene(x, "ev__cnt")).length).toBe(2);
    // Before the card.
    expect(arbol.indexOf(arbol.find((n) => n.el === ahora)!)).toBeLessThan(arbol.indexOf(filas[0]));
    // The heights: the duel's stage (420 px wide, the phone's real duel in combate) and the 16:9 monitor.
    expect(CSS).toMatch(/\.dir \.dks__stage\s*\{[^}]*grid-area:\s*duel[^}]*min-height:\s*420px/);
    // On the phone the stage reserves the duel's OWN rule (--dir-duel-h, directo-duelo.css: its
    // lines plus the XL figure, which grows with 8vw from 800 px), never a number of its own:
    // 322.4 px left the monitor 8 px high at 900 px, where the real duel is 330.4.
    expect(CSS).toMatch(/@media \(max-width:\s*900px\)\s*\{[\s\S]*?\.dir \.dks__stage\s*\{[^}]*min-height:\s*var\(--dir-duel-h\)/);
    const movil = CSS.slice(CSS.indexOf("@media (max-width: 900px)"));
    expect(movil.match(/\.dir \.dks__stage\s*\{([^}]*)\}/)?.[1], "the phone's stage with a height of its own").not.toMatch(
      /min-height:\s*[\d.]+px/,
    );
    expect(DUELO).toMatch(/@media \(max-width:900px\)\s*\{[\s\S]*?\.dir\s*\{[^}]*--dir-duel-h:\s*calc\([^;]*var\(--n-xl\)/);
    expect(LOADING).toContain('import "./directo-duelo.css";');
    expect(CSS).toMatch(/\.dir \.dks__side\s*\{[^}]*grid-area:\s*pr/);
    expect(CSS).toMatch(/\.dir \.dks__mon\s*\{[^}]*aspect-ratio:\s*16 ?\/ ?9/);
    // No hand-made header boxes any more.
    expect(CSS).not.toMatch(/\.dks__(top|now|g)\b/);
  });

  // h-7 (2-dic): the duel puts its corners in side columns with the bodies between them; from
  // 1000 px it holds 580 px in the phases with a player. The skeleton's stage draws the same
  // columns and, there, the same height (the card below does not jump when the page arrives).
  it("🔴 h-7: el escenario del esqueleto tiene las columnas del duelo y, desde 1000 px, su alto", () => {
    const ancho = CSS.slice(CSS.indexOf("@media (min-width: 1000px)"), CSS.indexOf("@media (max-width: 900px)"));
    expect(CSS.indexOf("@media (min-width: 1000px)"), "sin bloque ≥ 1000 px en directo-fila.css").toBeGreaterThan(0);
    const duelo = DUELO.slice(DUELO.indexOf("@media (min-width:1000px)"), DUELO.indexOf("@media (max-width:900px)"));
    const altoDuelo = duelo.match(/\.dir \.duel:is\([^)]*\)\s*\{\s*min-height:\s*(\d+)px/)?.[1];
    expect(altoDuelo, "el duelo no reserva alto desde 1000 px").toBeDefined();
    expect(ancho).toMatch(new RegExp(`\\.dir \\.dks__stage\\s*\\{\\s*min-height:\\s*${altoDuelo}px`));
    const colsDuelo = duelo.match(/\.dir \.duel\s*\{\s*grid-template-columns:\s*([^;]+);/)?.[1];
    expect(colsDuelo).toBeDefined();
    expect(ancho).toMatch(/\.dir \.dks__sides\s*\{\s*grid-template-columns:\s*([^;]+);/);
    expect(ancho.match(/\.dir \.dks__sides\s*\{\s*grid-template-columns:\s*([^;]+);/)?.[1]).toBe(colsDuelo);
    const movil = CSS.slice(CSS.indexOf("@media (max-width: 900px)"));
    expect(movil).toMatch(
      /\.dir \.dks__sides\s*\{\s*grid-template-columns:\s*clamp\(84px, 22vw, 176px\) minmax\(0, 1fr\) clamp\(84px, 22vw, 176px\);/,
    );
    // the second corner in the third column, at both widths
    expect(ancho).toMatch(/\.dir \.dks__c:last-child\s*\{\s*grid-column:\s*3;/);
    expect(movil).toMatch(/\.dir \.dks__c:last-child\s*\{\s*grid-column:\s*3;/);
  });

  // P0-4, second pass (2-dic): the real state line (.st) got its rows reserved
  // (plates, the fight line, ESPN's label, figure and small line, the
  // freshness), so the skeleton's is no longer hand-sized: it IS a .st, with the
  // same boxes and one grey .sk--l per line (1lh of the line it stands for), and
  // directo-cabecera.css lays it out as the real one at every width.
  it("🔴 la línea de estado del esqueleto es un .st con las mismas filas que el de verdad", () => {
    const ahora = arbol.find((n) => tiene(n.el, "ahora__g"));
    expect(ahora, "sin .ahora__g").toBeDefined();
    const st = arbol.find((n) => tiene(n.el, "st") && n.padres.at(-1) === ahora);
    expect(st, "el esqueleto no tiene un .st en la rejilla de AHORA").toBeDefined();
    const en = (cls: string, padre: Nodo) => arbol.filter((n) => tiene(n.el, cls) && n.padres.includes(padre));
    const uno = (cls: string, padre: Nodo) => {
      const hallados = en(cls, padre);
      expect(hallados.length, cls).toBe(1);
      return hallados[0];
    };
    const l = uno("st__l", st!);
    const pl = uno("st__pl", l);
    expect(en("plate", pl).length, "la placa es una .plate de verdad (su alto)").toBe(1);
    expect(en("sk--l", uno("plate", pl)).length).toBe(1);
    expect(uno("st__t", l).el.type).toBe("p");
    expect(en("sk--l", uno("st__t", l)).length).toBe(1);
    const r = uno("st__r", st!);
    expect(clases(r.el)).not.toContain("st__r--solo");
    expect(en("rd", uno("rounds", r)).length).toBeGreaterThanOrEqual(3);
    const espn = uno("espn", r);
    for (const cls of ["lbl", "num-l"]) expect(en("sk--l", uno(cls, espn)).length, cls).toBe(1);
    const small = arbol.filter((n) => n.el.type === "small" && n.padres.includes(espn));
    expect(small.length).toBe(1);
    expect(en("sk--l", small[0]).length).toBe(1);
    const fresh = uno("st__fresh", st!);
    expect(clases(fresh.el)).toContain("fresh");
    expect(en("sk--l", fresh).length).toBe(1);
  });

  it("🔴 cada bloque gris tiene alto: .sk--l (una línea del texto real), la placa, o una regla con height", () => {
    // 🪤 Under .carga only .sk--l and .sk--plate carry a height (retransmision.css r-15); a bare
    // .sk or a .sk--t (whose 12 px lives under .pcarga/.lucha, not here) measures 0 px, and a row
    // of the skeleton comes out shorter than the real one: the card jumps when the page arrives.
    const reglas = [...CSS_TODO.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , cuerpo]) => /(^|;)\s*(height|aspect-ratio)\s*:/.test(cuerpo))
      .flatMap(([, sel]) => sel.split(",").map((s) => s.trim()))
      .filter((s) => !s.startsWith("@"));
    const casa = (sel: string, nodo: Nodo): boolean => {
      // A descendant match by classes only (enough for these sheets: no ids, tags or pseudo-classes).
      const partes = sel.replace(/\s*>\s*/g, " ").split(/\s+/).map((p) => p.split(".").filter(Boolean));
      if (partes.some((p) => p.some((c) => !/^[\w-]+$/.test(c)))) return false;
      const ultima = partes.at(-1)!;
      if (!ultima.every((c) => clases(nodo.el).includes(c))) return false;
      let i = partes.length - 2;
      for (let k = nodo.padres.length - 1; k >= 0 && i >= 0; k--) {
        if (partes[i].every((c) => clases(nodo.padres[k].el).includes(c))) i--;
      }
      return i < 0;
    };
    const grises = arbol.filter((n) => clases(n.el).includes("sk"));
    expect(grises.length).toBeGreaterThan(20);
    const sinAlto = grises
      .filter((n) => !clases(n.el).some((c) => c === "sk--l" || c === "sk--plate"))
      .filter((n) => !reglas.some((sel) => casa(sel, n)))
      .map((n) => [...n.padres.map((p) => clases(p.el).join(".")).slice(-2), clases(n.el).join(".")].join(" > "));
    expect(sinAlto, "bloques .sk de 0 px de alto").toEqual([]);
  });

  it("🔴 las barras de la fila miden lo que la línea real: .sk--l en estado, récord, método, tiempo y casas", () => {
    for (const fila of filas) {
      const [estado, roja, , azul, infoCaja] = hijos(fila.el);
      const barras = (el: El): El[] => [el, ...hijos(el).flatMap((h) => barras(h))].filter((h) => clases(h).includes("sk"));
      // The state column: the plate, then one line of its text.
      expect(barras(estado).map((b) => clases(b).includes("sk--plate") || clases(b).includes("sk--l"))).toEqual([true, true]);
      // Each corner: the name and the record are lines of the name's text (the face and the mark have their own box).
      for (const esquina of [roja, azul]) {
        const nombre = hijos(esquina)[2];
        expect(barras(nombre).length).toBe(2);
        for (const b of barras(nombre)) expect(clases(b), "nombre/récord").toContain("sk--l");
      }
      // The info: the method + its <small> (as the real «Gallo» + «Preliminar»), the time and the pick.
      const [metodo, tiempo, casas] = hijos(infoCaja);
      expect(barras(metodo).length).toBe(2);
      expect(hijos(metodo).some((h) => h.type === "small")).toBe(true);
      for (const b of [...barras(metodo), ...barras(tiempo), ...barras(casas)]) expect(clases(b)).toContain("sk--l");
    }
  });

  it("sin <h1>, con la raíz .dir.carga (el brillo de §17 y el gris de .sk) y aria-busy", () => {
    const html = renderToStaticMarkup(LivePageLoading());
    expect(html).not.toMatch(/<h1[\s>]/);
    expect(html).toMatch(/^<div class="dir carga" aria-busy="true"/);
    // Every grey block is the system's .sk (no shadcn <Skeleton>, rounded and pulsing).
    expect(html).not.toContain('data-slot="skeleton"');
    expect(html.match(/class="sk[\s"]/g)?.length ?? 0).toBeGreaterThan(20);
  });
});
