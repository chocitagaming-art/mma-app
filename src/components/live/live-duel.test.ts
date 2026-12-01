import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveDuel, LivePrediction, openerNoOddsNote, type DuelPhase } from "@/components/live/live-duel";
import { cardPick } from "@/lib/event-card";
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

const count = (html: string, re: RegExp) => (html.match(new RegExp(re.source, "g")) ?? []).length;
/** The opening tag of the first element whose class list holds `cls`. */
const tagWith = (html: string, cls: string) => html.match(new RegExp(`<[a-z]+[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>`))?.[0] ?? "";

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
    expect(blue).toContain("Gana Azcona");
    const seal = html.slice(html.indexOf('class="seal"'), html.indexOf("</div>", html.indexOf('class="seal"')));
    expect(seal).not.toMatch(/plate--tally|plate--blue|--acc|tally-fill/);
    expect(seal).toContain("Decisión · R3 · 5:00");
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

  it("sellando → «Sellando el resultado» WITHOUT role=status (the page's p.sr is the only notice)", () => {
    const html = duel("sellando", row(bout(), { state: "sealing" }));
    expect(html).toContain('data-fase="sellando"');
    expect(html).toContain("Sellando el resultado");
    expect(html).not.toContain("role=\"status\"");
    expect(html).not.toContain("aria-live");
    expect(html).not.toContain('class="lb"');
    expect(html).not.toContain('class="seal"');
    expect(count(html, /class="num num-xl"/)).toBe(2);
  });

  it("previa → the countdown to the first fight, and no lead bar and no XL figure", () => {
    const startsAt = new Date(NOW.getTime() + (2 * 60 + 5) * 60_000);
    const html = duel("previa", row(bout(), { state: "next", confirmed: false, position: 1 }), { startsAt, sig: null });
    expect(html).toContain('class="clockrow panel"');
    expect(html).toContain('role="timer"');
    // the opener is a preliminary (cardSegment «prelims»): the mock-up's words
    expect(html).toContain("Faltan para las preliminares · ");
    expect(html).toContain('aria-label="Faltan 2 horas y 5 minutos para las preliminares"');
    expect(html).toMatch(/data-u="h"[^>]*>2</);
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
    expect(html).not.toContain("num-xl");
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
    expect(html).toContain("Gana Rojas");
    expect(html).toContain("KO/TKO · R2 · 4:58");
  });

  it("r-6: on the phone the corners carry only the record — every extra sits in .fx__x, which the CSS hides ≤ 900 px", () => {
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
        // the record first, alone in its <b>; anything else inside .fx__x
        expect(sub, fase).toMatch(/^<p class="fx__sub"><b>\d+-\d+-\d+<\/b>(?:<span class="fx__x">[^<]*<\/span>)?<\/p>$/);
      }
      expect(html, fase).not.toContain("El Apodo");
      expect(html, fase).not.toContain("España");
    }
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    const phone = css.slice(css.indexOf("@media (max-width:900px)"));
    expect(phone).toMatch(/\.fx__x\s*\{\s*display:\s*none/);
  });

  it("P0-4: combate, sellando and resultado keep the same skeleton (a seal slot per corner, one foot slot)", () => {
    for (const [fase, r] of [
      ["combate", row(bout())],
      ["sellando", row(bout(), { state: "sealing" })],
      ["resultado", row(UPSET, { state: "finished" })],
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

  it("P0-4 on desktop too: in combate, sellando and resultado the seal slot and the foot slot reserve their height", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    expect(css).toContain("@media (min-width:901px)");
    const desk = css.slice(css.indexOf("@media (min-width:901px)"));
    const seal = desk.match(/([^{}]*)\.fx__seal\s*\{([^}]*)\}/);
    const slot = desk.match(/([^{}]*)\.duel__slot\s*\{([^}]*)\}/);
    expect(seal?.[2]).toMatch(/min-height:/);
    expect(slot?.[2]).toMatch(/min-height:/);
    for (const fase of ["combate", "sellando", "resultado"]) {
      expect(seal?.[1], fase).toContain(`[data-fase="${fase}"]`);
      expect(slot?.[1], fase).toContain(`[data-fase="${fase}"]`);
    }
  });

  it("the GANA seal's corner mark keeps the corner's colour (it sits on an ink plate)", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-duelo.css", import.meta.url)), "utf8");
    expect(css).toMatch(/\.dir \.seal__w \.mk--r\s*\{\s*color:\s*var\(--tally-fill\)/);
    expect(css).toMatch(/\.dir \.seal__w \.mk--b\s*\{\s*color:\s*var\(--blue-fill\)/);
  });
});

describe("LivePrediction: the .pr cell (odds bar + verdict, amendment 5)", () => {
  it("combate → «Favorito de las casas», the bar, and «Se sabrá al final»", () => {
    const html = pred("combate", row(bout()));
    expect(html).toMatch(/^<div class="pr">/);
    expect(html).toContain("Favorito de las casas");
    expect(html).toContain("Rojas 71 %");
    expect(html).toContain('class="pred__bar"');
    expect(html).toContain("verdict verdict--wait");
    expect(html).toContain("Se sabrá al final");
  });

  it("sellando → «Esperando al ganador»", () => {
    const html = pred("sellando", row(bout(), { state: "sealing" }));
    expect(html).toContain("verdict verdict--wait");
    expect(html).toContain("Esperando al ganador");
  });

  it("resultado, the favourite won → ok", () => {
    const html = pred("resultado", row(FAV_WINS, { state: "finished" }));
    expect(html).toContain("verdict verdict--ok");
    expect(html).toContain("Ganó el favorito");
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
      expect(html, fase).not.toMatch(/verdict--ok|verdict--ko|Ganó el favorito|Sorpresa|Se sabrá al final/);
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
