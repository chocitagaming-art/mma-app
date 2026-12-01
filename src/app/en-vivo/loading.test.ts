import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import Link from "next/link";
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import LivePageLoading from "@/app/en-vivo/loading";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { LIVE_ROW_LAYOUT, LiveBoutRow } from "@/components/live/live-bout-row";
import { cardPick } from "@/lib/event-card";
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

  it("🔴 cada esquina, con la marca, la caja de la cara (40/36 px, la regla de la fila) y el nombre", () => {
    const real = filaReal();
    const esquinaReal = hijos(real)[1];
    const ordenReal = hijos(esquinaReal).map((h) => (tiene(h, LIVE_ROW_LAYOUT.face) ? "cara" : tiene(h, LIVE_ROW_LAYOUT.name) ? "nombre" : "marca"));
    expect(ordenReal).toEqual(["marca", "cara", "nombre"]);
    let caras = 0;
    for (const fila of filas) {
      const [, roja, , azul] = hijos(fila.el);
      for (const esquina of [roja, azul]) {
        const orden = hijos(esquina).map((h) => (tiene(h, LIVE_ROW_LAYOUT.face) ? "cara" : tiene(h, LIVE_ROW_LAYOUT.name) ? "nombre" : "marca"));
        expect(orden).toEqual(ordenReal);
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

  it("🔴 enmienda 14: reserva el bloque AHORA, con su alto, antes de la cartelera", () => {
    const ahora = arbol.find((n) => tiene(n.el, "dks"));
    expect(ahora, "sin el bloque AHORA (.dks)").toBeDefined();
    const dentro = (cls: string) => arbol.some((n) => tiene(n.el, cls) && n.padres.includes(ahora!));
    for (const cls of ["dks__top", "dks__now", "dks__g", "dks__stage", "dks__side", "dks__mon"]) {
      expect(dentro(cls), cls).toBe(true);
    }
    // Before the card, in the page's order.
    const i = arbol.indexOf(ahora!);
    const j = arbol.indexOf(filas[0]);
    expect(i).toBeLessThan(j);
    // The heights: the duel's stage and the player's 16:9 box (wide and phone).
    expect(CSS).toMatch(/\.dir \.dks__stage\s*\{[^}]*min-height:\s*420px/);
    expect(CSS).toMatch(/\.dir \.dks__mon\s*\{[^}]*aspect-ratio:\s*16 ?\/ ?9/);
    expect(CSS).toMatch(/@media \(max-width:\s*900px\)\s*\{[\s\S]*?\.dir \.dks__stage\s*\{[^}]*min-height:\s*\d+px/);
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
