import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventCardRow } from "@/components/evento/card-row";
import { LastEventSection, lastEventWinner } from "@/components/home/last-event-section";
import { groupBoutsBySegment } from "@/lib/event-sections";
import type { WinnerBody } from "@/lib/queries/event-form";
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

const ESTELARES = [
  ESTELAR,
  // Favourite (red) wins.
  combate(102, {}),
  // Upset: the favourite (red) loses.
  combate(103, { winnerId: 1032 }),
  // 50 % / 50 %: «igualada», it does not count (as on /eventos/[id]).
  combate(104, { oddsRed: 1.91, oddsBlue: 1.92 }),
  // No odds.
  combate(105, { oddsRed: null, oddsBlue: null }),
];

/** `bouts` is the main card cut to 5; `sections` is the WHOLE card (getLastEventResults). */
function evento(bouts: EventBout[], todas: EventBout[] = bouts): LastEventResults {
  return {
    id: 1201,
    name: "UFC Fight Night: Prochazka vs. Stirling",
    eventDate: "2026-11-21",
    location: "Doha, Catar",
    bouts,
    sections: groupBoutsBySegment(todas),
    modelForecastKept: false,
  };
}

const EVENTO: LastEventResults = evento(ESTELARES);

// UFC Doha (1100) as the v2 mock-up counts it: 5 main-card fights, all won by
// the favourite, and 7 prelims, 6 with odds (2 favourites win, 4 upsets) and
// one without: 7/11, «5 de 5» and «2 de 6», 12 fights.
const DOHA_ESTELAR = [ESTELAR, combate(102, {}), combate(103, {}), combate(104, {}), combate(105, {})];
const DOHA_PRELIMS = [
  combate(106, { cardSegment: "prelims" }),
  combate(107, { cardSegment: "prelims" }),
  combate(108, { cardSegment: "prelims", winnerId: 1082 }),
  combate(109, { cardSegment: "prelims", winnerId: 1092 }),
  combate(110, { cardSegment: "prelims", winnerId: 1102 }),
  combate(111, { cardSegment: "prelims", winnerId: 1112 }),
  combate(112, { cardSegment: "prelims", oddsRed: null, oddsBlue: null }),
];
const DOHA = evento(DOHA_ESTELAR, [...DOHA_ESTELAR, ...DOHA_PRELIMS]);

const CUERPO: WinnerBody = {
  fullBodyUrl: "https://ufc.com/x.png",
  standingBodyUrl: null,
  standingBodyUrlL: null,
  standingBodyUrlR: null,
};

function html(event: LastEventResults = EVENTO, winnerBody: WinnerBody | null = null): string {
  return renderToStaticMarkup(createElement(LastEventSection, { event, winnerBody }));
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
    // The whole card (sections), not the 5 rows shown: «· 5 peleas» here.
    expect(textOf(meta)).toMatch(/· 5 peleas$/);
  });

  it("el meta cuenta toda la velada, como la maqueta: «· 12 peleas» (y «1 pelea»)", () => {
    const meta = /<p class="rotulo__m">(.*?)<\/p>/.exec(html(DOHA))?.[1] ?? "";
    expect(textOf(meta)).toBe("UFC Fight Night: Prochazka vs. Stirling · 21 nov 2026 · Doha, Catar · 12 peleas");
    const una = /<p class="rotulo__m">(.*?)<\/p>/.exec(html(evento([ESTELAR])))?.[1] ?? "";
    expect(textOf(una)).toMatch(/· 1 pelea$/);
  });

  // portada-8 (14-dic-2026): the rest of the card, folded under the board.
  it("«Preliminares (7 combates)»: un <details> cerrado con los que no están arriba, en su orden", () => {
    const out = html(DOHA);
    const fold = /<details class="prel">([\s\S]*?)<\/details>/.exec(out)?.[1] ?? "";
    expect(textOf(/<summary>([\s\S]*?)<\/summary>/.exec(fold)?.[1] ?? "").trim()).toBe("Preliminares (7 combates)");
    const ids = (s: string) => [...new Set([...s.matchAll(/href="\/fights\/(\d+)"/g)].map((m) => Number(m[1])))];
    expect(ids(fold)).toEqual(DOHA_PRELIMS.map((b) => b.fightId));
    // the board above keeps the five of the main card, none of them twice
    expect(ids(out.replace(fold, ""))).toEqual(DOHA_ESTELAR.map((b) => b.fightId));  });

  it("con preliminares y tempranas, cada grupo con su nombre; sin nada más que enseñar, no hay desplegable", () => {
    const dos = html(evento(DOHA_ESTELAR, [...DOHA_ESTELAR, combate(106, { cardSegment: "prelims" }), combate(107, { cardSegment: "early_prelims" })]));
    expect(textOf(dos)).toContain("Preliminares (2 combates)");
    expect([...dos.matchAll(/<p class="lbl">([^<]*)<\/p><ol/g)].map((m) => m[1])).toEqual(["Preliminares", "Preliminares tempranas"]);
    expect(textOf(html(evento(DOHA_ESTELAR, [...DOHA_ESTELAR, combate(106, { cardSegment: "prelims" })])))).toContain("Preliminares (1 combate)");
    expect(html(evento(ESTELARES))).not.toContain("<details");
  });

  it("si lo que falta no son preliminares (una estelar de seis), no se llama así", () => {
    const sexta = html(evento(DOHA_ESTELAR, [...DOHA_ESTELAR, combate(106, {})]));
    expect(textOf(sexta)).toContain("Resto de la cartelera (1 combate)");
    expect(textOf(sexta)).not.toContain("Preliminares (");
  });

  it("un evento histórico sin segmentos no se llama «Cartelera estelar» en ningún sitio", () => {
    const out = html(evento(ESTELARES.map((b) => ({ ...b, cardSegment: null }))));
    expect(out).not.toContain("estelar");
    expect(out).toContain('<ol class="board" aria-label="Cartelera">');
  });

  // «Titulares», option 2 (owner, 2-dic-2026): the figure stays in its red <b>
  // and the verb goes red too, in a <span> that keeps the headline's letter.
  it("conserva el titular escrito desde el estelar: la cifra en <b> y el verbo en rojo", () => {
    const out = html();
    expect(out).toMatch(
      /<p class="titular titular--b[^"]*">Stirling <span class="h-kw text-\[var\(--acc\)\]">tumba<\/span> a Prochazka a <b>2<\/b> segundos del final del 2\.º asalto/,
    );
    expect(out.match(/class="h-kw /g)).toHaveLength(1);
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

  it("la caja cuenta TODA la velada como /eventos/[id]: 7/11, «5 de 5» y «2 de 6»", () => {
    const out = html(DOHA);
    const caja = /<aside class="acierto"[\s\S]*?<\/aside>/.exec(out)?.[0] ?? "";
    expect(caja).toMatch(/<p class="acierto__n">7<span class="acierto__de">\/11<\/span><\/p>/);
    expect(textOf(caja)).toContain("Una sin cuota.");
    // One cell per fight of the card, prelims included.
    expect(caja.match(/<li>/g)).toHaveLength(12);
    const split = /<dl class="acierto__split">([\s\S]*?)<\/dl>/.exec(caja)?.[1] ?? "";
    expect(textOf(split)).toBe("Cartelera estelar5 de 5Preliminares2 de 6");
    // The board still shows only the main card's 5.
    const board = /<ol class="board" aria-label="Cartelera estelar">([\s\S]*?)<\/ol>/.exec(out)?.[1] ?? "";
    expect(board.match(/<li data-card-row=/g)).toHaveLength(5);
  });

  it("tres secciones (UFC 334): el reparto va en filas, acierto__split--rows", () => {
    const iniciales = [
      combate(113, { cardSegment: "early_prelims" }),
      combate(114, { cardSegment: "early_prelims", winnerId: 1142 }),
    ];
    const out = html(evento(DOHA_ESTELAR, [...DOHA_ESTELAR, ...DOHA_PRELIMS, ...iniciales]));
    expect(out).toContain('<dl class="acierto__split acierto__split--rows">');
    expect(textOf(out)).toContain("Preliminares tempranas1 de 2");
  });

  it("la nota del modelo sale en la caja de la portada", () => {
    const caja = /<aside class="acierto"[\s\S]*?<\/aside>/.exec(html(DOHA))?.[0] ?? "";
    expect(caja).toContain(
      '<p class="acierto__nota">Cuando guardemos la predicción del modelo antes de cada velada, aquí saldrán sus aciertos.</p>',
    );
  });

  it("con la predicción del modelo ya guardada para ese evento, la caja NO lleva la nota", () => {
    // p-1 freezes the 1105 on Friday 4-dec: on Saturday night it becomes the
    // home's last event with its forecast kept, and «cuando guardemos…» would
    // promise something that already happened. The box stays, the note goes.
    const out = html({ ...DOHA, modelForecastKept: true });
    const caja = /<aside class="acierto"[\s\S]*?<\/aside>/.exec(out)?.[0] ?? "";
    expect(caja).not.toBe("");
    expect(caja).not.toContain("acierto__nota");
    expect(out).not.toContain("Cuando guardemos la predicción del modelo");
  });

  it("con el ganador del estelar, su foto de cuerpo entero va entre el titular y la caja", () => {
    const out = html(DOHA, CUERPO);
    expect(out).toMatch(/<div class="res-top res-top--win">/);
    const fig = /<figure class="rh__win"[\s\S]*?<\/figure>/.exec(out)?.[0] ?? "";
    expect(fig).not.toBe("");
    expect(fig).toMatch(/<img[^>]*src="https:\/\/ufc\.com\/x\.png"/);
    // Not the LCP of the home, far down on a phone and hidden on a tablet: lazy, so it is
    // asked for only near the section (and never on the home's tablet).
    expect(fig).toMatch(/<img[^>]*loading="lazy"/);
    const cap = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(fig)?.[1] ?? "";
    expect(cap).toContain('<span class="plate plate--tally">Gana</span>');
    expect(cap).toContain("<b>Carlos Stirling</b>");
    expect(textOf(cap)).toContain("KO/TKO");
    // In this order: headline, winner, box.
    const titular = out.indexOf('class="titular');
    const figura = out.indexOf('<figure class="rh__win"');
    const caja = out.indexOf('<aside class="acierto"');
    expect(titular).toBeGreaterThan(-1);
    expect(figura).toBeGreaterThan(titular);
    expect(caja).toBeGreaterThan(figura);
  });

  it("sin foto de cuerpo guardada, la figura sigue (cae a la cara, como en /eventos/[id])", () => {
    const out = html(DOHA, null);
    expect(out).toContain('<figure class="rh__win"');
    expect(out).toContain("res-top--win");
  });

  it("sin ganador en el estelar (empate, sin resultado o aún sin escribir) no hay figura", () => {
    for (const estelar of [
      { ...ESTELAR, winnerId: null, method: "Draw" },
      { ...ESTELAR, winnerId: null, method: "Overturned" },
      { ...ESTELAR, winnerId: null, method: null },
    ]) {
      const out = html(evento([estelar, ...ESTELARES.slice(1)]), CUERPO);
      expect(out).not.toContain("rh__win");
      expect(out).not.toContain("res-top--win");
    }
  });

  it("lastEventWinner: el ganador del estelar (por bout_order), o null", () => {
    expect(lastEventWinner(EVENTO)?.name).toBe("Carlos Stirling");
    expect(lastEventWinner(evento([{ ...ESTELAR, winnerId: null, method: "Draw" }]))).toBeNull();
    // A winner id that matches neither corner (bad data) is not a winner.
    expect(lastEventWinner(evento([{ ...ESTELAR, winnerId: 999 }]))).toBeNull();
    expect(lastEventWinner(evento([]))).toBeNull();
  });

  it("sin ningún combate con favorito y ganador no hay recuadro", () => {
    const out = html(evento([combate(104, { oddsRed: 1.91, oddsBlue: 1.92 })]));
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

// The owner, 13-dic: the small faces on their corner's plate, and no rule across the neck. Who won
// is the V and the bold name; the loser greys, plate included.
describe("EventCardRow: la cara sobre la placa de su esquina («Resultados» de la portada)", () => {
  const fila = (datos: Partial<EventBout>) =>
    renderToStaticMarkup(
      createElement(EventCardRow, {
        bout: combate(101, datos),
        past: true,
        showRanks: false,
        eventDate: "2026-12-12",
        form: null,
        formCutoff: null,
        fold: false,
      }),
    );
  const placas = (out: string) => [...out.matchAll(/<span class="(pf [^"]*)"/g)].map((m) => m[1]);

  it("red and blue, and only the loser greys", () => {
    expect(placas(fila({ winnerId: 1011 }))).toEqual(["pf pf--red fr__av", "pf pf--blue pf--dim fr__av"]);
    expect(placas(fila({ winnerId: 1012 }))).toEqual(["pf pf--red pf--dim fr__av", "pf pf--blue fr__av"]);
  });

  it("a draw greys nobody, and no photo is the silhouette", () => {
    const out = fila({ winnerId: null, method: "Draw" });
    expect(placas(out)).toEqual(["pf pf--red fr__av", "pf pf--blue fr__av"]);
    expect(out.match(/silhouette-headshot-male/g)!.length).toBeGreaterThanOrEqual(2);
  });
});

// banderas (the owner, 6-dic, option 1 of banderas.html; lifts F4): the flag AND
// the country in Spanish in each corner of the card, also on the phone. BEFORE,
// only the flag, hidden under 640 px («hidden sm:inline-block»).
describe("EventCardRow: bandera + país en cada esquina", () => {
  it("flag, country in Spanish, rank and record in the small line, at every width", () => {
    const out = renderToStaticMarkup(
      createElement(EventCardRow, {
        bout: combate(101, {
          red: luchador(1011, "Israel Adesanya", { nationality: "Nigeria", rank: 3 }),
          blue: luchador(1012, "Luke Riley", { nationality: "England" }),
        }),
        past: false,
        showRanks: true,
        eventDate: "2026-12-12",
        form: {},
        formCutoff: "12 dic 2026",
      }),
    );
    expect(out).not.toContain("hidden sm:inline-block");
    expect(out).toMatch(
      /<small><span class="pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/ng\.svg"[^>]*\/><span class="pais__n">Nigeria<\/span><\/span><span class="whitespace-nowrap"><i>#3 · <\/i>10-2-0<\/span>/,
    );
    expect(out).toMatch(/flagcdn\.com\/gb-eng\.svg"[^>]*\/><span class="pais__n">Inglaterra<\/span><\/span><span class="whitespace-nowrap">10-2-0/);
    // no «·» before the rank: the small line wraps (flex), and a line must not start with one
    expect(out).not.toMatch(/<i> · /);
  });
});
