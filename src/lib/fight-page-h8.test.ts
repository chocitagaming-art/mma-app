import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { filmHeadline } from "@/lib/fight-film-headline";
import { roundColumns, roundMirrorRows, initialRoundIndex } from "@/lib/round-by-round";
import type { FightRoundStats } from "@/lib/types";

// h-8, option B (owner, 3-dic-2026; maqueta final/maqueta-h8): the fight page
// in the new order — result, film + grip in ONE band, round by round, stats,
// radar, odds — and the film, grip and rounds without tiles or mono type.

const leer = (ruta: string) =>
  readFileSync(fileURLToPath(new URL(ruta, import.meta.url)), "utf8");

function fila(p: Partial<FightRoundStats> & { fighterId: number; round: number }): FightRoundStats {
  return {
    sigStrikesLanded: 0,
    sigStrikesAttempted: 0,
    takedownsLanded: 0,
    takedownsAttempted: 0,
    submissionAttempts: 0,
    controlTimeSeconds: 0,
    knockdowns: 0,
    ...p,
  };
}

describe("filmHeadline: el titular de la película", () => {
  it("Prochazka 23 contra Stirling 48: «más del doble»", () => {
    expect(filmHeadline("Prochazka", "Stirling", 23, 48)).toEqual({
      lead: "Stirling conectó más del doble:",
      hi: 48,
      lo: 23,
    });
  });

  it("el doble exacto se dice «el doble», no «más del doble»", () => {
    expect(filmHeadline("Rojo", "Azul", 40, 20)?.lead).toBe("Rojo conectó el doble:");
  });

  it("una ventaja menor es «más golpes»", () => {
    expect(filmHeadline("Sousa", "Miranda", 64, 57)).toEqual({
      lead: "Sousa conectó más golpes:",
      hi: 64,
      lo: 57,
    });
  });

  it("empate: «igualados»", () => {
    expect(filmHeadline("A", "B", 30, 30)?.lead).toBe("Igualados en golpes:");
  });

  it("contra cero no presume de «el doble»", () => {
    expect(filmHeadline("A", "B", 5, 0)?.lead).toBe("A conectó más golpes:");
  });

  it("sin total de alguno, o cero a cero, no hay titular", () => {
    expect(filmHeadline("A", "B", null, 10)).toBeNull();
    expect(filmHeadline("A", "B", 10, null)).toBeNull();
    expect(filmHeadline("A", "B", 0, 0)).toBeNull();
  });
});

describe("roundMirrorRows: un asalto en filas espejo", () => {
  const rojo = fila({
    fighterId: 1,
    round: 1,
    sigStrikesLanded: 11,
    sigStrikesAttempted: 25,
    takedownsLanded: 1,
    takedownsAttempted: 3,
    controlTimeSeconds: 18,
  });
  const azul = fila({ fighterId: 2, round: 1, sigStrikesLanded: 26, sigStrikesAttempted: 51, knockdowns: 1 });

  it("golpes, derribos, knockdowns y control, con «de N» debajo", () => {
    const filas = roundMirrorRows(rojo, azul, false);
    expect(filas.map((f) => f.label)).toEqual(["Golpes sig.", "Derribos", "Knockdowns", "Control"]);
    expect(filas[0]).toMatchObject({ red: "11", redSub: "de 25", blue: "26", blueSub: "de 51", redNum: 11, blueNum: 26 });
    expect(filas[3]).toMatchObject({ red: "0:18", blue: "0:00", redNum: 18, blueNum: 0 });
  });

  it("las sumisiones solo salen si alguien lo intentó en el combate", () => {
    expect(roundMirrorRows(rojo, azul, true).map((f) => f.key)).toContain("sub");
  });

  it("la fila de sumisiones dice que son intentos, no sumisiones logradas", () => {
    const sub = roundMirrorRows(rojo, azul, true).find((f) => f.key === "sub");
    expect(sub?.label).toBe("Sumisiones intentadas");
  });

  it("una esquina sin acta del asalto se pinta «—» y sin barra, nunca 0", () => {
    const filas = roundMirrorRows(rojo, null, false);
    expect(filas[0]).toMatchObject({ blue: "—", blueNum: null });
    expect(filas[0].blueSub).toBeUndefined();
  });

  it("control sin dato es «—», no 0:00", () => {
    const sinControl = { ...rojo, controlTimeSeconds: null } as unknown as FightRoundStats;
    expect(roundMirrorRows(sinControl, azul, false)[3]).toMatchObject({ red: "—", redNum: null });
  });
});

describe("roundColumns: cuántas columnas en el ordenador", () => {
  it("1, 2 y 3 asaltos, una columna cada uno; 4 en dos filas de 2; 5 en filas de 3", () => {
    expect([1, 2, 3, 4, 5].map(roundColumns)).toEqual([1, 2, 3, 2, 3]);
  });
});

describe("initialRoundIndex: la pestaña que se abre en el móvil", () => {
  it("el asalto en el que acabó; si no se sabe, el último", () => {
    expect(initialRoundIndex([1, 2, 3], 2)).toBe(1);
    expect(initialRoundIndex([1, 2, 3], null)).toBe(2);
    expect(initialRoundIndex([1, 2, 3], 9)).toBe(2);
  });
});

describe("la página del combate, en el orden de la opción B", () => {
  const page = leer("../app/fights/[id]/page.tsx");
  const pos = (marca: string) => {
    const at = page.indexOf(marca);
    expect(at, `falta ${marca} en page.tsx`).toBeGreaterThan(-1);
    return at;
  };

  // pc-orden (owner, option A, 8-dic-2026): the radar rose to slot 7, above
  // the full figures (round by round + stats, folded on the phone). The whole
  // order is pinned by fight-page-orden.test.ts.
  it("cara a cara → película + agarre → radar → asalto a asalto → estadísticas → cuotas", () => {
    const orden = [
      pos("<FightPageFaceOff"),
      pos('id="pelicula"'),
      pos('id="radar"'),
      pos("<RoundByRound"),
      pos('id="estadisticas"'),
      pos("<FightOddsLine"),
    ];
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });

  it("con película, película y agarre comparten UNA banda; sin ella, el agarre baja a las cifras", () => {
    const banda = page.slice(pos('id="pelicula"') - 400, pos('id="radar"'));
    expect(banda).toContain("<FightGrip");
    expect(page).toMatch(/\{hasFilm \? \(\s*<section className="band" id="pelicula"/);
    expect(page).toMatch(/const gripInFigures = hasGrip && !hasFilm/);
  });

  // d-14 (3-dic-2026): the band paints the film of v2/directo.html
  // (fight-film.tsx). The old film (fight-timeline.tsx) was retired on 6-dic.
  it("h8 banda: el bloque {hasFilm ? …} contiene '<FightFilm' y ya no '<FightTimeline'", () => {
    const banda = page.slice(pos('id="pelicula"'), pos('id="radar"'));
    const at = banda.indexOf("{hasFilm ? (");
    expect(at, "falta el bloque {hasFilm ? (…) : null} en la banda #pelicula").toBeGreaterThan(-1);
    const bloque = banda.slice(at, banda.indexOf(") : null}", at));
    expect(bloque).toContain("<FightFilm");
    expect(bloque).not.toContain("<FightTimeline");
    expect(page).not.toMatch(/<FightTimeline\b/);
    expect(page).toContain('import { FightFilm } from "@/components/fight/fight-film";');
  });

  it("una cancelada no pinta película, agarre ni asaltos", () => {
    expect(page).toMatch(/const hasFilm =\s*!isCancelled/);
    expect(page).toMatch(/const hasGrip =\s*!isCancelled/);
    expect(page).toMatch(/!isCancelled \? \(\s*<RoundByRound/);
  });
});

describe("estilo nuevo: sin tarjetas ni letra mono", () => {
  it("el agarre ya no es una tarjeta ni usa mono", () => {
    const grip = leer("../components/fight/fight-grip.tsx");
    expect(grip).not.toContain("PREMIUM_TILE");
    expect(grip).not.toContain("font-mono");
  });

  it("el asalto a asalto ya no es una tabla en tarjeta: filas espejo", () => {
    const rbr = leer("../components/fight/round-by-round.tsx");
    expect(rbr).not.toContain("PREMIUM_TILE");
    expect(rbr).not.toContain("font-mono");
    expect(rbr).toContain("<MirrorTable");
  });

  it("🪤 en columnas (≥1100 px) la etiqueta del asalto usa la letra estrecha: «KNOCKDOWNS» cabe en 6,6rem", () => {
    const css = leer("../app/retransmision.css");
    const bloque = css.slice(css.indexOf("/* ── Fight page h-8"));
    expect(bloque).toMatch(
      /\.rbr \.mir__r\{grid-template-columns:minmax\(0,1fr\) 4\.2rem 6\.6rem 4\.2rem/,
    );
    expect(bloque).toMatch(/\.rbr \.mir__k\{font-stretch:100%;letter-spacing:\.02em;overflow-wrap:anywhere/);
  });

  it("🪤 las pestañas de asaltos no deciden nada por la ruta ni por el ancho en el primer pintado", () => {
    const tabs = leer("../components/fight/round-tabs.tsx");
    expect(tabs).not.toMatch(/usePathname|matchMedia|window\./);
  });

  // d-14: the same trap on the film that /fights paints now. In fight-film.tsx
  // the face is <Face> (a span that wraps FighterHeadshot, a <div>): neither
  // it nor any block element may sit inside a <p> (the clock and the note are
  // the only paragraphs).
  it("🪤 d-14: ningún <p> de fight-film.tsx ni de fight-film-chart.tsx mete una cara ni un bloque (<div>)", () => {
    const film = leer("../components/fight/fight-film.tsx");
    // not vacuous: the film paints faces and has paragraphs
    expect(film).toContain("FighterHeadshot");
    expect(film).toMatch(/<Face\b/);
    const parrafos = [...film.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)];
    expect(parrafos.length, "fight-film.tsx sin ningún <p>: la guarda no mira nada").toBeGreaterThan(0);
    for (const file of ["fight-film.tsx", "fight-film-chart.tsx"]) {
      const src = leer(`../components/fight/${file}`);
      for (const m of src.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) {
        expect(m[1], `${file}: un <p> con una cara o un bloque dentro: ${m[0].slice(0, 60)}`).not.toMatch(
          /FighterHeadshot|<Face\b|<div\b|<figure\b|<ul\b|<FightFilmChart\b/,
        );
      }
    }
  });
});
