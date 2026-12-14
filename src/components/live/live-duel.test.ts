import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveDuel, LivePrediction, openerNoOddsNote, waitLineOf, type DuelPhase } from "@/components/live/live-duel";
import { LiveWhy } from "@/components/live/live-why";
import { cardPick } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { boutOutcome } from "@/lib/fight-result";
import type { LiveRow } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// THE DUEL OF THE «AHORA» BLOCK (tanda 6b, piece B5 + amendments 5 and 14 of
// plan-t6b): the two corners of the fight the page is about, and the «.pr» cell
// (odds bar + verdict) that sits under the player. face-off.tsx is not touched
// (D10): this is a new component. Server markup only: renderToStaticMarkup.

const NOW = new Date("2026-11-21T14:00:00Z");

function fighter(id: number, name: string, [wins, losses, draws]: [number, number, number]): EventBoutFighter {
  return {
    id,
    name,
    nickname: "El Apodo",
    headshotUrl: null,
    nationality: "Spain",
    wins,
    losses,
    draws,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

/** Rojas (red) is the bookmakers' favourite at 71 %. */
function bout(over: Partial<EventBout> = {}): EventBout {
  return {
    fightId: 101,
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
    oddsRed: 1 / 0.71,
    oddsBlue: 1 / 0.29,
    red: fighter(1, "Aitor Rojas", [12, 2, 0]),
    blue: fighter(2, "Bruno Azcona", [15, 3, 1]),
    ...over,
  };
}

function row(b: EventBout, over: Partial<LiveRow> = {}): LiveRow {
  return {
    bout: b,
    state: "live",
    confirmed: true,
    outcome: boutOutcome({ winnerId: b.winnerId, method: b.method, redId: b.red.id, blueId: b.blue.id }),
    pick: cardPick(b),
    position: 7,
    total: 12,
    clock: "2:41",
    endedAt: null,
    ...over,
  };
}

const BODIES = {
  red: { fullBodyUrl: "https://cdn.test/rojas.png", standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null },
  blue: { fullBodyUrl: "https://cdn.test/azcona.png", standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null },
};

const SIG = { red: 41, blue: 27 };
const NBSP = " ";

/** Azcona (blue, the underdog) wins by decision, R3 5:00. */
const UPSET = bout({ winnerId: 2, method: "Decision - Unanimous", endRound: 3, endTime: "5:00" });
/** Rojas (red, the favourite) wins by KO/TKO, R2 4:58. */
const FAV_WINS = bout({ winnerId: 1, method: "KO/TKO", endRound: 2, endTime: "4:58" });

function duel(fase: DuelPhase, r: LiveRow, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(LiveDuel, { fase, row: r, bodies: BODIES, sig: SIG, now: NOW, ...extra }),
  );
}

function pred(fase: DuelPhase, r: LiveRow, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(createElement(LivePrediction, { fase, row: r, ...extra }));
}

/** The text a reader gets: the markup without its tags. */
const text = (html: string) => html.replace(/<[^>]+>/g, "");
const count = (html: string, re: RegExp) => (html.match(new RegExp(re.source, "g")) ?? []).length;
/** The opening tag of the first element whose class list holds `cls`. */
const tagWith = (html: string, cls: string) => html.match(new RegExp(`<[a-z]+[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`))?.[0] ?? "";

const DUEL_CSS = () => readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
/** The phone block of directo-duelo.css (≤ 900 px), comments out. */
const PHONE = () => {
  const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
  const start = css.indexOf("@media (max-width:900px)");
  return css.slice(start, css.indexOf("@media (prefers-reduced-motion", start));
};
/** The desktop block of directo-duelo.css (≥ 901 px), comments out. */
const DESK = () => {
  const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
  const start = css.indexOf("@media (min-width:901px)");
  return css.slice(start, css.indexOf("@media (max-width:900px)", start));
};
/** The rules every width shares (before the first @media), comments out. */
const BASE = () => {
  const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
  return css.slice(0, css.indexOf("@media"));
};
/** [selector, body] of every plain rule of a block (the @media line stays out). */
const rulesIn = (css: string): [string, string][] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].replace(/^[\s\S]*@media[^{]*$/, "").trim(), m[2]]);
/** The body of the rule whose selector is exactly `sel`. */
const rule = (css: string, sel: string) => rulesIn(css).find(([s]) => s === sel)?.[1] ?? "";
const TOKENS: Record<string, number> = { "--s1": 4, "--s2": 8, "--s3": 12, "--s4": 16, "--s5": 24, "--s6": 32, "--dir-pais-h": 0 };
/** A calc() of px, rem and the spacing tokens, with --n-xl at `nxl` px. */
function evalCalc(expr: string, nxl: number): number {
  const js = expr
    .replace(/^calc/, "")
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
      if (name === "--n-xl") return String(nxl);
      if (!(name in TOKENS)) throw new Error(`unknown token ${name}`);
      return String(TOKENS[name]);
    })
    .replace(/([\d.]+)rem/g, (_, v: string) => String(Number(v) * 16))
    .replace(/([\d.]+)px/g, "$1");
  if (!/^[\d.\s()+*/-]+$/.test(js)) throw new Error(`not a plain calc: ${expr}`);
  return Function(`return (${js});`)() as number;
}

describe("LiveDuel: the duel per phase", () => {
  it("combate → the two cut-outs with their alt, and the XL figure once per corner", () => {
    const html = duel("combate", row(bout()));
    expect(html).toContain('data-fase="combate"');
    expect(html).toContain('alt="Foto de cuerpo entero de Aitor Rojas"');
    expect(html).toContain('alt="Foto de cuerpo entero de Bruno Azcona"');
    expect(count(html, /class="num num-xl"/)).toBe(2);
    expect(html).toMatch(/class="num num-xl"[^>]*>41</);
    expect(html).toMatch(/class="num num-xl"[^>]*>27</);
    // the lead bar: red's share of the significant strikes, with its accessible name
    expect(html).toContain('class="lb"');
    expect(html).toContain("Quién va por delante · golpes significativos");
    expect(html).toMatch(/--k:0\.603/);
    expect(html).toContain('aria-label="Rojas 41, Azcona 27"');
    expect(html).not.toContain("sealing");
    expect(html).not.toContain('class="seal"');
  });

  it("combate without stats yet → 0 and 0, the bar split in half", () => {
    const html = duel("combate", row(bout()), { sig: null });
    expect(html).toMatch(/class="num num-xl"[^>]*>0</);
    expect(html).toMatch(/--k:0\.5/);
  });

  it("sin foto → the silhouette in both corners", () => {
    const html = duel("combate", row(bout()), { bodies: null });
    expect(html).toContain('alt="Silueta de Aitor Rojas (sin foto)"');
    expect(html).toContain('alt="Silueta de Bruno Azcona (sin foto)"');
  });

  it("sin foto in a women's fight → the female silhouette (the division reaches FighterFullBody)", () => {
    const women = bout({
      weightClass: "Women's Strawweight",
      red: fighter(1, "Ana Rubio", [9, 1, 0]),
      blue: fighter(2, "Berta Sanz", [11, 4, 0]),
    });
    const html = duel("combate", row(women), { bodies: null });
    // the two <img> (React also adds a <link rel="preload"> for one of them)
    expect(count(html, /<img[^>]*src="\/fighters\/silhouette-body-female\.webp"/)).toBe(2);
    expect(html).not.toContain("silhouette-body-male");
  });

  it("the photo box is a wrapper of our own (.duel__img), not FighterFullBody's root, which carries Tailwind's «relative»", () => {
    // @layer utilities beats @layer components: «position:absolute; inset:0» on
    // an element that also has the «relative» utility never applies.
    const html = duel("combate", row(bout()));
    expect(count(html, /class="duel__img"/)).toBe(2);
    expect(html).not.toMatch(/class="[^"]*\brelative\b[^"]*\bduel__img\b/);
    expect(html).not.toMatch(/class="[^"]*\bduel__img\b[^"]*\brelative\b/);
    // FighterFullBody fills the wrapper and leans towards the centre line
    const roots = html.match(/<div data-photo-kind="[^"]+" class="[^"]*"/g) ?? [];
    expect(roots).toHaveLength(2);
    expect(roots[0]).toMatch(/\bh-full\b/);
    expect(roots[0]).toMatch(/\bjustify-end\b/);
    expect(roots[1]).toMatch(/\bjustify-start\b/);
  });

  it("resultado → the loser dimmed (.fx--lose, photo .is-lose), the seal on the winner, never red", () => {
    const html = duel("resultado", row(UPSET, { state: "finished" }));
    expect(html).toContain('data-lose="r"');
    expect(tagWith(html, "fx--r")).toContain("fx--lose");
    expect(tagWith(html, "fx--b")).toContain("fx--win");
    expect(tagWith(html, "duel__ph--r")).toContain("is-lose");
    expect(tagWith(html, "duel__ph--b")).toContain("is-win");
    expect(count(html, /class="seal"/)).toBe(1);
    // the seal sits in the winner's corner, in ink: no red plate
    const blue = html.slice(html.indexOf("fx--b"));
    expect(text(blue)).toContain("Gana Azcona");
    const seal = html.slice(html.indexOf('class="seal"'), html.indexOf("</div>", html.indexOf('class="seal"')));
    expect(seal).not.toMatch(/plate--tally|plate--blue|--acc|tally-fill/);
    expect(seal).toContain("Decisión\u00a0· R3\u00a0· 5:00");
    expect(seal).toContain("Provisional");
    expect(html).toContain("Golpes significativos · total del combate");
    expect(html).toMatch(/class="mid"[\s\S]*?Final/);
  });

  it("resultado with a draw → nobody dimmed, no seal, «Empate» in the middle", () => {
    const html = duel("resultado", row(bout({ method: "Decision - Majority", endRound: 3, endTime: "5:00" }), { state: "finished" }));
    expect(html).not.toContain("fx--lose");
    expect(html).not.toContain("data-lose");
    expect(html).not.toContain('class="seal"');
    expect(html).toMatch(/class="mid"[\s\S]*?Empate/);
  });

  it("sellando → «Esperando al ganador» WITHOUT role=status (the page's p.sr is the only notice)", () => {
    const endedAt = new Date(NOW.getTime() - 7 * 60_000 - 20_000);
    const html = duel("sellando", row(bout(), { state: "sealing", endedAt }));
    expect(html).toContain('data-fase="sellando"');
    // 6-dic, option 3 of directo-1-sellando: the owner's title, no promise of minutes.
    expect(html).toContain("<b>Esperando al ganador</b>");
    expect(html).not.toContain("Sellando");
    expect(html).not.toMatch(/1-2 minutos/);
    expect(html).toContain("ESPN ya ha cerrado el combate y todavía no publica quién gana. Aquí no se adivina.");
    // how long ESPN has been without a winner, from endedAt, whole minutes (no seconds hand)
    expect(html).toContain('<span class="sealing__w">ESPN cerró el combate hace 7 min</span>');
    // the phone's foot is one line: the count REPLACES the short line, it is not added
    expect(html).toContain('<span class="sealing__s">ESPN lo cerró hace 7 min</span>');
    expect(count(html, /class="sealing__s"/)).toBe(1);
    expect(html).not.toContain("role=\"status\"");
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain('class="lb"');
    expect(html).not.toContain('class="seal"');
    expect(count(html, /class="num num-xl"/)).toBe(2);
    // the mock-up's option 3: «Final» under the glove, as the head's «Final» (the figures keep «golpes sig.»)
    expect(html).toMatch(/class="mid"[\s\S]*?<span>Final<\/span>/);
  });

  it("sellando: under a minute says so; without endedAt there is no count and the phone keeps «Aquí no se adivina»", () => {
    const fresh = duel("sellando", row(bout(), { state: "sealing", endedAt: new Date(NOW.getTime() - 40_000) }));
    expect(fresh).toContain("ESPN cerró el combate hace menos de 1 min");
    expect(fresh).toContain('<span class="sealing__s">ESPN lo cerró hace menos de 1 min</span>');
    const unknown = duel("sellando", row(bout(), { state: "sealing", endedAt: null }));
    expect(unknown).not.toContain("sealing__w");
    expect(unknown).toContain('<span class="sealing__s">Aquí no se adivina</span>');
  });

  // [b-jueces] (the owner, 7-dic): the long case of directo-1-sellando.html, option 3.
  it("b-jueces: al final del último asalto → «Decisión de los jueces» y «ESPN cerró el R3 hace 7 min» (también en el móvil)", () => {
    const endedAt = new Date(NOW.getTime() - 7 * 60_000 - 20_000);
    const html = duel("sellando", row(bout(), { state: "sealing", endedAt, lastRound: { round: 3, judges: true } }));
    expect(html).toContain("<b>Decisión de los jueces</b>");
    expect(html).not.toContain("Esperando al ganador");
    expect(html).toContain("Se acabó el 3.er asalto y deciden los jueces; ESPN aún no publica quién gana. Aquí no se adivina.");
    expect(html).toContain('<span class="sealing__w">ESPN cerró el R3 hace 7 min</span>');
    // the mock-up's phone line, as is: «ESPN cerró el R3 hace 7 min»
    expect(html).toContain('<span class="sealing__s">ESPN cerró el R3 hace 7 min</span>');
    expect(count(html, /class="sealing__s"/)).toBe(1);
    expect(html).toMatch(/class="mid"[\s\S]*?<span>Final<\/span>/);
  });

  it("b-jueces: KO en el último asalto → «Esperando al ganador», pero lo cerrado es el R3", () => {
    const endedAt = new Date(NOW.getTime() - 2 * 60_000);
    const html = duel("sellando", row(bout(), { state: "sealing", endedAt, lastRound: { round: 3, judges: false } }));
    expect(html).toContain("<b>Esperando al ganador</b>");
    expect(html).toContain('<span class="sealing__w">ESPN cerró el R3 hace 2 min</span>');
    expect(html).toContain('<span class="sealing__s">ESPN cerró el R3 hace 2 min</span>');
  });

  it("b-jueces: la línea de espera bajo la barra nombra a los jueces", () => {
    const html = pred("sellando", row(bout(), { state: "sealing", lastRound: { round: 3, judges: true } }));
    expect(html).toContain('<p class="pr__wait">Los jueces dirán si ganó el favorito.</p>');
  });

  it("sellando: both corners in colour (the grey is only the loser's, once ESPN names a winner)", () => {
    const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css).not.toMatch(/\[data-fase="sellando"\][^{]*\.duel__ph\s*\{[^}]*filter/);
    expect(css).not.toMatch(/\[data-fase="sellando"\][^{]*\.duel__luz\s*\{[^}]*opacity:\s*0/);
    const html = duel("sellando", row(bout(), { state: "sealing" }));
    expect(html).not.toContain("is-lose");
  });

  // D9b (the owner, 6-dic, option 1 of directo-4-resultado): from second 0 of
  // «resultado», a strip «A continuación» with the next fight and its favourite.
  const NEXT = row(
    bout({
      fightId: 102,
      boutOrder: 6,
      red: fighter(3, "Levan Chokheli", [15, 3, 0]),
      blue: fighter(4, "Islam Dulatov", [12, 1, 0]),
      oddsRed: 1 / 0.41,
      oddsBlue: 1 / 0.59,
    }),
    { state: "next", confirmed: false, position: 8, clock: null },
  );

  it("resultado + upNext → «A continuación · Chokheli vs. Dulatov · Combate 8 de 12 · Favorito de las casas: Dulatov 59 %»", () => {
    const html = duel("resultado", row(UPSET, { state: "finished" }), { upNext: NEXT });
    expect(tagWith(html, "duel")).toContain("data-next");
    const nx = html.slice(html.indexOf('<div class="nx"'), html.indexOf("</div>", html.indexOf('<div class="nx"')) + 6);
    expect(text(nx)).toBe("A continuación Chokheli vs. Dulatov" + "Combate 8 de 12 · Favorito de las casas: Dulatov 59" + NBSP + "%");
    // the phone drops «de las casas» (one line in the foot), the desktop keeps it
    expect(nx).toContain('<span class="nx__x"> de las casas</span>');
    // no red: it is neither action nor live nor a result (DESIGN.md)
    expect(nx).not.toMatch(/tally|plate--red|live/);
    // React #418: nothing block-level inside a <p>
    expect(nx).not.toMatch(/<p[^>]*>(?:(?!<\/p>)[\s\S])*<div/);
    // it is there from second 0 and does not replace the result: the seal stays
    expect(html).toContain('class="seal"');
  });

  it("the strip: no odds → no favourite; never outside «resultado»; never without upNext", () => {
    const noOdds = row(bout({ fightId: 103, oddsRed: null, oddsBlue: null }), { state: "pending", confirmed: false, position: 9 });
    const plain = duel("resultado", row(UPSET, { state: "finished" }), { upNext: noOdds });
    expect(text(plain)).toContain("Combate 9 de 12");
    expect(text(plain)).not.toContain("Favorito");
    expect(duel("combate", row(bout()), { upNext: NEXT })).not.toContain('class="nx"');
    expect(duel("entre", row(bout(), { state: "next", confirmed: false }), { upNext: NEXT })).not.toContain('class="nx"');
    const bare = duel("resultado", row(UPSET, { state: "finished" }));
    expect(bare).not.toContain('class="nx"');
    expect(tagWith(bare, "duel")).not.toContain("data-next");
  });

  it("the strip on the phone (P0-4): in the foot's box, instead of the bar and the method line, never under it", () => {
    const phone = PHONE();
    expect(phone).toMatch(/\.dir \.duel > \.nx \{[^}]*grid-row: 3;[^}]*height: 4\.25rem;/);
    expect(phone).toMatch(/\.dir \.duel\[data-next\] > \.duel__slot \{[^}]*visibility: hidden;/);
    expect(phone).toMatch(/\.dir \.duel\[data-next\] \.seal \.seal__m \{[^}]*display: none;/);
    expect(phone).toMatch(/\.dir \.nx__x \{[^}]*display: none;/);
  });

  it("previa → the countdown to the first fight, and no lead bar and no XL figure", () => {
    const startsAt = new Date(NOW.getTime() + (2 * 60 + 5) * 60_000);
    const html = duel("previa", row(bout(), { state: "next", confirmed: false, position: 1 }), { startsAt, sig: null });
    expect(html).toContain('class="clockrow panel"');
    expect(html).toContain('role="timer"');
    // the opener is a preliminary (cardSegment «prelims»): the mock-up's words
    expect(html).toContain("Faltan para las preliminares · ");
    expect(html).toContain('aria-label="Faltan 2 horas y 5 minutos para las preliminares"');
    // s22: two digits for the hours too («02 : 05»), as the minutes
    expect(html).toMatch(/data-u="h"[^>]*>02</);
    expect(html).toMatch(/data-u="m"[^>]*>05</);
    expect(html).not.toContain('class="lb"');
    expect(html).not.toContain("num-xl");
    expect(html).toMatch(/class="mid"[\s\S]*?Combate 1/);
    // «abre la noche» once, under the red corner only (directo.html: fx('r',…,{sub:'abre la noche'}) + fx('b',…,{}))
    expect(count(html, /abre la noche/)).toBe(1);
    expect(html.slice(html.indexOf("fx--r"), html.indexOf("fx--b"))).toContain("abre la noche");
  });

  it("previa of a card without prelims → «Faltan para el primer combate», never «las preliminares»", () => {
    const startsAt = new Date(NOW.getTime() + 30 * 60_000);
    const html = duel("previa", row(bout({ cardSegment: "main" }), { state: "next", confirmed: false, position: 1 }), { startsAt, sig: null });
    expect(html).toContain("Faltan para el primer combate · ");
    expect(html).toContain('minutos para el primer combate"');
    expect(html).not.toContain("preliminares");
  });

  it("previa past its time → «Empieza ya», never a negative clock", () => {
    const html = duel("previa", row(bout(), { state: "next", confirmed: false, position: 1 }), {
      startsAt: new Date(NOW.getTime() - 60_000),
    });
    expect(html).toContain("Empieza ya");
    expect(html).not.toMatch(/>-\d/);
  });

  it("entre → the next two with «Casas NN %», «Siguiente», no lead bar, no XL figure, no «Paseíllo»", () => {
    const html = duel("entre", row(bout({ fightId: 108 }), { state: "next", confirmed: false, position: 8 }), { sig: null });
    expect(html).toContain('data-fase="entre"');
    expect(html).toMatch(/fx--r[\s\S]*?Casas 71 %/);
    expect(html).toMatch(/fx--b[\s\S]*?Casas 29 %/);
    expect(html).toMatch(/class="mid"[\s\S]*?Siguiente/);
    expect(html).not.toContain('class="lb"');
    // no figure to read: the only XL figures are the held, hidden ones (P0-4, see below)
    expect(count(html, /class="num num-xl"/)).toBe(count(html, /class="fx__big fx__big--hold" aria-hidden="true"/));
    expect(html).toContain('class="lb__note"');
    expect(html).not.toMatch(/Paseíllo/i);
  });

  it("entre with a 50/50 line → no «Casas» names a favourite", () => {
    const html = duel("entre", row(bout({ oddsRed: 1.91, oddsBlue: 1.91 }), { state: "next", confirmed: false }), { sig: null });
    expect(html).not.toContain("Casas 50");
  });

  it("terminado → the main event with its seal and «Estelar», and no lead bar", () => {
    const html = duel("terminado", row(FAV_WINS, { state: "finished" }), { sig: null });
    expect(html).not.toContain('class="lb"');
    expect(html).toMatch(/class="mid"[\s\S]*?Estelar/);
    expect(tagWith(html, "fx--b")).toContain("fx--lose");
    expect(text(html)).toContain("Gana Rojas");
    expect(html).toContain("KO/TKO\u00a0· R2\u00a0· 4:58");
  });

  // banderas (the owner, 6-dic, option 1 of banderas.html): r-6 is lifted on
  // purpose. BEFORE, the phone's corners carried only the record. NOW every
  // corner carries the flag and the country in Spanish before the record, at
  // every width (the piece sits OUTSIDE .fx__x, which the phone still hides).
  it("banderas: every corner carries flag · country · record; the extras stay in .fx__x, hidden ≤ 900 px", () => {
    const fases: [DuelPhase, LiveRow][] = [
      ["previa", row(bout(), { state: "next", confirmed: false, position: 1 })],
      ["combate", row(bout())],
      ["sellando", row(bout(), { state: "sealing" })],
      ["resultado", row(UPSET, { state: "finished" })],
      ["entre", row(bout(), { state: "next", confirmed: false })],
      ["terminado", row(FAV_WINS, { state: "finished" })],
    ];
    for (const [fase, r] of fases) {
      const html = duel(fase, r, { startsAt: NOW });
      const subs = html.match(/<p class="fx__sub">[\s\S]*?<\/p>/g) ?? [];
      expect(subs, fase).toHaveLength(2);
      for (const sub of subs) {
        // the flag and «España», then the record alone in its <b> (no «·»: in the
        // 160-176 px corner the record goes under the country); anything else inside .fx__x
        expect(sub, fase).toMatch(
          /^<p class="fx__sub"><span class="pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/es\.svg"[^>]*\/><span class="pais__n">España<\/span><\/span><b>\d+-\d+-\d+<\/b>(?:<span class="fx__x">[^<]*<\/span>)?<\/p>$/,
        );
      }
      expect(html, fase).not.toContain("El Apodo");
    }
    // a corner without a country: only the record, as before
    const none = duel("combate", row(bout({ red: { ...bout().red, nationality: null } })), {});
    expect(none).toMatch(/<p class="fx__sub"><b>12-2-0<\/b><\/p>/);
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    const phone = css.slice(css.indexOf("@media (max-width:900px)"));
    expect(phone).toMatch(/\.fx__x\s*\{\s*display:\s*none/);
  });

  it("P0-4: combate, sellando, resultado and entre keep the same skeleton (a seal slot per corner, one foot slot)", () => {
    for (const [fase, r] of [
      ["combate", row(bout())],
      ["sellando", row(bout(), { state: "sealing" })],
      ["resultado", row(UPSET, { state: "finished" })],
      ["entre", row(bout(), { state: "next", confirmed: false })],
    ] as [DuelPhase, LiveRow][]) {
      const html = duel(fase, r);
      expect(count(html, /class="fx__seal"/), fase).toBe(2);
      expect(count(html, /class="duel__slot"/), fase).toBe(1);
      expect(count(html, /class="num num-xl"/), fase).toBe(2);
    }
  });

  it("the photo layer's CSS fades it in with opacity only, and stands still under prefers-reduced-motion", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    expect(css).toMatch(/@keyframes dir-duel-in\s*\{[^}]*opacity/);
    expect(css).toMatch(/\.duel__ph\s*\{[^}]*animation:\s*dir-duel-in/);
    expect(css).toMatch(/prefers-reduced-motion/);
  });

  it("the photo layer is keyed by fight and phase: combate → sellando mounts a new layer (so it fades in again)", () => {
    // LiveDuel has no hooks: calling it returns the element tree, keys included.
    const photoKeys = (fase: DuelPhase, r: LiveRow) => {
      const keys: string[] = [];
      const walk = (node: ReactNode) => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!isValidElement(node)) return;
        const props = node.props as { corner?: string; body?: unknown; tone?: unknown; children?: ReactNode };
        // the photo layer: the only element given a corner, a body and a tone
        if (props.corner && "body" in props && "tone" in props) keys.push(String(node.key));
        walk(props.children);
      };
      walk(LiveDuel({ fase, row: r, bodies: BODIES, sig: SIG, now: NOW }) as ReactElement);
      return keys;
    };
    const combate = photoKeys("combate", row(bout()));
    const sellando = photoKeys("sellando", row(bout(), { state: "sealing" }));
    expect(combate).toHaveLength(2);
    expect(sellando).toHaveLength(2);
    expect(combate.every((k) => k !== "null" && k.includes("101") && k.includes("combate"))).toBe(true);
    expect(sellando.every((k) => k.includes("sellando"))).toBe(true);
    expect(combate.some((k) => sellando.includes(k))).toBe(false);
  });

  it("P0-4 on desktop too: in combate, sellando, resultado and entre the seal slot and the foot slot reserve their height", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    expect(css).toContain("@media (min-width:901px)");
    const desk = css.slice(css.indexOf("@media (min-width:901px)"));
    const seal = desk.match(/([^{}]*)\.fx__seal\s*\{([^}]*)\}/);
    const slot = desk.match(/([^{}]*)\.duel__slot\s*\{([^}]*)\}/);
    expect(seal?.[2]).toMatch(/min-height:/);
    expect(slot?.[2]).toMatch(/min-height:/);
    for (const fase of ["combate", "sellando", "resultado", "entre"]) {
      expect(seal?.[1], fase).toContain(`[data-fase="${fase}"]`);
      expect(slot?.[1], fase).toContain(`[data-fase="${fase}"]`);
    }
  });

  // P0-4, fourth pass (2-dic): on the phone the seal came out cut («✓ GANA LUN»):
  // one wide plate (1.05rem, stretch 118 %) with an ellipsis, in a corner of
  // 123-158 px at 320-390. Now it is a two-line stamp of the slot's height:
  // «✓ Gana ◆» on top and the surname under it, in the names' narrow face, its
  // size scaled from the corner's width and the surname's length (--seal-n), so
  // no surname is ever cut and the slot (and the player under it) keeps its height.
  it("the seal: «Gana» and the surname are boxes of their own, and the plate carries the surname's length", () => {
    const html = duel("resultado", row(UPSET, { state: "finished" }));
    expect(html).toContain('<span class="plate seal__w" style="--seal-n:6">');
    expect(html).toContain('<span class="seal__g">Gana</span> <span class="seal__n">Azcona</span>');
    const long = bout({
      winnerId: 2,
      method: "KO/TKO",
      endRound: 1,
      endTime: "3:10",
      blue: fighter(2, "Jack Della Maddalena", [18, 2, 0]),
    });
    const surname = displayLastName("Jack Della Maddalena");
    expect(surname.length, surname).toBeGreaterThanOrEqual(8);
    const longHtml = duel("resultado", row(long, { state: "finished" }));
    expect(longHtml).toContain(`style="--seal-n:${surname.length}"`);
    expect(text(longHtml)).toContain(`Gana ${surname}`);
  });

  it("the seal on the phone: a stamp of the slot's height, never an ellipsis, the surname sized to fit 320 px", () => {
    const phone = PHONE();
    const seal = rule(phone, ".dir .fx__seal");
    expect(seal).toMatch(/height:\s*2\.15rem/);
    // the corner's width is the size's yardstick: a container the full width of the corner
    // (declared once for every width, BASE)
    const base = rule(BASE(), ".dir .fx__seal");
    expect(base).toMatch(/container-type:\s*inline-size/);
    expect(base).toMatch(/align-self:\s*stretch/);
    const plate = rule(phone, ".dir .seal .seal__w");
    expect(plate).toMatch(/height:\s*2\.15rem/);
    expect(rule(phone, ".dir .seal")).toMatch(/margin-top:\s*0/);
    // nothing in the seal cuts: no ellipsis, no hidden overflow (e2e/directo-estados measures it)
    for (const [sel, body] of rulesIn(phone)) {
      // .seal, .seal__w, .seal__n, .fx__seal… but not .sealing (the sellando panel, another box)
      if (!/(\.|__)seal(?:__\w+)?(?![\w-])/.test(sel)) continue;
      expect(body, sel).not.toMatch(/text-overflow|overflow:\s*hidden/);
    }
    const name = rule(phone, ".dir .seal__n");
    // the face and the single line are the stamp's at every width (BASE); the size is the phone's
    const nameBase = rule(BASE(), ".dir .seal__n");
    expect(nameBase).toMatch(/white-space:\s*nowrap/);
    expect(nameBase).toMatch(/font-stretch:\s*66%/);
    const size = name.match(/font-size:\s*min\(1\.05rem,\s*calc\(\(100cqi - (\d+)px\) \/ \(var\(--seal-n\) \* ([\d.]+)\)\)\)/);
    expect(size, "the surname's size: min(1.05rem, (corner − padding) / (length × em per letter))").not.toBeNull();
    const [pad, perLetter] = [Number(size![1]), Number(size![2])];
    // Saira at wdth 66 / wght 800, measured with fontTools on the self-hosted woff2 (2-dic): the
    // widest real surnames run 0.41-0.48 em a letter («Della Maddalena» 0.412, «Muhammad Mokaev» 0.479).
    expect(perLetter).toBeGreaterThanOrEqual(0.48);
    // the plate's side padding fits inside what the rule takes off
    expect(pad).toBeGreaterThanOrEqual(16);
    // h-7: at 320 px the side column is 84 px, but never narrower than 22 px + 6.2 px a letter of
    // the longer surname (--duel-n): 115 px for a 15-letter one, which still gets 12 px or more
    const c320 = Math.max(84, 22 + 6.2 * 15);
    const at320 = Math.min(16.8, (c320 - pad) / (15 * perLetter));
    expect(at320).toBeGreaterThanOrEqual(12);
  });

  it("entre holds the XL figure's box (hidden), so the duel is as tall as in combate and the player does not move", () => {
    const html = duel("entre", row(bout(), { state: "next", confirmed: false }), { sig: null });
    const held = html.match(/<div class="fx__big fx__big--hold" aria-hidden="true">[\s\S]*?<\/div>/g) ?? [];
    expect(held).toHaveLength(2);
    // the same boxes as the real figure: the number and its small «golpes sig.»
    for (const box of held) {
      expect(box).toMatch(/<span class="num num-xl">0<\/span>/);
      expect(box).toContain("<small>");
    }
    expect(DUEL_CSS()).toMatch(/\.dir \.fx__big--hold\s*\{\s*visibility:\s*hidden/);
    // the live phases draw the real one, never the held one
    expect(duel("combate", row(bout()))).not.toContain("fx__big--hold");
  });

  it("the phone's duel height is ONE rule (--dir-duel-h, with the XL figure's size): the duel holds it and the skeleton reserves it", () => {
    const phone = PHONE();
    const def = rule(phone, ".dir").match(/--dir-duel-h:\s*(calc\([^;]+\));/);
    expect(def, "--dir-duel-h is not declared on .dir at ≤ 900 px").not.toBeNull();
    expect(def![1]).toContain("var(--n-xl)");
    // 322.4 px with the figure at its 64 px floor (320-799 px), 330.4 at 900 px (8vw = 72 px): measured on 2-dic
    expect(evalCalc(def![1], 64)).toBeCloseTo(322.4, 1);
    expect(evalCalc(def![1], 72)).toBeCloseTo(330.4, 1);
    // banderas (6-dic): ≤ 600 px the country takes a line over the record, and the duel reserves it
    expect(def![1]).toContain("var(--dir-pais-h)");
    const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
    const small = css.slice(css.indexOf("@media (width <= 600px)"));
    expect(rule(small, ".dir")).toMatch(/--dir-pais-h:\s*17px/);
    const held = rulesIn(phone).find(([sel]) => /\.dir \.duel:is\(/.test(sel));
    expect(held, "the duel does not hold --dir-duel-h").toBeDefined();
    for (const fase of ["combate", "sellando", "resultado", "entre"]) expect(held![0], fase).toContain(`[data-fase="${fase}"]`);
    expect(held![1]).toMatch(/min-height:\s*var\(--dir-duel-h\)/);
  });

  it("the GANA seal's corner mark keeps the corner's colour (it sits on an ink plate)", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    expect(css).toMatch(/\.dir \.seal__w \.mk--r\s*\{\s*color:\s*var\(--tally-fill\)/);
    expect(css).toMatch(/\.dir \.seal__w \.mk--b\s*\{\s*color:\s*var\(--blue-fill\)/);
  });

  // P0-4, fifth pass (2-dic, adversarial review): on the desktop the seal was
  // «✓ GANA LUNA ◆» on one nowrap line at 1.3rem plus two plates, so in a corner
  // of 176-331 px (901-1280) it wrapped into three rows (≈ 108 px) over its
  // 5.25rem slot, and the GANA plate itself (239 px with «Luna», ≈ 400 with «Della
  // Maddalena») went over its corner onto the glove. On the phone the name was cut
  // with an ellipsis («DELLA MADDALENA», 162 px in 143) and the method line was
  // hidden. Every piece is now sized from its corner (container units) and its
  // length, and every slot reserves the worst case. e2e/directo-estados measures it.
  it("the plates carry their lengths: the method line (--seal-m) and the name (--name-n)", () => {
    const html = duel("resultado", row(UPSET, { state: "finished" }));
    expect(html).toContain('<span class="plate plate--line seal__m" style="--seal-m:20">Decisión\u00a0· R3\u00a0· 5:00</span>');
    expect(html).toContain('<p class="fx__name" style="--name-n:6;--name-w:6">');
    expect(html).toContain('<p class="fx__name" style="--name-n:5;--name-w:5">');
    const long = duel("combate", row(bout({ blue: fighter(2, "Jack Della Maddalena", [18, 2, 0]) })));
    expect(long).toContain(`<p class="fx__name" style="--name-n:${displayLastName("Jack Della Maddalena").length};--name-w:10">`);
  });

  it("the seal on the desktop: the same two-line stamp, every plate sized from its corner, the slot holding three rows", () => {
    const desk = DESK();
    const base = rule(BASE(), ".dir .fx__seal");
    // the corner's width is the yardstick, at every width: the slot is the container
    expect(base).toMatch(/container-type:\s*inline-size/);
    expect(base).toMatch(/align-self:\s*stretch/);
    // «✓ Gana ◆» over the surname, in a plate of a fixed height
    const stamp = rule(desk, ".dir .seal .seal__w");
    const stampH = stamp.match(/(?:^|;)\s*height:\s*([\d.]+)rem/);
    expect(stampH, "the desktop stamp has no fixed height").not.toBeNull();
    const plateFont = Number(stamp.match(/font-size:\s*([\d.]+)rem/)?.[1]);
    expect(plateFont).toBeGreaterThan(0);
    expect(rule(BASE(), ".dir .seal .seal__w")).toMatch(/grid-template-columns:/);
    expect(stamp).not.toMatch(/white-space:\s*nowrap|text-overflow|overflow:\s*hidden/);
    // the surname: min(cap, (corner − the plate's side padding) / (length × em per letter))
    const name = rule(desk, ".dir .seal__n").match(
      /font-size:\s*min\(([\d.]+)rem,\s*calc\(\(100cqi - (\d+)px\) \/ \(var\(--seal-n\) \* ([\d.]+)\)\)\)/,
    );
    expect(name, "the desktop surname is not sized from its corner").not.toBeNull();
    const [cap, pad, perLetter] = [Number(name![1]), Number(name![2]), Number(name![3])];
    // the stamp's side padding is 1.85em of the plate's font: it fits in what the rule takes off
    expect(pad).toBeGreaterThanOrEqual(1.85 * plateFont * 16);
    expect(perLetter).toBeGreaterThanOrEqual(0.5);
    // the two lines fit the stamp: «Gana» (1em) + the 2 px gap + the surname at its cap
    expect(plateFont + cap + 2 / 16).toBeLessThanOrEqual(Number(stampH![1]));
    // the method line: max(11 px, min(.88rem, corner / (length × em per letter + the plate's 1.85em
    // of padding))); Saira at wdth 118 / wght 700 + .07em, fontTools on the woff2 (2-dic): the
    // winners' lines run 0.60-0.65 em a letter («No pudo continuar · R1 · 0:15» 0.645)
    const methodRule = rule(desk, ".dir .seal .seal__m");
    const method = methodRule.match(
      /font-size:\s*max\(11px,\s*min\(\.88rem,\s*calc\(100cqi \/ \(var\(--seal-m\) \* ([\d.]+) \+ 1\.85\)\)\)\)/,
    );
    expect(method, "the desktop method line is not sized from its corner, with an 11 px floor").not.toBeNull();
    expect(Number(method![1])).toBeGreaterThanOrEqual(0.645);
    // at the floor a long line wraps (after a «·»: LiveDuel's no-break space keeps the dot on its line)
    expect(methodRule).toMatch(/white-space:\s*normal/);
    // the slot: the worst case is three rows (stamp, method, «Provisional»), each no wider than the
    // corner, the method in two lines at its 11 px floor (2 × 11 px + .8em of padding = 30.8 px)
    const slot = rulesIn(desk).find(([sel]) => /\.fx__seal$/.test(sel));
    const reserve = slot?.[1].match(/min-height:\s*(calc\([^;]+\))/);
    expect(reserve, "the desktop seal slot reserves no calc()").not.toBeNull();
    const row = 4 + 1.8 * 0.88 * 16; // the 4 px gap + a .88rem plate (.42em + 1em + .38em)
    const twoLines = 4 + 2.8 * 11; // the 4 px gap + the method's plate in two lines at 11 px
    expect(evalCalc(reserve![1], 64)).toBeGreaterThanOrEqual(12 + Number(stampH![1]) * 16 + twoLines + row - 0.01);
    expect(rule(BASE(), ".dir .seal")).toMatch(/margin-top:\s*var\(--s3\)/);
  });

  it("the phone shows the method line: under the winner, in the foot the lead bar leaves (the mock-up's .duel[data-lose] .lb)", () => {
    const phone = PHONE();
    for (const [sel, body] of rulesIn(phone)) {
      // D9b (6-dic): the one exception, «A continuación» takes the foot (data-next); the state
      // line above keeps the method and «R2 · 0:44» (the strip's own test, above)
      if (sel.split(",").some((s) => /\.seal__m$/.test(s.trim()) && !s.includes("[data-next]")))
        expect(body, sel).not.toMatch(/display:\s*none/);
    }
    expect(rule(phone, ".dir .seal .seal__p")).toMatch(/display:\s*none/);
    const m = rule(phone, ".dir .seal .seal__m");
    // out of the corner's flow: the seal slot and the duel keep their height (P0-4)
    expect(m).toMatch(/position:\s*absolute/);
    expect(m).toMatch(/top:\s*calc\(100% \+ var\(--s3\)/);
    // h-7: as wide as the duel's inner box (the viewport less the two gutters and 16 px for a
    // desktop scrollbar), never wider: the corners are narrow side columns now, so the old
    // «two corners + the middle» (200cqi + 42px) said 214 px at 390 and the line fell to 10 px
    const size = m.match(
      /font-size:\s*min\(\.75rem,\s*calc\(\(100vw - 2 \* var\(--gut\) - (\d+)px\) \/ \(var\(--seal-m\) \* ([\d.]+) \+ 1\.85\)\)\)/,
    );
    expect(size, "the phone's method line is not sized from the duel's width").not.toBeNull();
    const [bar, perLetter] = [Number(size![1]), Number(size![2])];
    expect(bar).toBeGreaterThanOrEqual(15);
    expect(perLetter).toBeGreaterThanOrEqual(0.645);
    // the longest line a winner gets («No pudo continuar · R1 · 0:15», 29) keeps .75rem at 320 px
    expect((320 - 2 * 16 - bar) / (29 * perLetter + 1.85)).toBeGreaterThanOrEqual(12);
    expect(rule(BASE(), ".dir .fx__seal")).toMatch(/position:\s*relative/);
    // on the phone the line hangs from the CORNER, which runs down to the foot: the slot is
    // neither positioned nor a container there. Being a container (container-type: inline-size)
    // does NOT make the corner the line's containing block (that is style + inline-size
    // containment, no layout containment: checked in Chrome on 2-dic): it has to be positioned,
    // or the line hangs from the duel and falls under its bottom, clipped (review of h-7)
    const slot = rule(phone, ".dir .fx__seal");
    expect(slot).toMatch(/position:\s*static/);
    expect(slot).toMatch(/container-type:\s*normal/);
    const corner = rule(phone, '.dir .duel:not([data-fase="previa"]) > .fx');
    expect(corner).toMatch(/grid-row:\s*1 \/ 3;\s*align-self:\s*stretch/);
    expect(corner, "the phone's corner is not the method line's containing block").toMatch(/position:\s*relative/);
    expect(rule(phone, ".dir .fx--r .seal__m")).toMatch(/left:\s*0/);
    expect(rule(phone, ".dir .fx--b .seal__m")).toMatch(/right:\s*0/);
    expect(rule(phone, ".dir .duel[data-lose] .lb")).toMatch(/display:\s*none/);
    // terminado has no foot: the duel makes room for the line under the corners
    expect(rule(phone, '.dir .duel[data-fase="terminado"][data-lose]')).toMatch(/padding-bottom:/);
  });

  it("the name on the phone is whole: the surname sized from its corner, the plate's height unchanged", () => {
    const phone = PHONE();
    expect(rule(BASE(), ".dir .fx")).toMatch(/container-type:\s*inline-size/);
    // the plate keeps 1.45rem, so its height (and --dir-duel-h's 74 px) stays
    expect(rule(phone, ".dir .fx__name")).toMatch(/font-size:\s*1\.45rem/);
    const s = rule(phone, ".dir .fx__name .s").match(
      /font-size:\s*min\(1em,\s*calc\(\(100cqi - (\d+)px\) \/ \(var\(--name-n\) \* ([\d.]+)\)\)\)/,
    );
    expect(s, "the phone's surname is not sized from its corner").not.toBeNull();
    // the plate's .45em + .35em of 1.45rem = 18.6 px
    expect(Number(s![1])).toBeGreaterThanOrEqual(0.8 * 1.45 * 16);
    expect(Number(s![2])).toBeGreaterThanOrEqual(0.5);
  });

  // Sixth pass (2-dic, second adversarial review, three P2):
  // - on the desktop the full name (.fx__name .f) went over its corner with one
  //   very long word («Zabit Magomedsharipov» at 901 px: 14.7-17.4 px out of a
  //   176.5 px corner);
  // - the method line shrank to 8.4 px («No pudo continuar · R1 · 0:15» at 901);
  // - the duel's height followed the number of lines of the full name (+15 to
  //   +33 px with «Nyamjargal Tumendemberel» at 1024-1440, −7 with «Li Jingliang»).
  // Now the full name is sized from its corner and its two-line split (--name-w),
  // so it never takes more than two lines, and the corner reserves those two.
  it("--name-w: the longest line of the full name split in two lines at a space (the server writes it)", () => {
    const cases: [string, number][] = [
      ["Zabit Magomedsharipov", 15], // one word over the other: the long word is a line
      ["Jack Della Maddalena", 10], // «JACK DELLA» / «MADDALENA»
      ["Nyamjargal Tumendemberel", 13],
      ["Wendell Oliveira Marques", 16], // «WENDELL OLIVEIRA» / «MARQUES»
      ["Li Jingliang", 9], // «LI» / «JINGLIANG»
      ["Rafael dos Anjos", 9], // «RAFAEL» / «DOS ANJOS»
      ["Mirko", 5],
    ];
    for (const [name, w] of cases) {
      const html = duel("combate", row(bout({ blue: fighter(2, name, [10, 1, 0]) })));
      const tag = html.match(/<p class="fx__name" style="[^"]*"/g)?.[1] ?? "";
      expect(tag, name).toContain(`--name-w:${w}"`);
    }
  });

  it("the corner's plate and name go in one box (.fx__id), which the desktop sizes and the phone dissolves", () => {
    const html = duel("combate", row(bout()));
    expect(count(html, /<div class="fx__id"><span class="plate plate--(?:tally|blue)">[\s\S]*?<\/span><p class="fx__name"/)).toBe(2);
    expect(rule(PHONE(), ".dir .fx__id")).toMatch(/display:\s*contents/);
  });

  it("the full name on the desktop: sized from its corner and --name-w, never over its corner, never past two lines", () => {
    const base = BASE();
    expect(rule(base, ".dir .fx")).toMatch(/container-type:\s*inline-size/);
    const fs = rule(base, ".dir .fx").match(/--fx-name:\s*(clamp\([^;]+\))/);
    expect(fs, "the name's size is not one custom property (--fx-name)").not.toBeNull();
    expect(rule(base, ".dir .fx__name")).toContain("var(--fx-name)");
    // the plate itself takes the size (its .8em of side padding with it): a smaller font only
    // on the inner .f, in line boxes of the plate's size, rounded them up (+0.8 px a corner
    // with «Zabit Magomedsharipov» at 1024 px, e2e/directo-estados)
    const f = rule(DESK(), ".dir .fx__name").match(
      /font-size:\s*min\(var\(--fx-name\),\s*calc\(100cqi \/ \(var\(--name-w\) \* ([\d.]+) \+ 0\.8\)\)\)/,
    );
    expect(f, "the desktop full name is not sized from its corner").not.toBeNull();
    expect(rule(DESK(), ".dir .fx__name .f")).not.toMatch(/font-size/);
    const perLetter = Number(f![1]);
    // Saira at wdth 66 / wght 800 (fontTools, 2-dic): over the 2,905 fighters, the widest line of
    // each two-line split runs at most 0.543 em a letter of --name-w («Brad Gumm»; «Muhammad
    // Mokaev» 0.523). Not a bound on any glyph (M is 0.65 em): it is measured on the names.
    expect(perLetter).toBeGreaterThanOrEqual(0.543);
    // the narrowest desktop corner (901 px) is 176.5 px and the name 27.2 px there; the longest
    // split line (16 letters) still gets a readable size
    const at901 = Math.min(27.2, 176.5 / (16 * perLetter + 0.8));
    expect(at901).toBeGreaterThanOrEqual(16);
  });

  it("the desktop corner reserves two lines of name: the plate, the 4 px gap and margin, and 2 × the name's line", () => {
    const id = rule(DESK(), ".dir .fx__id");
    expect(id).toMatch(/display:\s*flex/);
    expect(id).toMatch(/flex-direction:\s*column/);
    // the room left goes above the corner's plate, where the photos are (as before)
    expect(id).toMatch(/justify-content:\s*flex-end/);
    expect(id).toMatch(/align-self:\s*stretch/);
    const min = id.match(/min-height:\s*calc\(([^;]+)\);/);
    expect(min, "the name's two lines are not reserved").not.toBeNull();
    // the corner's plate is 1.72 × --t-xs (line-height 1 + .38em + .34em), the name's plate
    // 2 lines + .14em of padding (line-height 1), with the gap and the name's margin between
    expect(min![1].replace(/\s+/g, " ")).toBe("1.72 * var(--t-xs) + 8px + 2.14 * var(--fx-name)");
    expect(rule(BASE(), ".dir .fx__name")).toMatch(/margin:\s*4px 0 0/);
    expect(rule(BASE(), ".dir .fx")).toMatch(/gap:\s*4px/);
  });

  it("the method line breaks only after a «·»: a no-break space before each dot", () => {
    const html = duel(
      "resultado",
      row(bout({ winnerId: 2, method: "Could Not Continue", endRound: 1, endTime: "0:15" }), { state: "finished" }),
    );
    expect(html).toContain('<span class="plate plate--line seal__m" style="--seal-m:29">No pudo continuar\u00a0· R1\u00a0· 0:15</span>');
  });
});

// h-7 (owner, 2-dic, «A + mezcla»): the names and the figures went over the two
// bodies. Now the corners are side columns and the bodies own the middle one,
// a bit apart, with the glove (and «Golpes sig.» on the desktop) between them
// as before. The geometry is CSS; e2e/directo-estados measures that nothing of
// a corner, nor the glove, lands on a photo, and that the player keeps still.
describe("h-7: the bodies in the middle, the corners at the sides, the glove between", () => {
  /** The h-7 desktop block's lower bound: the one four-digit min-width of the stylesheet. */
  const H7_FROM = () => Number(DUEL_CSS().match(/@media \(min-width:(\d{4})px\)/)?.[1]);
  /** The desktop block of h-7 (≥ H7_FROM px), comments out. */
  const H7_DESK = () => {
    const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
    const start = css.indexOf(`@media (min-width:${H7_FROM()}px)`);
    return start < 0 ? "" : css.slice(start, css.indexOf("@media (max-width:900px)", start));
  };
  /** The tablet block (601-900 px), comments out. */
  const TABLET = () => {
    const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
    const start = css.indexOf("@media (min-width:601px) and (max-width:900px)");
    return start < 0 ? "" : css.slice(start, css.indexOf("@media (prefers-reduced-motion", start));
  };
  /** A length in px of a plain «Npx». */
  const px = (body: string, prop: string) => Number(body.match(new RegExp(`(?:^|;)\\s*${prop}:\\s*([\\d.]+)px`))?.[1]);

  it("LiveDuel writes --duel-n on the duel: the longer of the two surnames", () => {
    // Rojas 5, Azcona 6
    expect(duel("combate", row(bout()))).toContain('<div class="duel" data-fase="combate" style="--duel-n:6">');
    const long = duel("combate", row(bout({ blue: fighter(2, "Jack Della Maddalena", [18, 2, 0]) })));
    expect(long).toContain(`style="--duel-n:${displayLastName("Jack Della Maddalena").length}"`);
    // every phase, the same number: the side columns do not move when the phase changes
    for (const fase of ["previa", "sellando", "resultado", "entre", "terminado"] as DuelPhase[]) {
      expect(duel(fase, row(UPSET, { state: "finished" })), fase).toContain('style="--duel-n:6"');
    }
  });

  it("the phone: side columns as wide as a readable surname needs, the bodies in the middle one", () => {
    const phone = PHONE();
    const d = rule(phone, ".dir .duel");
    const col = d.match(
      /--h7-c:\s*max\(clamp\((\d+)px,\s*(\d+)vw,\s*(\d+)px\),\s*min\(calc\((\d+)px \+ ([\d.]+)px \* var\(--duel-n, 0\)\),\s*calc\(50vw - var\(--gut\) - (\d+)px\)\)\);/,
    );
    expect(col, "the side column is not the mock-up's clamp, widened by --duel-n up to a cap that keeps the bodies").not.toBeNull();
    const [min, vw, max, base, perLetter, cap] = col!.slice(1).map(Number);
    expect(d).toMatch(/grid-template-columns:\s*var\(--h7-c\) minmax\(0, 1fr\) var\(--h7-c\)/);
    const name = rule(phone, ".dir .fx__name .s").match(/\(100cqi - (\d+)px\) \/ \(var\(--name-n\) \* ([\d.]+)\)/);
    const seal = rule(phone, ".dir .seal__n").match(/\(100cqi - (\d+)px\) \/ \(var\(--seal-n\) \* ([\d.]+)\)/);
    expect(name).not.toBeNull();
    expect(seal).not.toBeNull();
    const off = Number(rule(phone, ".dir .duel .duel__ph--r").match(/right:\s*calc\(50% \+ (\d+)px\)/)?.[1]);
    expect(off).toBeGreaterThan(0);
    // Review of h-7: a long surname widened the columns with no cap, and the bodies went to a
    // strip («Della Maddalena», 15 letters: 7 px a body at 320, 27 at 360; 0 from 17 letters, and
    // the blue corner out of the duel from ~20). Now, at every phone width and any length, each
    // body keeps 30 px or more (the e2e's floor; the photo box is the half, less the gutter, the
    // column, the 6 px gap and the offset) and the two columns fit the duel; the surname shrinks
    // instead, never cut: 12 px or more up to 15 letters (the longest of the 2,905 fighters) from
    // 360 px, 9 px or more at 320 (the one width where both cannot be had).
    for (const w of [320, 340, 360, 375, 390, 414, 430, 480, 600, 768, 900]) {
      const gut = Math.min(56, Math.max(16, 0.04 * w));
      for (let n = 1; n <= 24; n += 1) {
        const c = Math.max(Math.min(max, Math.max(min, (vw / 100) * w)), Math.min(base + perLetter * n, w / 2 - gut - cap));
        const body = w / 2 - gut - c - 6 - off;
        expect(body, `${n} letters at ${w} px: the bodies are a strip`).toBeGreaterThanOrEqual(30);
        expect(2 * c + 2 * 6, `${n} letters at ${w} px: the columns overflow the duel`).toBeLessThan(w - 2 * gut);
        if (n > 15) continue;
        for (const [pad, em] of [name!, seal!].map((m) => [Number(m[1]), Number(m[2])])) {
          const size = (c - pad) / (n * em);
          expect(size, `${n} letters in ${c} px at ${w} px`).toBeGreaterThanOrEqual(w >= 360 ? 12 : 9);
        }
      }
    }
    // the corners in the side columns, all the way down to the foot (not in the previa: the countdown)
    expect(rule(phone, ".dir .duel > .fx--r")).toMatch(/grid-column:\s*1/);
    expect(rule(phone, ".dir .duel > .fx--b")).toMatch(/grid-column:\s*3/);
    expect(rule(phone, ".dir .duel > .mid")).toMatch(/grid-column:\s*2/);
    // the figure from the mock-up's column, not from --h7-c: a long name does not change it;
    // three digits run ≈ 2.03 em, so «202» fits the 84 px column with the divisor at 2.03 or more
    const fig = rule(phone, ".dir .duel .fx__big .num").match(
      /font-size:\s*min\(var\(--n-xl\),\s*calc\(clamp\(84px, 22vw, 176px\) \/ ([\d.]+)\)\)/,
    );
    expect(fig, "the phone's figure is not sized from the mock-up's column").not.toBeNull();
    expect(Number(fig![1])).toBeGreaterThanOrEqual(2.03);
  });

  it("the phone: each body is off the centre line by half the glove or more, so the glove sits between them", () => {
    const phone = PHONE();
    const glove = px(rule(phone, ".dir .duel .mid img"), "width");
    expect(glove).toBe(30); // as before
    expect(rule(phone, ".dir .duel .mid span")).toMatch(/display:\s*none/); // as before
    const r = rule(phone, ".dir .duel .duel__ph--r").match(/right:\s*calc\(50% \+ (\d+)px\)/);
    const b = rule(phone, ".dir .duel .duel__ph--b").match(/left:\s*calc\(50% \+ (\d+)px\)/);
    expect(r).not.toBeNull();
    expect(b?.[1]).toBe(r?.[1]);
    const off = Number(r![1]);
    expect(off).toBeGreaterThanOrEqual(glove / 2);
    // the box ends at the side column: the half, less the gutter, the column, the 6 px gap and the offset
    const ph = rule(phone, ".dir .duel .duel__ph");
    expect(ph).toContain(`width: calc(50% - var(--gut) - var(--h7-c) - 6px - ${off}px)`);
    expect(rule(phone, ".dir .duel")).toMatch(/gap:\s*var\(--s3\) 6px/);
    // above the foot (its 4.25rem and the padding), so the method line in the foot is not over them
    expect(ph).toMatch(/bottom:\s*calc\(4\.25rem \+ var\(--s4\) \+ \d+px\)/);
    // only the photo is clipped (the lamp behind it keeps its soft edge)
    expect(ph).toMatch(/overflow:\s*visible/);
    expect(rule(phone, ".dir .duel__img")).toMatch(/overflow:\s*hidden/);
  });

  it("the tablet: NOT a taller duel, the phone's --dir-duel-h (P0-4: the player under it stays over half in view)", () => {
    // Measured 3-dic: with 460 px at 768 × 900 the player was 20 % in view, the turn manager
    // unmounted it and re-created it (e2e/directo-estados, turnero in 11 widths). The tablet
    // keeps the phone's formula: no 601-900 px block, and nothing else overrides --dir-duel-h.
    expect(TABLET(), "a 601-900 px block is back").toBe("");
    const css = DUEL_CSS().replace(/\/\*[\s\S]*?\*\//g, "");
    expect(css.match(/--dir-duel-h:/g) ?? [], "--dir-duel-h is set in more than one place").toHaveLength(1);
    const formula = rule(PHONE(), ".dir").match(/--dir-duel-h:\s*(calc\([^;]+\));/);
    expect(formula, "the phone's --dir-duel-h is not the formula").not.toBeNull();
  });

  it("the desktop from 1000 px: the seal slot reserves the method line in three lines (160 px column)", () => {
    const desk = H7_DESK();
    expect(desk).toMatch(/\.fx__seal\s*\{\s*min-height:\s*calc\(var\(--s3\) \+ 3rem \+ 4px \+ 3\.8 \* 11px \+ 4px \+ 1\.584rem\);/);
  });

  it("the desktop from 1000 px: side columns of 20 % (160 px at least), the 72 px middle with the glove between the bodies", () => {
    const desk = H7_DESK();
    expect(desk, "no h-7 desktop block").not.toBe("");
    const cols = rule(desk, ".dir .duel").match(
      /grid-template-columns:\s*max\(20%, (\d+)px\) minmax\(0, 1fr\) max\(20%, (\d+)px\)/,
    );
    expect(cols).not.toBeNull();
    const floor = Number(cols![1]);
    expect(Number(cols![2])).toBe(floor);
    // the glove «as now»: 60 px, «Golpes sig.» under it, in the old 72 px middle
    const mid = rule(desk, ".dir .duel > .mid");
    expect(mid).toMatch(/grid-column:\s*2/);
    expect(mid).toMatch(/justify-self:\s*center/);
    const midW = px(mid, "width");
    expect(midW).toBe(72);
    expect(rule(BASE(), ".dir .duel .mid img")).toMatch(/width:\s*60px/);
    for (const [sel, body] of rulesIn(desk)) {
      if (/\.mid (?:span|img)/.test(sel)) expect(body, sel).not.toMatch(/display:\s*none|width/);
    }
    // each body at least half a middle away from the centre line (a little air: «Siguiente»,
    // one word, runs ~73 px), and not much more: the bodies stay in the middle
    const r = rule(desk, ".dir .duel .duel__ph--r").match(/right:\s*calc\(50% \+ (\d+)px\)/);
    const b = rule(desk, ".dir .duel .duel__ph--b").match(/left:\s*calc\(50% \+ (\d+)px\)/);
    const off = Number(r?.[1]);
    expect(Number(b?.[1])).toBe(off);
    expect(off).toBeGreaterThanOrEqual(midW / 2 + 2);
    expect(off).toBeLessThanOrEqual(midW / 2 + 8);
    // and ends where the side column (and its 12 px gap) begins: the same max() in the
    // containing block's terms (the padding box: 20 % of the content box = 0.2 × (100% − 2 × s5))
    expect(rule(desk, ".dir .duel .duel__ph")).toContain(
      `width: calc(50% - ${off}px - var(--s5) - max(0.2 * (100% - 2 * var(--s5)), ${floor}px) - var(--s3))`,
    );
    expect(rule(BASE(), ".dir .duel")).toMatch(/gap:\s*var\(--s5\) var\(--s3\)/);
    expect(rule(BASE(), ".dir .duel")).toMatch(/padding:\s*var\(--s6\) var\(--s5\) var\(--s5\)/);
    // the winner is not scaled over the glove
    expect(rule(desk, ".dir .duel .duel__ph.is-win")).toMatch(/transform:\s*none/);
    // the corners at the sides, top to foot; the figure from its corner
    expect(rule(desk, '.dir .duel:not([data-fase="previa"]) > .fx')).toMatch(/grid-row:\s*1 \/ 3/);
    const fig = rule(desk, ".dir .duel .fx__big .num").match(/font-size:\s*min\(var\(--n-xl\),\s*(\d+)cqi\)/);
    expect(fig, "the desktop figure is not sized from its corner").not.toBeNull();
    // three digits (≈ 2.03 em) inside the corner
    expect((Number(fig![1]) / 100) * 2.03).toBeLessThanOrEqual(1);
  });

  it("the desktop floor fits what the old 176 px corner was sized for (the pieces' own rules, unchanged)", () => {
    const floor = Number(rule(H7_DESK(), ".dir .duel").match(/max\(20%, (\d+)px\)/)?.[1]);
    expect(floor).toBeGreaterThan(0);
    // the full name in two lines: the longest split line of the 2,905 fighters (16 letters at 0.55)
    expect(floor / (16 * 0.55 + 0.8)).toBeGreaterThanOrEqual(14);
    // a 15-letter surname in the stamp, readable
    expect((floor - 30) / (15 * 0.5)).toBeGreaterThanOrEqual(12);
    // the method line at its 11 px floor in two lines: the first, «No pudo continuar ·» (19, the dot
    // tied by a no-break space), at 0.66 em a letter plus the plate's 1.4em of side padding
    expect(19 * 0.66 * 11 + 1.4 * 11).toBeLessThanOrEqual(floor);
    // «Provisional» at .88rem: 11 letters at 0.66 em + .07em of spacing, plus 1.4em of padding
    expect(11 * 0.73 * 14.08 + 1.4 * 14.08).toBeLessThanOrEqual(floor);
    // Review of h-7: from 1150 only, 1024 (the iPad on its side) and small laptops kept the
    // names and figures over the bodies. The block starts where each body still gets room:
    // the duel is the page's first column (directo-pagina.css: 1fr beside 300 px up to 1100,
    // 340 px over it, with an s6 gap, inside the two gutters), and a body is its half less the
    // 40 px offset, the s5 padding, the side column and the s3 gap. With a 16 px scrollbar.
    const from = H7_FROM();
    expect(from, "the iPad on its side (1024 px) does not get the bodies in the middle").toBeLessThanOrEqual(1024);
    const off = Number(rule(H7_DESK(), ".dir .duel .duel__ph--r").match(/right:\s*calc\(50% \+ (\d+)px\)/)?.[1]);
    for (let w = from; w <= 1320; w += 1) {
      const vw = w - 16;
      const gut = Math.min(56, Math.max(16, 0.04 * w));
      const duelW = vw - 2 * gut - (w <= 1100 ? 300 : 340) - 32;
      const side = Math.max(0.2 * (duelW - 48), floor);
      const body = duelW / 2 - off - 24 - side - 12;
      expect(body, `${w} px: the bodies are a strip`).toBeGreaterThanOrEqual(45);
    }
    // 901-999 keeps the old duel: the ≥ 901 block lays out no columns and places no photo
    const old = DESK().slice(0, DESK().indexOf(`@media (min-width:${H7_FROM()}px)`));
    expect(old).toContain("@media (min-width:901px)");
    for (const [sel, body] of rulesIn(old)) {
      expect(body, sel).not.toMatch(/grid-template-columns|grid-column|right:|left:/);
    }
  });
});

describe("LiveDuel: the judges' cards and a fight stopped by a foul [n-20]", () => {
  it("the winner's seal says the kind of decision (the round and the time are over the scoreboard)", () => {
    const b = bout({ winnerId: 2, method: "Decision", endRound: 3, endTime: "5:00" });
    const judges = { method: "S-DEC", cards: [[29, 28], [28, 29], [28, 29]], votes: 2 } as LiveRow["judges"];
    const html = duel("resultado", row(b, { state: "finished", judges }));
    expect(html).toContain('<span class="plate plate--line seal__m" style="--seal-m:17">Decisión dividida</span>');
    expect(text(pred("terminado", row(b, { state: "finished", judges })))).toContain("Ganó Azcona por decisión dividida en el 3.er asalto");
  });

  const stopped = (pause: LiveRow["pause"]) => duel("combate", row(bout(), { clock: "3:31", pause }));

  it("the notice takes the bar's place, with why and where the clock waits; resumed, the bar is back", () => {
    const html = stopped({ reason: "low_blow", round: 2, clock: "3:31" });
    const slot = html.slice(html.indexOf('class="duel__slot"'));
    expect(slot).toContain("<b>Combate parado · golpe bajo</b>");
    expect(slot).toContain(
      "El combate no ha terminado. El reloj espera en 3:31 del asalto 2 y los golpes vuelven aquí cuando se reanude.",
    );
    expect(slot).toContain('<span class="sealing__s">No ha terminado: el reloj espera en 3:31</span>');
    expect(html).not.toContain('class="lb"');
    const on = stopped(undefined);
    expect(on).toContain('class="lb"');
    expect(on).not.toContain("parado");
  });

  it("no reason, or one we do not know: «Combate parado»; no clock: it is not made up", () => {
    expect(stopped({ reason: null, round: 2, clock: "3:31" })).toContain("<b>Combate parado</b>");
    expect(stopped({ reason: "glove", round: 2, clock: "3:31" })).toContain("<b>Combate parado</b>");
    const bare = text(stopped({ reason: "eye_poke", round: 1, clock: null }));
    expect(bare).toContain("Combate parado · piquete de ojos");
    expect(bare).toContain("El combate no ha terminado. Los golpes vuelven aquí cuando se reanude.");
    expect(bare).not.toMatch(/espera en/);
  });

  it("ESPN's clock still and no reason yet: the same place, and not a word about the fight being stopped or not over", () => {
    const html = duel("combate", row(bout(), { clock: "3:31", clockHeld: { round: 2, clock: "3:31" } }));
    const slot = html.slice(html.indexOf('class="duel__slot"'));
    expect(slot).toContain("<b>El reloj está parado</b>");
    expect(slot).toContain(
      '<span class="sealing__l">ESPN lo tiene en 3:31 del asalto 2 desde hace más de un minuto y aún no dice por qué.</span>',
    );
    expect(slot).toContain('<span class="sealing__s">En 3:31 desde hace más de un minuto</span>');
    expect(html).not.toContain('class="lb"');
    expect(text(html)).not.toMatch(/terminado|combate parado|golpe bajo|piquete/i);
    expect(html).not.toMatch(/role="(status|alert)"|aria-live/);
  });

  it("it is not a live region: the page's p.sr says it, once", () => {
    expect(stopped({ reason: "low_blow", round: 2, clock: "3:31" })).not.toMatch(/role="(status|alert)"|aria-live/);
  });
});

describe("LivePrediction: the .pr cell (odds bar + verdict, amendment 5)", () => {
  // s22 (the owner, 3-dic): on the phone the ~110 px «Se sabrá al final» /
  // «Esperando al ganador» box went; one short line under the bar says it.
  it("combate → «Favorito de las casas», the bar, and ONE short line under it (no verdict box)", () => {
    const html = pred("combate", row(bout()));
    expect(html).toMatch(/^<div class="pr">/);
    expect(html).toContain("Favorito de las casas");
    expect(html).toContain("Rojas 71 %");
    expect(html).toContain('class="pred__bar"');
    expect(html).not.toContain("verdict");
    expect(html).not.toContain("Se sabrá al final");
    expect(count(html, /<p class="pr__wait">/)).toBe(1);
    expect(html).toContain('<p class="pr__wait">Al final se sabrá si gana el favorito.</p>');
    // the line comes after the bar's names
    expect(html.indexOf("pr__wait")).toBeGreaterThan(html.indexOf("pred__n"));
  });

  it("sellando → one line «Esperando al ganador…», no verdict box", () => {
    const html = pred("sellando", row(bout(), { state: "sealing" }));
    expect(html).not.toContain("verdict");
    expect(html).toContain('<p class="pr__wait">Esperando al ganador para saber si ganó el favorito.</p>');
  });

  it("the wait line is short (one line on a 390 px phone) and only in combate / sellando", () => {
    for (const fase of ["combate", "sellando"] as DuelPhase[]) {
      const line = waitLineOf(fase, row(bout()));
      expect(line, fase).not.toBeNull();
      expect(line!.length, fase).toBeLessThanOrEqual(56);
    }
    for (const fase of ["previa", "entre", "resultado", "terminado"] as DuelPhase[]) {
      expect(pred(fase, row(FAV_WINS, { state: "finished" })), fase).not.toContain("pr__wait");
    }
  });

  it("the CSS styles the wait line in every width", () => {
    expect(rule(BASE(), ".dir .pr__wait")).toMatch(/font-size/);
  });

  it("resultado, the favourite won → ok", () => {
    const html = pred("resultado", row(FAV_WINS, { state: "finished" }));
    expect(html).toContain("verdict verdict--ok");
    expect(html).toContain("Ganó el favorito");
  });

  // [n-18] The sentence names the winner, so it agrees with her or him; the title names nobody.
  it("[n-18] resultado, the favourite won: «al que» for a man, «a la que» for a woman", () => {
    const her = { ...FAV_WINS, weightClass: "Women's Bantamweight" };
    expect(text(pred("resultado", row(FAV_WINS, { state: "finished" })))).toContain(`Ganó Rojas, al que las casas daban un 71${NBSP}%.`);
    expect(text(pred("resultado", row(her, { state: "finished" })))).toContain(`Ganó Rojas, a la que las casas daban un 71${NBSP}%.`);
  });

  it("resultado, the underdog won → ko, «Sorpresa», written from the data", () => {
    const html = pred("resultado", row(UPSET, { state: "finished" }));
    expect(html).toContain("verdict verdict--ko");
    expect(html).toContain("Sorpresa");
    expect(html).toContain("Ganó Azcona; las casas daban a Rojas un 71 %.");
  });

  it("50/50 → no name as favourite, «Sin favorito», and no ok/ko", () => {
    const even = bout({ oddsRed: 1.91, oddsBlue: 1.91, winnerId: 2, method: "KO/TKO", endRound: 1, endTime: "1:00" });
    for (const fase of ["combate", "resultado"] as DuelPhase[]) {
      const html = pred(fase, row(even, { state: fase === "resultado" ? "finished" : "live" }));
      expect(html, fase).toContain("Sin favorito");
      expect(html, fase).not.toMatch(/(?:Rojas|Azcona) 50/);
      expect(html, fase).not.toMatch(/verdict--ok|verdict--ko|Ganó el favorito|Sorpresa|Se sabrá al final|pr__wait/);
    }
  });

  it("no odds → «Sin cuotas» and no bar", () => {
    const html = pred("combate", row(bout({ oddsRed: null, oddsBlue: null })));
    expect(html).toContain("Sin cuotas");
    expect(html).not.toContain("pred__bar");
    expect(html).not.toContain("verdict");
  });

  it("entre → «Favorito de las casas · combate 8», no verdict", () => {
    const html = pred("entre", row(bout(), { state: "next", confirmed: false, position: 8 }));
    expect(html).toContain("Favorito de las casas · combate 8");
    expect(html).not.toContain("verdict");
  });

  it("terminado → the main event's verdict, method and round from the data (not a fixed «por decisión»)", () => {
    const ok = pred("terminado", row(FAV_WINS, { state: "finished" }));
    expect(ok).toContain("Favorito de las casas · estelar");
    expect(ok).toContain("verdict verdict--ok");
    expect(ok).toContain("Ganó el favorito del estelar");
    expect(ok).toContain("Rojas 71 %, por KO/TKO en el 2.º asalto.");
    const ko = pred("terminado", row(UPSET, { state: "finished" }));
    expect(ko).toContain("verdict verdict--ko");
    expect(ko).toContain("Ganó Azcona por decisión en el 3.er asalto; las casas daban a Rojas un 71 %.");
  });

  it("previa: the opener without odds gets the mock-up's note under the bar (openerNoOddsNote + note)", () => {
    const opener = row(bout({ oddsRed: null, oddsBlue: null }), { state: "next", confirmed: false, position: 1 });
    const note = openerNoOddsNote(opener);
    expect(note).toBe("El combate que abre la noche, Rojas contra Azcona, no tiene cuotas.");
    expect(openerNoOddsNote(row(bout(), { state: "next", confirmed: false, position: 1 }))).toBeNull();
    const html = pred("previa", row(bout(), { state: "next", confirmed: false }), { aside: "estelar, 19:00", note });
    expect(html).toContain('<p class="pr__note">El combate que abre la noche, Rojas contra Azcona, no tiene cuotas.</p>');
    expect(pred("previa", row(bout()), { aside: "estelar, 19:00" })).not.toContain("pr__note");
  });

  it("a caller can say what the bar is about («estelar, 19:00» in the previa)", () => {
    const html = pred("previa", row(bout(), { state: "next", confirmed: false }), { aside: "estelar, 19:00" });
    expect(html).toContain("Favorito de las casas · estelar, 19:00");
    expect(html).not.toContain("verdict");
  });
});

describe("vocabulary and boundaries", () => {
  it("nothing says «Predicción del modelo», «acierta», «Nuestra predicción» or «En vivo»", () => {
    const all = [
      duel("combate", row(bout())),
      duel("resultado", row(UPSET, { state: "finished" })),
      pred("combate", row(bout())),
      pred("resultado", row(UPSET, { state: "finished" })),
      pred("terminado", row(FAV_WINS, { state: "finished" })),
    ].join("\n");
    expect(all).not.toMatch(/Predicción del modelo|acierta|Nuestra predicción|En vivo|El modelo da/i);
  });

  it("face-off.tsx is not used (D10): the home page and /eventos stay as they are", () => {
    const src = readFileSync(fileURLToPath(new URL("./live-duel.tsx", import.meta.url)), "utf8");
    expect(src).not.toMatch(/broadcast\/face-off/);
    expect(src).not.toMatch(/role="status"|aria-live/);
  });
});

// [t6-4] Mejora 2, option 3 (maqueta-t6-4-directo-4-mejoras.html): with the
// model's FROZEN forecast, the odds bar becomes «Casas y modelo», one bar with
// two needles (grey the bookmakers, white the model) and «≠ No coinciden» when
// each backs another fighter; once someone won, «✓ Acertó» / «✗ Falló» on each
// line. Without it, today's bar exactly as before (the tests above).
describe("LivePrediction con el modelo congelado: «Casas y modelo», dos agujas", () => {
  // Rojas (red) is the bookmakers' 71 %; the model backs Azcona (blue) at 57 %.
  const MODEL_RED = 0.43;
  /** The «71 %» carries a no-break space: plain spaces to read it. */
  const nb = (html: string) => html.replace(/ /g, " ");

  it("combate: dos agujas, la placa «≠ No coinciden» y las dos líneas, sin veredicto ni línea de espera", () => {
    const html = nb(pred("combate", row(bout()), { model: MODEL_RED, proEnabled: false }));
    expect(html).toContain("Casas y modelo");
    expect(html).not.toContain("Favorito de las casas");
    expect(html).toContain('class="mc__ne"');
    expect(text(html)).toContain("≠No coinciden");
    expect(count(html, /class="ndl ndl--c"/)).toBe(1);
    expect(count(html, /class="ndl ndl--m"/)).toBe(1);
    // needleX: red is the left end, so 71 % red sits at 29 % and 43 % red at 57 %
    expect(html).toMatch(/class="ndl ndl--c" style="left:29%"/);
    expect(html).toMatch(/class="ndl ndl--m" style="left:57%"/);
    expect(text(html)).toContain("Las casas: Rojas 71 %");
    expect(text(html)).toContain("El modelo: Azcona 57 %");
    expect(html.match(/href="\/como-predecimos"/g)).toHaveLength(1); // [p-5]
    expect(html).toContain('role="img" aria-label="Las casas dan a Aitor Rojas un 71 %; el modelo, a Bruno Azcona un 57 %"');
    expect(html).not.toContain("verdict");
    expect(html).not.toContain("pr__wait");
    expect(html).not.toMatch(/Acertó|Falló/);
  });

  it("resultado (gana Azcona): «✓ Acertó» el modelo y «✗ Falló» las casas", () => {
    const html = nb(pred("resultado", row(UPSET, { state: "finished" }), { model: MODEL_RED, proEnabled: false }));
    expect(html).toMatch(/Las casas: <b>Rojas 71 %<\/b><span class="mc__ok mc__ok--no">✗ Falló<\/span>/);
    expect(html).toMatch(/El modelo: <b>Azcona 57 %<\/b><span class="mc__ok mc__ok--si">✓ Acertó<\/span>/);
    expect(html).not.toContain("verdict");
  });

  // Review 8-dic (Codex, finding 7): with the same figure (71 % and 71 %) the white
  // needle covered the grey one. Within NEEDLE_NEAR points of each other they go
  // side by side (ndl--lo / ndl--hi), never one on top of the other.
  it("con la misma cifra (71 % y 71 %), las dos agujas lado a lado: la de las casas a la izquierda", () => {
    const html = nb(pred("combate", row(bout()), { model: 0.71, proEnabled: false }));
    expect(html).toMatch(/class="ndl ndl--c ndl--lo" style="left:29%"/);
    expect(html).toMatch(/class="ndl ndl--m ndl--hi" style="left:29%"/);
  });

  it("cerca (1 punto), la que está más a la izquierda va a la izquierda; lejos, como siempre", () => {
    const near = nb(pred("combate", row(bout()), { model: 0.72, proEnabled: false }));
    expect(near).toMatch(/class="ndl ndl--c ndl--hi" style="left:29%"/);
    expect(near).toMatch(/class="ndl ndl--m ndl--lo" style="left:28%"/);
    const far = nb(pred("combate", row(bout()), { model: MODEL_RED, proEnabled: false }));
    expect(far).not.toMatch(/ndl--lo|ndl--hi/);
  });

  it("el CSS separa la pareja: cada una a un lado de su sitio, sin que el anillo de una tape a la otra", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    expect(css).toMatch(/\.dir \.ndl--lo \{ margin-left: -5px; \}/);
    expect(css).toMatch(/\.dir \.ndl--hi \{ margin-left: 1px; \}/);
  });

  it("si coinciden, no hay placa", () => {
    const html = nb(pred("combate", row(bout()), { model: 0.66, proEnabled: false }));
    expect(html).toContain("Casas y modelo");
    expect(html).not.toContain("No coinciden");
  });

  it("sin modelo congelado (null): la barra de siempre, byte a byte", () => {
    expect(pred("combate", row(bout()), { model: null, proEnabled: false })).toBe(pred("combate", row(bout())));
  });

  it("con el interruptor Pro encendido: la barra de siempre y el aviso de Pro, sin la cifra del modelo", () => {
    const html = nb(pred("combate", row(bout()), { model: MODEL_RED, proEnabled: true }));
    expect(html).toContain("Favorito de las casas");
    expect(html).toContain("Disponible en MMA Status Pro");
    expect(html).not.toMatch(/Azcona 57|ndl--m/);
  });

  it("también en la previa y entre combates, con lo que dice de qué combate es", () => {
    const html = nb(pred("previa", row(bout(), { state: "next", confirmed: false }), {
      aside: "estelar, 19:00",
      model: MODEL_RED,
      proEnabled: false,
    }));
    expect(html).toContain("Casas y modelo · estelar, 19:00");
  });
});

// [t6-4] Mejora 1, option 1: «Por qué el modelo va con X», up to three lines, all
// in his favour ([n-18]), with his corner's mark (LiveWhy), inside the AHORA cell under the bar.
describe("[t6-4] LiveWhy: por qué el modelo va con alguien", () => {
  const WHY = {
    pick: { side: "blue" as const, name: "Kopylov" },
    lines: [
      { side: "blue" as const, segs: [{ b: "Kopylov" }, " es unos 3 años más joven."] },
      { side: "blue" as const, segs: [{ b: "Kopylov" }, " ha ganado 2 peleas más de sus últimas 5."] },
    ],
  };
  const why = () => renderToStaticMarkup(createElement(LiveWhy, { why: WHY }));

  it("la cabecera, las líneas con su marca de esquina y el nombre en negrita, y el pie", () => {
    const html = why();
    expect(html.startsWith('<div class="why">')).toBe(true);
    expect(html).toContain('<p class="lbl why__h">Por qué el modelo va con Kopylov</p>');
    expect(html).toContain(
      '<li class="why--b"><i class="mk mk--b" aria-hidden="true"></i><span><b>Kopylov</b> es unos 3 años más joven.</span></li>',
    );
    expect(count(html, /<li class="why--b">/)).toBe(2);
    // [n-18] Only what pushes towards him is listed, and the foot says so.
    expect(html).toContain('<p class="why__f">Lo que más pesó a su favor en el pronóstico guardado antes de la velada.</p>');
  });

  it("dentro de la barra «Casas y modelo», debajo de las dos líneas (no fuera de la celda AHORA)", () => {
    const html = pred("combate", row(bout()), { model: 0.43, proEnabled: false, why: createElement(LiveWhy, { why: WHY }) });
    expect(html.startsWith('<div class="pr pr--mc">')).toBe(true);
    expect(html.indexOf('class="why"')).toBeGreaterThan(html.indexOf('class="mc__l"'));
    expect(html.endsWith("</div>")).toBe(true);
  });

  it("con el interruptor Pro encendido: no se manda el porqué (va el aviso de Pro)", () => {
    const html = pred("combate", row(bout()), { model: 0.43, proEnabled: true, why: createElement(LiveWhy, { why: WHY }) });
    expect(html).not.toContain("why__h");
    expect(html).toContain("Disponible en MMA Status Pro");
    // and without odds or model, a «why» alone also gives way to the notice
    const alone = pred("combate", row(bout()), { model: null, proEnabled: true, why: createElement(LiveWhy, { why: WHY }) });
    expect(alone).not.toContain("why__h");
    expect(alone).toContain("Disponible en MMA Status Pro");
  });
});
