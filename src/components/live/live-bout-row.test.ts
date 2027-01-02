import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveBoutRow } from "@/components/live/live-bout-row";
import { LIVE_ROW_LAYOUT } from "@/components/live/live-row-layout";
import { cardPick } from "@/lib/event-card";
import { boutOutcome } from "@/lib/fight-result";
import type { LiveRow } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// THE ROW OF /en-vivo (tanda 6b, piece B7; final/v2/directo.html, the card's
// `.fr--*` rows). A row of its own (D2): the state column (150 px), the corner
// marks ●/◆ while it is not over and V/D once it is, a face in EVERY row (40 px,
// 36 at ≤ 480: D6; no photo → silhouette), the loser in grey (static), «EMPATE»
// / «SIN RESULTADO» with no V/D, the bookmakers' favourite (cardPick, never the
// model; an even line names nobody), the whole row a link to the fight and no
// fold (D3). data-testid="bout-row" stays (amendment 9: the e2e wait for it).

function fighter(id: number, name: string, extra: Partial<EventBoutFighter> = {}): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: `https://img.example/${id}.png`,
    nationality: null,
    wins: 10,
    losses: 2,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
    ...extra,
  };
}

function bout(extra: Partial<EventBout> = {}): EventBout {
  return {
    fightId: 7101,
    weightClass: "Bantamweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: 7,
    cardSegment: "prelims",
    status: null,
    isTitleFight: false,
    oddsRed: 1.4,
    oddsBlue: 3.2,
    red: fighter(1, "Aleksandre Topuria"),
    blue: fighter(2, "Santiago Luna"),
    ...extra,
  };
}

function row(b: EventBout, extra: Partial<LiveRow> = {}): LiveRow {
  return {
    bout: b,
    state: "pending",
    confirmed: false,
    outcome: boutOutcome({ winnerId: b.winnerId, method: b.method, redId: b.red.id, blueId: b.blue.id }),
    pick: cardPick(b),
    position: 7,
    total: 12,
    clock: null,
    endedAt: null,
    ...extra,
  };
}

function html(r: LiveRow, props: { round?: number | null } = {}): string {
  return renderToStaticMarkup(createElement(LiveBoutRow, { row: r, ...props }));
}

/** The row element: the one that carries data-testid="bout-row". */
function rowTag(markup: string): string {
  const m = /<a\b[^>]*data-testid="bout-row"[^>]*>/.exec(markup);
  expect(m, "no <a data-testid=\"bout-row\">").not.toBeNull();
  return m![0];
}

function classesOf(tag: string): string[] {
  return (/class="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/).filter(Boolean);
}

/** The text of the state column (.fr__st), tags stripped. */
function stateText(markup: string): string {
  const m = /<span class="fr__div fr__st">([\s\S]*?)<\/span><span class="fr__f/.exec(markup);
  expect(m, "no .fr__st column").not.toBeNull();
  return m![1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/** The markup of one corner (.fr__f--r / --b), up to the next corner or the info. */
function corner(markup: string, side: "r" | "b"): string {
  const start = markup.indexOf(`fr__f fr__f--${side}`);
  expect(start, `no ${side} corner`).toBeGreaterThan(-1);
  const open = markup.lastIndexOf("<span", start);
  const end = side === "r" ? markup.indexOf('<span class="fr__vs"', start) : markup.indexOf('<span class="fr__info"', start);
  return markup.slice(open, end);
}

function info(markup: string): string {
  const start = markup.indexOf('<span class="fr__info"');
  expect(start).toBeGreaterThan(-1);
  return markup.slice(start);
}

const decided = bout({ winnerId: 2, method: "Decision - Unanimous", endRound: 3, endTime: "5:00" });

describe("LiveBoutRow: the five states, with their text and their .fr--*", () => {
  it("finished → fr--fin, «Finalizada» + «Provisional»", () => {
    const m = html(row(decided, { state: "finished", endedAt: new Date() }));
    expect(classesOf(rowTag(m))).toEqual(expect.arrayContaining(["fr", "fr--fin"]));
    expect(stateText(m)).toBe("Finalizada Provisional");
  });

  // [b-quedan-filas] (the owner, 7-dic): the row says what is LEFT, as the scoreboard and the film.
  it("live and confirmed → fr--live, «● En curso» + «Asalto 3 · quedan 2:41»", () => {
    const m = html(row(bout(), { state: "live", confirmed: true, clock: "2:41" }), { round: 3 });
    expect(classesOf(rowTag(m))).toEqual(expect.arrayContaining(["fr", "fr--live"]));
    expect(stateText(m)).toBe("En curso Asalto 3 · quedan 2:41");
    // The red tally plate with its dot (the dot is decoration).
    expect(m).toMatch(/<span class="plate plate--tally"><span class="dot" aria-hidden="true"><\/span>En curso<\/span>/);
  });

  it("live without the round → «Quedan 2:41»; without the clock → «Combate N de M»", () => {
    expect(stateText(html(row(bout(), { state: "live", confirmed: true, clock: "2:41" })))).toBe("En curso Quedan 2:41");
    expect(stateText(html(row(bout(), { state: "live", confirmed: true })))).toBe("En curso Combate 7 de 12");
  });

  // [b-descanso] (the owner, 7-dic): «Asalto 1 · Descanso», never «Asalto 1 · -».
  it("b-descanso: «End R1» with ESPN's «-» → «Asalto 1 · Descanso»", () => {
    const m = html(row(bout(), { state: "live", confirmed: true, clock: "-", status: "STATUS_END_OF_ROUND" }), { round: 1 });
    expect(stateText(m)).toBe("En curso Asalto 1 · Descanso");
  });

  // Codex c5 (7-dic): ESPN's clock can come empty (null); the head said «Descanso», the row did not.
  it("b-descanso: «End R1» without a clock (null) → «Asalto 1 · Descanso», like the head", () => {
    const m = html(row(bout(), { state: "live", confirmed: true, clock: null, status: "STATUS_END_OF_ROUND" }), { round: 1 });
    expect(stateText(m)).toBe("En curso Asalto 1 · Descanso");
  });

  // [e-ko-mitad] (the owner, 7-dic): a KO frozen at «End R2 · 4:15» is not «Asalto 2 · quedan 4:15».
  it("e-ko-mitad: «End R2» with ESPN's clock left at 4:15 and held (`stopped`) → «Fin del R2 · esperando a ESPN»", () => {
    const m = html(row(bout(), { state: "live", confirmed: true, clock: "4:15", status: "STATUS_END_OF_ROUND", stopped: true }), { round: 2 });
    expect(stateText(m)).toBe("En curso Fin del R2 · esperando a ESPN");
  });

  // Review 7-dic: ESPN tags a round still being fought «End of round» (15409: R3 2:29 → 0:22).
  it("e-ko-mitad: «End R3 · 1:58» not held (still fighting, 15409) → «Asalto 3 · quedan 1:58»", () => {
    const m = html(row(bout(), { state: "live", confirmed: true, clock: "1:58", status: "STATUS_END_OF_ROUND" }), { round: 3 });
    expect(stateText(m)).toBe("En curso Asalto 3 · quedan 1:58");
  });

  it("no clock (null) but a fight on (IN_PROGRESS) → still «Combate N de M», never «Asalto 1» / «Asalto 0»", () => {
    const on = html(row(bout(), { state: "live", confirmed: true, clock: null, status: "STATUS_IN_PROGRESS" }), { round: 1 });
    expect(stateText(on)).toBe("En curso Combate 7 de 12");
    const zero = html(row(bout(), { state: "live", confirmed: true, clock: null, status: "STATUS_IN_PROGRESS" }), { round: 0 });
    expect(stateText(zero)).toBe("En curso Combate 7 de 12");
  });

  it("a «-» that is not the break (no status) → «Asalto 1» alone, never «Asalto 1 · -»", () => {
    const m = html(row(bout(), { state: "live", confirmed: true, clock: "-" }), { round: 1 });
    expect(stateText(m)).toBe("En curso Asalto 1");
  });

  it("amendment 2: a live row ESPN has not confirmed reads «A continuación», never «En curso»", () => {
    const m = html(row(bout(), { state: "live", confirmed: false, clock: "2:41" }), { round: 3 });
    expect(classesOf(rowTag(m))).toContain("fr--next");
    expect(classesOf(rowTag(m))).not.toContain("fr--live");
    expect(stateText(m)).toBe("A continuación Combate 7 de 12");
  });

  // [b-sellando-corta] (the owner, 7-dic): «Esperando», as the duel's «Esperando al ganador».
  it("sealing → fr--seal, the outline plate «Esperando» + «Final · sin ganador aún»", () => {
    const m = html(row(bout(), { state: "sealing", endedAt: new Date() }));
    expect(classesOf(rowTag(m))).toEqual(expect.arrayContaining(["fr", "fr--seal"]));
    expect(stateText(m)).toBe("Esperando Final · sin ganador aún");
    expect(m).toContain('<span class="plate plate--line">Esperando</span>');
    expect(m).not.toContain("Sellando");
  });

  it("b-jueces: sealing at the end of the last round → «Esperando» + «Fin R3 · a los jueces» (or «sin ganador aún»)", () => {
    const judges = html(row(bout(), { state: "sealing", endedAt: new Date(), lastRound: { round: 3, judges: true } }));
    expect(stateText(judges)).toBe("Esperando Fin R3 · a los jueces");
    const stop = html(row(bout(), { state: "sealing", endedAt: new Date(), lastRound: { round: 3, judges: false } }));
    expect(stateText(stop)).toBe("Esperando Fin R3 · sin ganador aún");
  });

  it("next → fr--next, «A continuación» + «Combate 7 de 12»", () => {
    const m = html(row(bout(), { state: "next" }));
    expect(classesOf(rowTag(m))).toEqual(expect.arrayContaining(["fr", "fr--next"]));
    expect(stateText(m)).toBe("A continuación Combate 7 de 12");
  });

  it("pending → fr--pend, the dim plate «Por empezar» + «Combate 7 de 12»", () => {
    const m = html(row(bout(), { state: "pending" }));
    expect(classesOf(rowTag(m))).toEqual(expect.arrayContaining(["fr", "fr--pend"]));
    expect(stateText(m)).toBe("Por empezar Combate 7 de 12");
    expect(m).toContain('<span class="plate plate--dim">Por empezar</span>');
  });

  it("each row carries exactly one state class", () => {
    for (const state of ["finished", "live", "sealing", "next", "pending"] as const) {
      const r = row(state === "finished" ? decided : bout(), { state, confirmed: true });
      const states = classesOf(rowTag(html(r))).filter((c) => c.startsWith("fr--"));
      expect(states, state).toHaveLength(1);
    }
  });
});

describe("LiveBoutRow: finished, the winner and the loser", () => {
  const m = html(row(decided, { state: "finished" }));

  it("V for the winner and D for the loser, as words for a screen reader (Gana / Pierde)", () => {
    expect(corner(m, "b")).toMatch(/class="res res--v"[^>]*aria-label="Gana"[^>]*>V</);
    expect(corner(m, "r")).toMatch(/class="res res--d"[^>]*aria-label="Pierde"[^>]*>D</);
    expect(m).not.toContain("mk mk--");
  });

  it("the loser's corner is .lose (the grey face, static) and the winner's .win", () => {
    expect(corner(m, "r")).toMatch(/^<span class="fr__f fr__f--r lose"/);
    expect(corner(m, "b")).toMatch(/^<span class="fr__f fr__f--b win"/);
    // the face itself greys, plate included; the winner's does not
    expect(corner(m, "r")).toContain('class="pf pf--red pf--dim fr__av"');
    expect(corner(m, "b")).toContain('class="pf pf--blue fr__av"');
  });

  it("the info: method, division, «R3 · 5:00»", () => {
    const i = info(m);
    expect(i).toContain('<span class="fr__m">Decisión unánime<small>Gallo</small></span>');
    expect(i).toContain('<span class="fr__t">R3 · 5:00</span>');
  });

  it("the favourite lost: «Sorpresa», with the bookmakers in the title and no model", () => {
    const i = info(m);
    expect(i).toMatch(/class="hit hit--ko"[^>]*title="Favorito de las casas: Aleksandre Topuria · cuota 1,40"/);
    expect(i).toContain("Sorpresa");
    expect(i).toMatch(/<small>Topuria \d+ %<\/small>/);
    expect(m).not.toMatch(/modelo|acierta|predicci/i);
  });

  it("the favourite won: «Favorito»", () => {
    const won = bout({ winnerId: 1, method: "KO/TKO", endRound: 1, endTime: "2:10" });
    const i = info(html(row(won, { state: "finished" })));
    expect(i).toMatch(/class="hit hit--ok"/);
    expect(i).toContain("Favorito");
    expect(i).not.toContain("Sorpresa");
  });
});

describe("LiveBoutRow: a draw and a no contest", () => {
  for (const [method, label, letter] of [
    ["Draw", "EMPATE", "E"],
    ["Overturned", "SIN RESULTADO", "NC"],
  ] as const) {
    it(`${method} → «${label}», neither corner wins or loses`, () => {
      const b = bout({ method, endRound: 3, endTime: "5:00" });
      const m = html(row(b, { state: "finished" }));
      expect(info(m)).toContain(`<span class="fr__m">${label}<small>Gallo</small></span>`);
      expect(m).not.toMatch(/res--v|res--d/);
      expect(m).not.toMatch(/fr__f--[rb] (win|lose)/);
      expect(corner(m, "r")).toMatch(new RegExp(`class="res res--n"[^>]*>${letter}<`));
      expect(stateText(m)).toBe("Finalizada Provisional");
    });
  }
});

describe("LiveBoutRow: D8, sealed too long and still no winner", () => {
  const m = html(row(bout(), { state: "finished", endedAt: new Date() }));

  it("«Finalizada» on the dim (grey) plate + «Sin ganador aún»", () => {
    expect(classesOf(rowTag(m))).toContain("fr--fin");
    expect(stateText(m)).toBe("Finalizada Sin ganador aún");
    expect(m).toContain('<span class="plate plate--dim">Finalizada</span>');
    expect(rowTag(m)).toContain('data-outcome="pending"');
  });

  it("nobody in grey and no V/D: the corner marks stay", () => {
    expect(m).not.toMatch(/res--v|res--d|fr__f--[rb] (win|lose)/);
    expect(corner(m, "r")).toMatch(/class="mk mk--r"[^>]*aria-label="Esquina roja"/);
    expect(corner(m, "b")).toMatch(/class="mk mk--b"[^>]*aria-label="Esquina azul"/);
  });
});

describe("LiveBoutRow: not over yet", () => {
  const m = html(row(bout(), { state: "next" }));

  it("● / ◆ corner marks with their names, no V/D", () => {
    expect(corner(m, "r")).toMatch(/class="mk mk--r" role="img" aria-label="Esquina roja"/);
    expect(corner(m, "b")).toMatch(/class="mk mk--b" role="img" aria-label="Esquina azul"/);
    expect(m).not.toMatch(/class="res /);
  });

  it("the info: division + «Preliminar» (or «Estelar»), and a hidden dash for the time", () => {
    expect(info(m)).toContain('<span class="fr__m">Gallo<small>Preliminar</small></span>');
    expect(info(m)).toContain('<span class="fr__t fr__t--0" aria-hidden="true">—</span>');
    expect(info(html(row(bout({ cardSegment: "main" }), { state: "next" })))).toContain("<small>Estelar</small>");
  });

  it("«Favorito: TOPURIA NN %», titled «Favorito de las casas»", () => {
    const i = info(m);
    expect(i).toMatch(/<span class="fr__p" title="Favorito de las casas: Aleksandre Topuria · cuota 1,40">Favorito: <b>Topuria \d+ %<\/b><\/span>/);
  });

  it("50/50: no name and no «50/50», only «Sin favorito»", () => {
    const even = bout({ oddsRed: 1.91, oddsBlue: 1.92 });
    for (const state of ["next", "finished"] as const) {
      const b = state === "finished" ? { ...even, winnerId: 2, method: "KO/TKO", endRound: 1, endTime: "1:00" } : even;
      const i = info(html(row(b, { state })));
      expect(i).toContain("Sin favorito");
      expect(i).toMatch(/title="Favorito de las casas: ninguno, cuotas igualadas"/);
      expect(i).not.toMatch(/Topuria|Luna|50\s*\/\s*50|50 %|Sorpresa/);
    }
  });

  it("no odds → «Sin cuotas»", () => {
    const i = info(html(row(bout({ oddsRed: null, oddsBlue: null }), { state: "next" })));
    expect(i).toContain('<span class="fr__p">Sin cuotas</span>');
  });
});

describe("LiveBoutRow: faces, the link and the hook for the e2e", () => {
  it("a face in every state, also a pending row: the photo, or the silhouette with no photo", () => {
    for (const state of ["finished", "live", "sealing", "next", "pending"] as const) {
      const m = html(row(state === "finished" ? decided : bout(), { state, confirmed: true }));
      expect(m.match(/<span class="pf pf--(?:red|blue)(?: pf--dim)? fr__av"/g), state).toHaveLength(2);
      expect(corner(m, "r"), state).toMatch(/<img\b/);
    }
    const noPhoto = bout({ red: fighter(1, "Aleksandre Topuria", { headshotUrl: null }) });
    expect(corner(html(row(noPhoto, { state: "pending" })), "r")).toMatch(/<img\b[^>]*silhouette|<img\b[^>]*silueta/i);
  });

  it("the whole row is ONE link to /fights/{id}, with data-testid=\"bout-row\" and no fold (D3)", () => {
    const m = html(row(bout(), { state: "pending" }));
    expect(rowTag(m)).toContain('href="/fights/7101"');
    expect(m.match(/<a\b/g)).toHaveLength(1);
    expect(m).not.toMatch(/<button\b|aria-expanded/);
    expect(m).toMatch(/^<li data-fight="7101">/);
  });

  it("the face stands on its corner's plate: none of FighterHeadshot's framed-thumbnail utilities survive", () => {
    for (const r of [row(decided, { state: "finished" }), row(bout({ red: fighter(1, "Aleksandre Topuria", { headshotUrl: null }) }))]) {
      const m = html(r);
      const faces = [...m.matchAll(/<span class="pf [^"]*fr__av"[^>]*><span class="pf__cut"><div class="([^"]*)"[^>]*><img\b[^>]*class="([^"]*)"/g)];
      expect(faces, "no .fr__av > .pf__cut > div > img").toHaveLength(2);
      for (const [, box, img] of faces) {
        const cls = box.split(/\s+/);
        for (const bad of ["size-12", "rounded-md", "border", "border-border", "bg-muted"]) expect(cls, bad).not.toContain(bad);
        expect(img.split(/\s+/)).toEqual(expect.arrayContaining(["object-contain", "object-bottom"]));
      }
    }
  });

  it("the face is decoration (aria-hidden, as the mock-up's face()): the link reads each name once", () => {
    const m = html(row(decided, { state: "finished" }));
    const face = /<span class="pf [^"]*fr__av" aria-hidden="true"><span class="pf__cut">[\s\S]*?<\/span><\/span>/g;
    expect(m.match(face)).toHaveLength(2);
    // What a screen reader gets from the link: no «Foto de …» / «Silueta de …».
    const visible = m.replace(face, "");
    expect(visible).not.toMatch(/Foto de|Silueta de/);
  });

  it("names and records in each corner", () => {
    const m = html(row(bout(), { state: "pending" }));
    expect(corner(m, "r")).toContain('<span class="fr__n">Aleksandre Topuria<small>10-2-0</small></span>');
    expect(corner(m, "b")).toContain('<span class="fr__n">Santiago Luna<small>10-2-0</small></span>');
  });

  // banderas (the owner, 6-dic, option 1 of banderas.html §3.2): flag · country · record in each
  // corner of Resultados, at every width; without a country, only the record (above).
  it("banderas: flag, country in Spanish and record in each corner", () => {
    const b = bout({
      red: fighter(1, "Israel Adesanya", { nationality: "Nigeria" }),
      blue: fighter(2, "Luke Riley", { nationality: "England" }),
    });
    const m = html(row(b, { state: "pending" }));
    expect(corner(m, "r")).toMatch(
      /<small><span class="pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/ng\.svg"[^>]*\/><span class="pais__n">Nigeria<\/span><\/span><span class="fr__dot" aria-hidden="true">·<\/span><span>10-2-0<\/span><\/small>/,
    );
    expect(corner(m, "b")).toContain("flagcdn.com/gb-eng.svg");
    expect(corner(m, "b")).toContain(">Inglaterra<");
  });

  it("LIVE_ROW_LAYOUT names the boxes the row draws (the skeleton copies them)", () => {
    const m = html(row(decided, { state: "finished" }));
    expect(LIVE_ROW_LAYOUT.board).toBe("board board--dir");
    for (const cls of [
      LIVE_ROW_LAYOUT.state,
      LIVE_ROW_LAYOUT.corner.r,
      LIVE_ROW_LAYOUT.corner.b,
      LIVE_ROW_LAYOUT.name,
      LIVE_ROW_LAYOUT.vs,
      LIVE_ROW_LAYOUT.info,
      LIVE_ROW_LAYOUT.method,
      LIVE_ROW_LAYOUT.time,
      LIVE_ROW_LAYOUT.pick,
    ]) {
      expect(m, cls).toContain(`class="${cls}`);
    }
    expect(m).toContain(` ${LIVE_ROW_LAYOUT.face}" aria-hidden="true"`);
  });
});

describe("directo-fila.css: the geometry of the row (D6, final/v2)", () => {
  const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-fila.css", import.meta.url)), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

  it("seven columns on a wide screen, with the 150 px state column first", () => {
    expect(css).toMatch(/\.dir \.board--dir \.fr\s*\{[^}]*grid-template-columns:\s*150px minmax\(0, ?1fr\) 30px minmax\(0, ?1fr\) 140px 84px 170px/);
  });

  it("faces of 40 px, 36 px at ≤ 480 px", () => {
    // A square box (the plate alone is 1.02 wide): the names did not move with the plate.
    expect(css).toMatch(/\.dir \.fr__av\s*\{[^}]*--h:\s*40px;[^}]*width:\s*var\(--h\);[^}]*height:\s*var\(--h\)/);
    expect(css).toMatch(/@media \(max-width:\s*480px\)\s*\{[\s\S]*?\.dir \.fr__av\s*\{\s*--h:\s*36px;/);
  });

  it("c4: faces of 56 px from 1240 px (as /eventos), in their own block", () => {
    const block = css.match(/@media \(min-width:\s*1240px\)\s*\{\s*\.dir \.fr__av\s*\{([^}]*)\}\s*\}/);
    expect(block, "the 1240 px block with only the face rule").not.toBeNull();
    expect(block![1].trim()).toBe("--h: 56px;");
  });

  it("the loser's face in grey is static (.pf--dim): no transition in the sheet touches it, and no rule frames a face", () => {
    const system = readFileSync(fileURLToPath(new URL("../../app/retransmision.css", import.meta.url)), "utf8");
    expect(system).toMatch(/\.pf--dim \.pf__cut img\{filter:grayscale/);
    expect(system).not.toMatch(/\.pf(?![a-z])[^{}]*\{[^}]*(?:transition|animation)/);
    expect(css).not.toMatch(/transition[^;]*filter/);
    for (const [, body] of css.matchAll(/\.fr__av[^{}]*\{([^}]*)\}/g)) expect(body).not.toMatch(/box-shadow|background|border/);
  });
});

// 5-dic, the owner's capture of «Resultados» (~17:30, ~1475 px): «Por empezar» rows carry the corner dot
// (.mk, 0.62em of .95rem ≈ 9 px) and «Finalizada» rows the V/D box (.res, 1.9em of .82rem ≈ 25 px), so the
// face and the name slid ~15 px between rows. Every corner now puts its mark in ONE fixed slot (.fr__mk),
// as wide as the V/D box, whatever the mark is. e2e/directo-estados.spec.ts measures the names' TEXT.
describe("LiveBoutRow: the mark's slot is the same in every row (5-dic)", () => {
  const slotOpen = '<span class="fr__mk">';
  const cases: Array<[string, string]> = [
    ["Por empezar", html(row(bout()))],
    ["A continuación", html(row(bout(), { state: "next" }))],
    ["En curso", html(row(bout(), { state: "live", confirmed: true, clock: "3:12" }))],
    ["Esperando", html(row(bout(), { state: "sealing" }))],
    ["Finalizada (V/D)", html(row(decided, { state: "finished" }))],
    ["Finalizada (empate)", html(row(bout({ method: "Decision - Majority", winnerId: null }), { state: "finished", outcome: "draw" }))],
    ["Finalizada (sin ganador aún)", html(row(bout(), { state: "finished", endedAt: new Date() }))],
  ];

  for (const [name, m] of cases) {
    it(`${name}: each corner opens with the slot, and the slot holds the mark and nothing else`, () => {
      for (const side of ["r", "b"] as const) {
        const c = corner(m, side);
        const afterOpen = c.slice(c.indexOf(">") + 1);
        expect(afterOpen.startsWith(slotOpen), `${side}: ${afterOpen.slice(0, 80)}`).toBe(true);
        const inner = /^<span class="fr__mk">(<span class="(?:mk mk--[rb]|res res--[vdn])"[^>]*>[^<]*<\/span>)<\/span>/.exec(afterOpen);
        expect(inner, `${side}: the slot does not hold exactly one mark`).not.toBeNull();
      }
    });
  }

  it("LIVE_ROW_LAYOUT names the slot", () => {
    expect((LIVE_ROW_LAYOUT as Record<string, unknown>).mark).toBe("fr__mk");
  });

  const fila = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-fila.css", import.meta.url)), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const system = readFileSync(fileURLToPath(new URL("../../app/retransmision.css", import.meta.url)), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

  it("the slot is as wide as the V/D box of retransmision.css, and never shrinks or grows", () => {
    const res = /(?:^|\n)\.res\{([^}]*)\}/.exec(system);
    expect(res, "no .res rule in retransmision.css").not.toBeNull();
    const em = Number(/width:([\d.]+)em/.exec(res![1])?.[1]);
    const rem = Number(/font:\d+ ([\d.]+)rem/.exec(res![1])?.[1]);
    expect(em * rem).toBeCloseTo(1.558, 3);
    const slot = /\.dir \.fr__mk\s*\{([^}]*)\}/.exec(fila);
    expect(slot, "no .dir .fr__mk rule in directo-fila.css").not.toBeNull();
    expect(slot![1]).toMatch(/flex:\s*none/);
    expect(slot![1]).toMatch(/justify-content:\s*center/);
    const width = /width:\s*calc\(([\d.]+) \* ([\d.]+)rem\)/.exec(slot![1]);
    expect(width, "the slot's width is not calc(<em> * <rem>rem)").not.toBeNull();
    expect(Number(width![1])).toBe(em);
    expect(Number(width![2])).toBe(rem);
  });
});

// [t6-4] Mejora 2, option 3: in the row, ONE mark only when the model's frozen
// pick and the bookmakers' favourite are different fighters. Topuria (red) is
// the bookmakers' favourite (1,40 / 3,20); the model backs Luna at 57 %.
describe("[t6-4] la marca del modelo en la fila, solo cuando no coincide con las casas", () => {
  const withModel = (r: LiveRow, model: number | null) =>
    renderToStaticMarkup(createElement(LiveBoutRow, { row: r, model, proEnabled: false }));

  it("antes del resultado: «≠ Modelo: Luna» dentro de la columna del favorito", () => {
    const out = withModel(row(bout()), 0.43);
    expect(out).toContain('<span class="fr__mm" title="El modelo va con Santiago Luna y las casas con Aleksandre Topuria">');
    expect(out.replace(/<[^>]+>/g, "")).toContain("≠Modelo: Luna");
    expect(out.indexOf("fr__mm")).toBeGreaterThan(out.indexOf('class="fr__p"'));
  });

  it("al acabar (gana Luna): «✓ Acertó el modelo»; si gana Topuria, «✗ Falló el modelo»", () => {
    const luna = bout({ winnerId: 2, method: "Decision - Split", endRound: 3, endTime: "5:00" });
    expect(withModel(row(luna, { state: "finished" }), 0.43).replace(/<[^>]+>/g, "")).toContain("✓Acertó el modelo");
    const topuria = bout({ winnerId: 1, method: "KO/TKO", endRound: 1, endTime: "2:10" });
    expect(withModel(row(topuria, { state: "finished" }), 0.43).replace(/<[^>]+>/g, "")).toContain("✗Falló el modelo");
  });

  it("si coinciden o no hay modelo congelado: la fila de siempre, byte a byte", () => {
    expect(withModel(row(bout()), 0.7)).toBe(html(row(bout())));
    expect(withModel(row(bout()), null)).toBe(html(row(bout())));
  });

  it("con el interruptor Pro encendido: ninguna marca del modelo", () => {
    const out = renderToStaticMarkup(createElement(LiveBoutRow, { row: row(bout()), model: 0.43, proEnabled: true }));
    expect(out).not.toContain("fr__mm");
    expect(out).not.toContain("Modelo");
  });
});
