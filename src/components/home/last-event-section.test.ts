import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventCardRow } from "@/components/evento/card-row";
import { LastEventSection } from "@/components/home/last-event-section";
import type { EventBout, EventBoutFighter, LastEventResults } from "@/lib/types";

// «Resultados» de la portada (d-2, final/v2/portada.html §3): rótulo mayor,
// el titular escrito desde el estelar, el recuadro «Favorito de las casas X/N»
// (el mismo cálculo que la ficha del evento pasado: favoriteTally/cardPick, el
// 50 % es «igualada» y no cuenta), y la fila remodelada de la ficha
// (EventCardRow), sin plegable: en la portada no hay racha que desplegar.

function luchador(id: number, name: string, datos: Partial<EventBoutFighter> = {}): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 10,
    losses: 2,
    draws: 0,
    rank: null,
    heightCm: 180,
    reachCm: 185,
    stance: "Orthodox",
    birthDate: "1990-01-01",
    ...datos,
  };
}

function combate(fightId: number, datos: Partial<EventBout>): EventBout {
  return {
    fightId,
    weightClass: "Light Heavyweight",
    method: "Decision - Unanimous",
    endRound: 3,
    endTime: "5:00",
    scheduledRounds: 3,
    winnerId: fightId * 10 + 1,
    boutOrder: fightId - 100,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: 1.5,
    oddsBlue: 2.7,
    red: luchador(fightId * 10 + 1, `Rojo ${fightId}`),
    blue: luchador(fightId * 10 + 2, `Azul ${fightId}`),
    ...datos,
  };
}

// The main event: Stirling (blue, favourite) stops Prochazka 2 s from the end.
const ESTELAR = combate(101, {
  method: "KO/TKO - Punches",
  endRound: 2,
  endTime: "4:58",
  scheduledRounds: 5,
  oddsRed: 2.4,
  oddsBlue: 1.6,
  red: luchador(1, "Jiri Prochazka"),
  blue: luchador(2, "Carlos Stirling"),
  winnerId: 2,
});

const EVENTO: LastEventResults = {
  id: 1201,
  name: "UFC Fight Night: Prochazka vs. Stirling",
  eventDate: "2026-11-21",
  location: "Doha, Catar",
  bouts: [
    ESTELAR,
    // Favourite (red) wins.
    combate(102, {}),
    // Upset: the favourite (red) loses.
    combate(103, { winnerId: 1032 }),
    // 50 % / 50 %: «igualada», it does not count (as on /eventos/[id]).
    combate(104, { oddsRed: 1.91, oddsBlue: 1.92 }),
    // No odds.
    combate(105, { oddsRed: null, oddsBlue: null }),
  ],
};

function html(event: LastEventResults = EVENTO): string {
  return renderToStaticMarkup(createElement(LastEventSection, { event }));
}

const textOf = (markup: string) => markup.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

describe("«Resultados» de la portada", () => {
  it("la sección se titula con el rótulo mayor «Resultados» y nombra el evento", () => {
    const out = html();
    expect(out).toMatch(/<section[^>]*class="[^"]*band band--2[^"]*"[^>]*aria-labelledby="res-t"/);
    expect(out).toMatch(/<header class="rotulo rotulo--major">/);
    expect(out).toMatch(/<h2 class="rotulo__t" id="res-t">Resultados<\/h2>/);
    const meta = /<p class="rotulo__m">(.*?)<\/p>/.exec(out)?.[1] ?? "";
    expect(meta).toContain("<b>UFC Fight Night: Prochazka vs. Stirling</b>");
    expect(textOf(meta)).toContain("21 nov 2026");
    expect(textOf(meta)).toContain("Doha, Catar");
    // getLastEventResults cuts the main card to 5 (events.ts): the home cannot
    // know the real total, so it does not state one.
    expect(textOf(meta)).toContain("Cartelera estelar");
    expect(textOf(meta)).not.toMatch(/\d+ peleas?/);
  });

  it("un evento histórico sin segmentos no se llama «Cartelera estelar» en ningún sitio", () => {
    const out = html({ ...EVENTO, bouts: EVENTO.bouts.map((b) => ({ ...b, cardSegment: null })) });
    expect(out).not.toContain("estelar");
    expect(out).toContain('<ol class="board" aria-label="Cartelera">');
  });

  it("conserva el titular escrito desde el estelar, con la cifra en <b>", () => {
    const out = html();
    expect(out).toMatch(/<p class="titular titular--b[^"]*">Stirling tumba a Prochazka a <b>2<\/b> segundos del final del 2\.º asalto/);
  });

  it("el recuadro «Favorito de las casas» cuenta como la ficha del evento: 2 de 3", () => {
    const out = html();
    const caja = /<aside class="acierto"[\s\S]*?<\/aside>/.exec(out)?.[0] ?? "";
    expect(caja).not.toBe("");
    expect(textOf(caja)).toContain("Favorito de las casas");
    // Stirling (hit) + 102 (hit) + 103 (upset); the 50 % and the no-odds bout do not count.
    expect(caja).toMatch(/<p class="acierto__n">2<span class="acierto__de">\/3<\/span><\/p>/);
    expect(textOf(caja)).toContain("Una igualada y una sin cuota.");
    expect(caja.match(/<li>/g)).toHaveLength(5);
  });

  it("sin ningún combate con favorito y ganador no hay recuadro", () => {
    const out = html({ ...EVENTO, bouts: [combate(104, { oddsRed: 1.91, oddsBlue: 1.92 })] });
    expect(out).not.toContain('class="acierto"');
  });

  it("una fila remodelada por combate de la cartelera estelar, en su orden, con su enlace a la pelea", () => {
    const out = html();
    const board = /<ol class="board" aria-label="Cartelera estelar">([\s\S]*?)<\/ol>/.exec(out)?.[1] ?? "";
    const ids = [...board.matchAll(/<li data-card-row="(\d+)">/g)].map((m) => Number(m[1]));
    expect(ids).toEqual([101, 102, 103, 104, 105]);
    for (const id of ids) expect(board).toContain(`href="/fights/${id}"`);
    // Not the live scoreboard's row (event-bout-row.tsx belongs to the live card).
    expect(out).not.toContain('data-testid="bout-row"');
  });

  it("sin plegable: ni botón ni panel de racha (no hay racha que enseñar)", () => {
    const out = html();
    expect(out).not.toContain('class="tog"');
    expect(out).not.toContain('data-testid="card-row-panel"');
    expect(out).not.toContain("Debut en la UFC");
    expect(out).not.toContain("no podemos enseñar");
  });

  it("cierra con la leyenda y «Ver el evento completo» hacia su ficha", () => {
    const out = html();
    expect(out).toMatch(
      /<a class="btn btn--line" href="\/eventos\/1201">Ver el evento completo<svg class="ico"/,
    );
    expect(textOf(out)).toContain("V = gana (placa llena) · D = pierde (placa hueca).");
  });
});

describe("EventCardRow: la variante sin plegable no cambia la de siempre", () => {
  it("sin `fold`, la fila de /eventos/[id] sigue con su botón y su panel", () => {
    const out = renderToStaticMarkup(
      createElement(EventCardRow, {
        bout: ESTELAR,
        past: true,
        showRanks: false,
        eventDate: "2026-11-21",
        form: {},
        formCutoff: "21 nov 2026",
      }),
    );
    expect(out).toContain('class="tog"');
    expect(out).toContain('data-testid="card-row-panel"');
  });
});
