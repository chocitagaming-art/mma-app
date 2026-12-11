import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import EventDetailLoading from "@/app/eventos/[id]/loading";
import { EventCardRow } from "@/components/evento/card-row";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// EL ESQUELETO DE CARGA DE LA FICHA DEL EVENTO, con la forma de la página real.
//
// s22, tanda 4, parte «evento» (29-nov). ANTES medía la página vieja: el póster
// grande a lo ancho encima del título (max-w-3xl) y filas con la geometría de
// EventBoutRow grande (caras de 72/96 px y la columna del chevron de
// EventBoutDisclosure). AHORA la ficha es la de final/v2: la banda de la jaula
// con el póster PEQUEÑO al lado de los botones (.ev-act > .ev-poster) y la
// cartelera en filas del sistema (.board > li > .fr) con caras de 40 px
// (.fr__av) y el botón de desplegar de 44 px (.tog) dentro de .fr__info. El
// esqueleto tiene que repetir esas mismas cajas, sin lo que hace de la fila un
// enlace (.fr__go). Dónde cae cada cosa, en píxeles, contra la página real, lo
// mide e2e/evento-caras.spec.ts.
//
// 🪤 Todo se cuenta POR ESTRUCTURA (filas × 2 caras), no con un número fijo.

type Nodo = { el: ReactElement<{ className?: string; children?: unknown }>; padres: Nodo[] };

/** Todos los elementos del árbol que devuelve el esqueleto, con sus padres.
 *  Un componente propio (una función) se pinta en el sitio: si no, sus filas
 *  no se verían y el test saldría verde sin mirar. */
function elementos(raiz: unknown, padres: Nodo[] = []): Nodo[] {
  if (Array.isArray(raiz)) return raiz.flatMap((hijo) => elementos(hijo, padres));
  if (!isValidElement(raiz)) return [];
  if (typeof raiz.type === "function") {
    return elementos((raiz.type as (props: unknown) => unknown)(raiz.props), padres);
  }
  const nodo: Nodo = { el: raiz as Nodo["el"], padres };
  return [nodo, ...elementos(nodo.el.props.children, [...padres, nodo])];
}

function clases(el: { props: { className?: string } }): string[] {
  return (el.props.className ?? "").split(/\s+/).filter(Boolean);
}

function luchador(id: number, name: string): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 1,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: 180,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

// La fila DE VERDAD, pintada: de ella salen las clases que el esqueleto repite.
function filaReal(): string {
  const bout: EventBout = {
    fightId: 1,
    weightClass: "Lightweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: 1,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: luchador(1, "Rojo"),
    blue: luchador(2, "Azul"),
  };
  return renderToStaticMarkup(
    createElement(EventCardRow, {
      bout,
      face: "bust",
      past: false,
      showRanks: true,
      eventDate: "2026-12-05",
      form: {},
      formCutoff: null,
    }),
  );
}

describe("el esqueleto de /eventos/[id], con la forma de la página real", () => {
  const arbol = elementos(EventDetailLoading());
  const real = filaReal();
  const filas = arbol.filter((n) => clases(n.el).includes("fr"));

  it("va dentro de .evd (comparte la hoja de estilos de la página) y tiene filas", () => {
    expect(clases(arbol[0].el)).toContain("evd");
    expect(filas.length).toBeGreaterThanOrEqual(5);
  });

  it("🔴 cada fila es la de verdad sin el enlace: dos caras .fr__av, el centro y el botón .tog", () => {
    // La fila real lleva las mismas piezas (si cambian allí, esto es rojo).
    for (const pieza of ['class="fr"', 'class="fr__av fr__av--bust"', 'class="fr__vs"', 'class="fr__info"', 'class="tog"']) {
      expect(real, `la fila real ya no tiene ${pieza}`).toContain(pieza);
    }
    for (const fila of filas) {
      const dentro = arbol.filter((n) => n.padres.some((p) => p === fila));
      expect(dentro.filter((n) => clases(n.el).includes("fr__av"))).toHaveLength(2);
      // caras-busto (11-dic): the skeleton keeps the bust's 76/60 px column, as the page does.
      expect(dentro.filter((n) => clases(n.el).includes("fr__av--bust"))).toHaveLength(2);
      expect(real, "la fila real ya no dibuja el busto").toContain('"fr__av fr__av--bust"');
      expect(dentro.filter((n) => clases(n.el).includes("fr__vs"))).toHaveLength(1);
      expect(dentro.filter((n) => clases(n.el).includes("tog"))).toHaveLength(1);
      expect(dentro.filter((n) => clases(n.el).includes("fr__go"))).toHaveLength(0);
      expect(fila.padres.at(-1)?.el.type, "la fila va en un <li>").toBe("li");
    }
  });

  it("🔴 las filas van en .board.board--next, como la cartelera de un evento próximo", () => {
    const board = arbol.find((n) => clases(n.el).includes("board"));
    expect(board && clases(board.el)).toEqual(expect.arrayContaining(["board", "board--next"]));
    expect(board?.el.type).toBe("ol");
  });

  it("🔴 el póster, PEQUEÑO al lado de los botones (.ev-act > .ev-poster), no grande encima del título", () => {
    const posters = arbol.filter((n) => clases(n.el).includes("aspect-[16/9]"));
    expect(posters).toHaveLength(1);
    const [poster] = posters;
    const figura = poster.padres.find((n) => clases(n.el).includes("ev-poster"));
    expect(figura, "el póster no va en .ev-poster").toBeDefined();
    expect(poster.padres.some((n) => clases(n.el).includes("ev-act"))).toBe(true);
    for (const n of arbol) expect(clases(n.el)).not.toContain("max-w-3xl");
  });

  it("🔴 el estelar, en cara a cara (final/v2/evento-proximo.html §1): dos cajas de foto .cara__ph y el póster en el pie", () => {
    const cara = arbol.find((n) => clases(n.el).includes("cara"));
    expect(cara, "el esqueleto no dibuja el cara a cara del estelar").toBeDefined();
    const dentro = arbol.filter((n) => n.padres.some((p) => p === cara));
    expect(dentro.filter((n) => clases(n.el).includes("cara__ph"))).toHaveLength(2);
    // El h1 del esqueleto no es un h1 (no hay dos), pero va en la cabeza del cara a cara.
    const cabeza = dentro.find((n) => clases(n.el).includes("cara__head"));
    expect(arbol.some((n) => clases(n.el).includes("dh__h") && n.padres.includes(cabeza!))).toBe(true);
    const poster = arbol.find((n) => n.el.props && (n.el.props as Record<string, unknown>)["data-skeleton-poster"]);
    expect(poster?.padres.some((n) => clases(n.el).includes("cara__foot"))).toBe(true);
  });
});

// r-15 (1-dic-2026): the grey blocks are the system's .sk, not shadcn's
// <Skeleton> (rounded, pulsing, bg-muted): the old template.
describe("el esqueleto de /eventos/[id], con los bloques del sistema", () => {
  const html = renderToStaticMarkup(createElement(EventDetailLoading));

  it("no lleva piezas de la plantilla vieja", () => {
    expect(html).not.toMatch(
      /border-l-|corner-(red|blue)|rounded-(sm|md|lg|xl|2xl|3xl)\b|data-slot="(skeleton|card)"|animate-pulse|bg-muted/,
    );
    expect(html.match(/class="sk[ "]/g)?.length ?? 0).toBeGreaterThan(30);
  });

  it("está ocupado y lo dice a un lector de pantalla", () => {
    expect(html).toMatch(/^<div class="evd carga" aria-busy="true">/);
    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando el evento…");
  });
});
