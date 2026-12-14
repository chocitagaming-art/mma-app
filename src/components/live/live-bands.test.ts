import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveNight } from "@/components/live/live-night";
import { LiveStatsBand } from "@/components/live/live-stats-band";
import { cardPick, favoriteTally } from "@/lib/event-card";
import { boutOutcome } from "@/lib/fight-result";
import type { BoutLiveState } from "@/lib/live-event";
import type { LiveFightStats } from "@/lib/live-stats";
import type { LivePageState, LiveRow, LiveView } from "@/lib/live-view-types";
import type { ModelForecast } from "@/lib/model-tally";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// THE TWO BANDS UNDER THE «AHORA» BLOCK (tanda 6b, piece B9;
// final/v2/directo.html «Combate a combate» and «La noche»):
// - LiveStatsBand: the stats in mirror (MirrorTable + buildLiveStatRows) with
//   the film beside them while a fight is on, sealing or just decided; the
//   last result (.last) and the favourites still to come (.picks) between
//   fights and at the end; the clearest favourites before the night starts.
// - LiveNight: the counters, the night's track and, only once it is over, how
//   the fights ended; plus the model's note (C10).
// Every text comes from the data (none of the mock-up's fixed ones). Server
// markup only: renderToStaticMarkup.

function fighter(id: number, name: string): EventBoutFighter {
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
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

type Spec = {
  red: string;
  blue: string;
  segment: "main" | "prelims";
  /** Decimal odds [red, blue], or null for no odds. */
  odds: [number, number] | null;
  /** Who won and how, once it is over. */
  result?: { winner: "red" | "blue" | "draw"; method: string; round: number; time: string };
};

// A night of 12 (5 main card + 7 prelims), in running order: position 1 opens
// the night. The red corner is the favourite at 1.40 (70 %) unless said otherwise.
const FAV: [number, number] = [1.4, 3.2];
const DOG: [number, number] = [3.2, 1.4];
const EVEN: [number, number] = [1.91, 1.91];
const DEC = (winner: "red" | "blue") => ({ winner, method: "U-DEC", round: 3, time: "5:00" });
const KO = (winner: "red" | "blue", round = 1, time = "2:10") => ({ winner, method: "KO/TKO", round, time });

const NIGHT: Spec[] = [
  { red: "Shoaib Yousaf", blue: "John Mitchell", segment: "prelims", odds: null, result: DEC("red") },
  { red: "Ana Rojas", blue: "Bea Azul", segment: "prelims", odds: FAV, result: KO("red") },
  { red: "Carlos Pardo", blue: "Dani Gil", segment: "prelims", odds: FAV, result: DEC("blue") },
  { red: "Eva Ruiz", blue: "Fran Sanz", segment: "prelims", odds: EVEN, result: DEC("red") },
  { red: "Gema Toro", blue: "Hugo Leal", segment: "prelims", odds: DOG, result: { winner: "red", method: "Submission", round: 3, time: "4:34" } },
  { red: "Iker Mora", blue: "Juan Vela", segment: "prelims", odds: FAV, result: DEC("red") },
  { red: "Aleksandre Topuria", blue: "Santiago Luna", segment: "prelims", odds: [1.4, 3.2], result: DEC("blue") },
  { red: "Jared Cannonier", blue: "Ikram Aliskerov", segment: "main", odds: [6.0, 1.19], result: KO("blue", 2, "3:00") },
  { red: "Kai Sol", blue: "Leo Paz", segment: "main", odds: FAV, result: DEC("red") },
  { red: "Mia Cruz", blue: "Nora Vidal", segment: "main", odds: [2.6, 1.55], result: DEC("blue") },
  { red: "Omar Rey", blue: "Pau Rius", segment: "main", odds: [1.25, 4.0], result: DEC("red") },
  { red: "Jiri Prochazka", blue: "Jamahal Stirling", segment: "main", odds: [2.4, 1.6], result: KO("blue", 2, "4:58") },
];

function boutOf(spec: Spec, i: number): EventBout {
  const red = fighter(100 + i * 2, spec.red);
  const blue = fighter(101 + i * 2, spec.blue);
  const r = spec.result;
  return {
    fightId: 5000 + i,
    weightClass: i === 6 ? "Bantamweight" : "Lightweight",
    method: r ? r.method : null,
    endRound: r ? r.round : null,
    endTime: r ? r.time : null,
    scheduledRounds: spec.segment === "main" && i === NIGHT.length - 1 ? 5 : 3,
    winnerId: r ? (r.winner === "red" ? red.id : r.winner === "blue" ? blue.id : null) : null,
    // bout_order: 1 is the main event, so the opener has the highest.
    boutOrder: NIGHT.length - i,
    cardSegment: spec.segment,
    status: null,
    isTitleFight: false,
    oddsRed: spec.odds?.[0] ?? null,
    oddsBlue: spec.odds?.[1] ?? null,
    red,
    blue,
  };
}

/** The night with the first `done` fights over and the rest still to come. */
function night(done: number): EventBout[] {
  return NIGHT.map((spec, i) => boutOf(i < done ? spec : { ...spec, result: undefined }, i));
}

const T0 = new Date("2026-11-21T15:00:00Z");

function rowOf(bout: EventBout, i: number, state: BoutLiveState, confirmed = false): LiveRow {
  return {
    bout,
    state,
    confirmed,
    outcome: boutOutcome({ winnerId: bout.winnerId, method: bout.method, redId: bout.red.id, blueId: bout.blue.id }),
    pick: cardPick(bout),
    position: i + 1,
    total: NIGHT.length,
    clock: confirmed ? "2:41" : null,
    endedAt: state === "finished" || state === "sealing" ? new Date(T0.getTime() + i * 30 * 60_000) : null,
  };
}

/**
 * The view of the page with `done` fights decided, and the fight at index
 * `done` in `current` (on, sealing, next…). Built by hand: the bands only read it.
 */
function viewOf(
  state: LivePageState,
  done: number,
  current: BoutLiveState | null,
  { confirmed = false, focusIndex }: { confirmed?: boolean; focusIndex?: number } = {},
): LiveView {
  const bouts = night(done);
  const rows = bouts.map((b, i) => {
    if (i < done) return rowOf(b, i, "finished");
    if (i === done && current) return rowOf(b, i, current, confirmed);
    if (i === done + 1 && current && current !== "next") return rowOf(b, i, "next");
    return rowOf(b, i, "pending");
  });
  const resolved = rows.filter((r) => r.outcome != null).length;
  const fi = focusIndex ?? done;
  return {
    state,
    focus: rows[fi] ?? null,
    rows,
    resolved,
    total: rows.length,
    tally: favoriteTally(bouts),
    headline: { lead: "Luna va por delante en golpes significativos:", strong: "40 a 31", small: "Topuria suma 3:12 de control." },
    srMessage: "",
    refreshSeconds: state === "terminado" ? null : 20,
  };
}

/**
 * The same view with some bouts changed (a method as the database writes it,
 * another winner…): every row is rebuilt from its new bout, and so are the
 * focus and the tally.
 */
function rebuilt(view: LiveView, edit: (bout: EventBout, i: number) => EventBout): LiveView {
  const rows = view.rows.map((r, i) => {
    const bout = edit(r.bout, i);
    return bout === r.bout ? r : { ...rowOf(bout, i, r.state, r.confirmed), endedAt: r.endedAt };
  });
  const at = view.focus ? view.rows.indexOf(view.focus) : -1;
  return {
    ...view,
    rows,
    focus: at >= 0 ? rows[at] : view.focus,
    resolved: rows.filter((r) => r.outcome != null).length,
    tally: favoriteTally(rows.map((r) => r.bout)),
  };
}

/** The methods as the `fights` table stores them (the night above uses the short forms). */
const DB_METHODS: Record<number, string> = {
  1: "KO/TKO - Punch", // Rojas
  4: "SUB - Heel Hook", // Toro
  7: "KO/TKO - Punches", // Aliskerov
  11: "TKO - Doctor's Stoppage", // Stirling
};
const withDbMethods = (view: LiveView) =>
  rebuilt(view, (b, i) => (DB_METHODS[i] && b.method ? { ...b, method: DB_METHODS[i] } : b));

/** ESPN's live numbers for the Topuria-Luna fight (index 6). */
function statsOf(view: LiveView): LiveFightStats {
  const b = view.focus!.bout;
  const side = (ssl: number, ctrl: number) => ({
    kd: 0, tsl: ssl + 10, tsa: ssl + 30, ssl, ssa: ssl + 20, hl: 20, ha: 40, bl: 8, ba: 10, ll: 3, la: 4,
    tdl: 1, tda: 3, sub: 0, ctrl,
  });
  return {
    fightId: b.fightId,
    state: "in",
    statusName: "STATUS_IN_PROGRESS",
    statusDetail: null,
    period: 3,
    displayClock: "2:41",
    updatedAt: null,
    byFighter: { [String(b.red.id)]: side(31, 192), [String(b.blue.id)]: side(40, 41) },
  };
}

const FILM = createElement("figure", { className: "film", "data-test": "film" }, "la película");

function band(
  view: LiveView,
  {
    stats,
    film = FILM,
    now,
    slots,
  }: { stats?: LiveFightStats | null; film?: ReactNode; now?: Date; slots?: { prelims?: Date | null; main?: Date | null } } = {},
) {
  return renderToStaticMarkup(createElement(LiveStatsBand, { view, film, stats: stats ?? null, now, slots }));
}

function nightHtml(
  view: LiveView,
  slots?: { prelims?: Date | null; main?: Date | null },
  model?: ModelForecast[] | null,
) {
  return renderToStaticMarkup(createElement(LiveNight, { view, slots, model }));
}

/** The text a reader gets: inline <b>/<em> out, a space for any other tag, nbsp as a space. */
function text(html: string): string {
  return html
    .replace(/<\/?(?:b|em)>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;| /g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** The outer HTML of the first element with that class. */
function block(html: string, cls: string): string {
  const at = html.search(new RegExp(`class="${cls}(?:[ "])`));
  if (at < 0) return "";
  const open = html.lastIndexOf("<", at);
  const tag = /^<([a-z0-9]+)/.exec(html.slice(open))![1];
  let depth = 0;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
  re.lastIndex = open;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return html.slice(open, re.lastIndex);
  }
  return html.slice(open);
}

const count = (html: string, re: RegExp) => html.match(re)?.length ?? 0;

// ── «Combate a combate» ─────────────────────────────────────────────────────

describe("LiveStatsBand: «Combate a combate»", () => {
  it("combate → 9 rows in mirror (MirrorTable over buildLiveStatRows), with the film beside them", () => {
    const view = viewOf("combate", 6, "live", { confirmed: true });
    const html = band(view, { stats: statsOf(view) });
    expect(html).toMatch(/<section class="band datos"[^>]*aria-labelledby="dat-t"/);
    expect(html).toContain('id="dat-t"');
    expect(text(html)).toContain("Combate a combate");
    // The rótulo names the fight and its division; the headline is the view's.
    expect(text(block(html, "rotulo__m"))).toBe("Aleksandre Topuria vs. Santiago Luna · Peso Gallo");
    expect(html).toMatch(/<h3 class="titular">Luna va por delante en golpes significativos: <b>40 a 31<\/b><small>Topuria suma 3:12 de control\.<\/small><\/h3>/);
    // The mirror: 9 rows, ESPN's panel order, the corners' surnames on top.
    const mir = block(html, "mir");
    expect(count(mir, /class="mir__r"/g)).toBe(9);
    expect(text(block(mir, "mir__h"))).toBe("Topuria Esquina Luna");
    expect(text(mir)).toContain("Golpes sig. 40/60");
    expect(text(mir)).toContain("Control 0:41");
    expect(text(html)).toContain("De ESPN, provisionales: a veces las corrige a la baja");
    // The film goes in the B column, under its heading.
    expect(text(html)).toContain("La película");
    expect(text(html)).toContain("Muestras reales de ESPN · Topuria vs. Luna, combate 7 de esta noche");
    expect(html).toContain('data-test="film"');
    expect(html).not.toContain('class="last');
    expect(html).not.toContain('class="picks');
  });

  it("combate with no live numbers yet → no empty mirror, it says so (nothing invented)", () => {
    const html = band(viewOf("combate", 6, "live", { confirmed: true }), { stats: null });
    expect(html).not.toContain('class="mir"');
    expect(text(html)).toContain("Estadísticas");
    expect(text(html)).toContain("ESPN todavía no ha dado cifras de este combate.");
  });

  it("sellando and resultado keep the mirror and the film (the same fight, its numbers)", () => {
    for (const [state, current] of [
      ["sellando", "sealing"],
      ["resultado", "finished"],
    ] as const) {
      const view = viewOf(state, state === "resultado" ? 7 : 6, state === "resultado" ? null : current, {
        focusIndex: 6,
      });
      const html = band(view, { stats: statsOf(view) });
      expect(count(block(html, "mir"), /class="mir__r"/g)).toBe(9);
      expect(html).toContain('data-test="film"');
      expect(html).not.toContain('class="last');
    }
  });

  it("no film (no samples yet) → the B column says so instead of an empty box", () => {
    const html = band(viewOf("combate", 6, "live", { confirmed: true }), { film: null });
    expect(text(html)).toContain("Todavía no hay muestras de ESPN de este combate.");
  });

  it("entre → .last with the last result and .picks of the main card still to come", () => {
    // The 7 prelims are over (Luna beat Topuria, the favourite); the main card opens next.
    const view = viewOf("entre", 7, "next");
    const html = band(view);
    expect(text(block(html, "rotulo__m"))).toBe("Mientras salen al octágono");
    expect(html).not.toContain('class="mir"');
    expect(html).not.toContain('data-test="film"');

    const last = block(html, "last");
    expect(text(html)).toContain("Último resultado");
    // No clock passed: a neutral note, never a made-up «Hace unos minutos».
    expect(text(block(html, "blk-h"))).toBe("Último resultado El último que acabó");
    expect(html).not.toContain("Hace unos minutos");
    expect(last).toMatch(/<span class="res res--v"[^>]*aria-label="Gana"[^>]*>V<\/span>/);
    expect(text(block(last, "last__n"))).toBe("V Santiago Luna a Aleksandre Topuria");
    // 5-dic (the owner, «Hace 20 min» and still «PROVISIONAL»): nothing on the night ever lifts that
    // label (it means «until UFCStats, tomorrow»), so it read as a result still pending. Every result
    // here is ESPN's Final: the card says «Finalizada», as the rows of «Resultados».
    expect(last).toContain('<span class="plate">Finalizada</span>');
    expect(text(last)).not.toContain("Provisional");
    expect(text(block(last, "last__m"))).toBe("Decisión unánime · R3 · 5:00 Sorpresa Topuria 70 %");
    expect(last).toContain('class="hit hit--ko"');

    const picks = block(html, "picks");
    expect(text(html)).toContain("Los favoritos, en el estelar");
    expect(text(html)).toContain("Cinco combates");
    expect(count(picks, /<li/g)).toBe(5);
    // Running order: the first of the main card first, the main event last.
    expect(text(picks)).toMatch(/^Jared Cannonier vs\. Ikram Aliskerov Combate 8 de 12 · Peso Ligero Aliskerov 83 %/);
    expect(text(picks)).toMatch(/Jiri Prochazka vs\. Jamahal Stirling Combate 12 de 12 · Peso Ligero Stirling 60 %$/);
  });

  it("entre with the slot times → «Cinco combates desde las 19:00»", () => {
    const html = renderToStaticMarkup(
      createElement(LiveStatsBand, {
        view: viewOf("entre", 7, "next"),
        film: null,
        stats: null,
        slots: { main: new Date("2026-11-21T18:00:00Z") },
      }),
    );
    expect(text(html)).toContain("Cinco combates desde las 19:00");
  });

  it("entre with a clock → «Hace N min» from the last fight's endedAt (it never guesses)", () => {
    // The last prelim (index 6) ended at T0 + 3 h = 18:00Z.
    const view = viewOf("entre", 7, "next");
    const at = (min: number) => new Date(view.rows[6].endedAt!.getTime() + min * 60_000);
    expect(text(block(band(view, { now: at(22.4) }), "blk-h"))).toBe("Último resultado Hace 22 min");
    expect(text(block(band(view, { now: at(47) }), "blk-h"))).toBe("Último resultado Hace 47 min");
    expect(text(block(band(view, { now: at(0.3) }), "blk-h"))).toBe("Último resultado Hace menos de un minuto");
    expect(text(block(band(view, { now: at(75) }), "blk-h"))).toBe("Último resultado Hace más de una hora");
    // A clock behind the end time (or no end time) → the neutral note.
    expect(text(block(band(view, { now: at(-5) }), "blk-h"))).toBe("Último resultado El último que acabó");
    const noEnd: LiveView = { ...view, rows: view.rows.map((r) => ({ ...r, endedAt: null })) };
    expect(text(block(band(noEnd, { now: at(20) }), "blk-h"))).toBe("Último resultado El último que acabó");
  });

  it("entre once the slot has started → «Cuatro combates», no «desde las» (it is not their start time)", () => {
    // Three prelims are over: the prelims began long ago.
    const html = band(viewOf("entre", 3, "next"), {
      slots: { prelims: new Date("2026-11-21T15:00:00Z"), main: new Date("2026-11-21T18:00:00Z") },
    });
    expect(text(html)).toContain("Los favoritos, en las preliminares");
    expect(text(html)).toContain("Cuatro combates");
    expect(text(html)).not.toContain("desde las");
  });

  it("entre with a method as the database writes it → «Sumisión (llave de talón)», never «SUB - Heel Hook» [e-metodos]", () => {
    // Toro (index 4) wins by «SUB - Heel Hook» and is the last result.
    const view = withDbMethods(viewOf("entre", 5, "next"));
    const html = band(view);
    expect(text(block(block(html, "last"), "last__m"))).toBe("Sumisión (llave de talón) · R3 · 4:34 Sorpresa Leal 70 %");
    expect(html).not.toContain("SUB - Heel Hook");
    // And a «KO/TKO - Punch» one.
    const ko = withDbMethods(viewOf("entre", 2, "next"));
    expect(text(block(block(band(ko), "last"), "last__m"))).toBe("KO/TKO (golpe) · R1 · 2:10 Favorito Rojas 70 %");
  });

  it("n-20: the judges' cards say the kind of decision here too, as the row of the same page", () => {
    const split = (view: LiveView, i: number): LiveView => {
      const rows = view.rows.map((r, n): LiveRow =>
        n === i
          ? { ...r, bout: { ...r.bout, method: "Decision", endRound: 3, endTime: "5:00" }, judges: { method: "S-DEC", cards: [[29, 28], [28, 29], [28, 29]], votes: 2 } }
          : r,
      );
      return { ...view, rows, focus: view.focus && (rows.find((r) => r.bout.fightId === view.focus!.bout.fightId) ?? null) };
    };
    const between = split(viewOf("entre", 7, "next"), 6);
    expect(text(block(block(band(between), "last"), "last__m"))).toBe("Decisión dividida · R3 · 5:00 Sorpresa Topuria 70 %");
    const over = split(viewOf("terminado", 12, null, { focusIndex: 11 }), 11);
    expect(text(block(block(band(over), "last"), "last__m"))).toBe("Decisión dividida · R3 · 5:00 Favorito Stirling 60 %");
    // «La noche»'s node of that fight
    expect(renderToStaticMarkup(createElement(LiveNight, { view: between }))).toContain(
      "gana Santiago Luna por decisión dividida, perdió el favorito",
    );
  });

  it("terminado → .last of the main event and «Después de la velada»", () => {
    const view = viewOf("terminado", 12, null, { focusIndex: 11 });
    const html = band(view);
    expect(text(block(html, "rotulo__m"))).toBe("El estelar");
    const last = block(html, "last");
    expect(text(html)).toContain("Resultado del estelar");
    expect(text(html)).toContain("Provisional hasta UFCStats");
    // The block's note says it; the card no longer repeats it as if the result were pending (5-dic).
    expect(last).toContain('<span class="plate">Finalizada</span>');
    expect(text(last)).not.toContain("Provisional");
    expect(text(block(last, "last__n"))).toBe("V Jamahal Stirling a Jiri Prochazka");
    expect(text(block(last, "last__m"))).toBe("KO/TKO · R2 · 4:58 Favorito Stirling 60 %");
    expect(text(html)).toContain("Después de la velada");
    expect(text(html)).toContain(
      "Mañana UFCStats confirma los resultados y la película de cada combate queda en su ficha.",
    );
    expect(html).not.toContain('class="picks');
  });

  it("previa → the four clearest favourites and how the night is followed", () => {
    const view = viewOf("previa", 0, null, { focusIndex: 0 });
    const html = band(view);
    expect(text(block(html, "rotulo__m"))).toBe("Antes de empezar");
    expect(text(html)).toContain("Los cuatro favoritos más claros");
    expect(text(html)).toContain("Según las cuotas a la hora del cartel");
    const picks = block(html, "picks");
    expect(count(picks, /<li/g)).toBe(4);
    // By how sure the bookmakers are: Aliskerov 83 %, Rey 76 %, then the 70 % ones in running order.
    expect(text(picks)).toMatch(/^Jared Cannonier vs\. Ikram Aliskerov Combate 8 de 12 · Peso Ligero Aliskerov 83 % Omar Rey vs\. Pau Rius Combate 11 de 12 · Peso Ligero Rey 76 %/);
    expect(text(html)).toContain("Cómo se sigue esta noche");
    expect(text(html)).toContain("Cada resultado es provisional hasta que UFCStats lo confirma al día siguiente.");
    // [n-18] Either side: the TV went 5-6 min BEHIND ESPN on 5-dic, and AHEAD of it on 12-dic.
    expect(text(html)).not.toMatch(/uno o dos minutos|1-2 min/);
    expect(text(html)).toContain("la tele puede ir varios minutos por delante o por detrás");
  });

  it("an even line names nobody and never prints 50/50 (the picks)", () => {
    // Only fight 4 (even) and the opener (no odds) left in the prelims.
    const bouts = night(0);
    const rows = bouts.map((b, i) => rowOf(b, i, i < 3 ? "finished" : i === 3 ? "next" : "pending"));
    const view: LiveView = { ...viewOf("entre", 3, "next"), rows, focus: rows[3] };
    const html = band(view);
    const picks = block(html, "picks");
    expect(text(picks)).toContain("Eva Ruiz vs. Fran Sanz Combate 4 de 12 · Peso Ligero Sin favorito");
    expect(picks).not.toMatch(/50\s*\/\s*50|50(?:&nbsp;|\s)%/);
    expect(text(html)).toContain("Los favoritos, en las preliminares");
  });

  it("sin → nothing (the idle view has its own blocks)", () => {
    const sin: LiveView = { ...viewOf("previa", 0, null), state: "sin", focus: null, rows: [], total: 0, tally: null };
    expect(band(sin)).toBe("");
  });
});

// ── «La noche» ──────────────────────────────────────────────────────────────

describe("LiveNight: «La noche»", () => {
  it("combate → the counters from the data, who fell, the model's note, no methods", () => {
    const view = viewOf("combate", 6, "live", { confirmed: true });
    const html = nightHtml(view);
    expect(html).toMatch(/<section class="band jaula air encendida noche" aria-labelledby="noche-t">/);
    expect(text(block(html, "rotulo__m"))).toBe("6 de 12 resueltos · las marcas dicen si ganó el favorito de las casas");
    // Decided so far: Rojas ✓, Pardo ✗ (Gil won), Ruiz even, Toro ✗ (dog won), Mora ✓; the opener had no odds.
    const tit = block(html, "titular");
    expect(tit).toContain("<b>2 de 4</b>");
    expect(text(tit)).toBe(
      "El favorito de las casas gana 2 de 4 con seis combates resueltos Caen Pardo y Leal, que eran favoritos.",
    );
    const tot = block(html, "tot");
    expect(text(tot)).toContain("6/12 combates resueltos");
    // [la-noche] The headline already says «2 de 4»: the counters do not repeat it.
    expect(text(tot)).not.toContain("ganó el favorito de las casas");
    // No model forecast frozen for this night: the note stays (it is true here).
    expect(text(tot)).toContain(
      "Cuando guardemos la predicción del modelo antes de cada velada, aquí saldrán sus aciertos.",
    );
    expect(html).not.toContain('class="methods"');
  });

  // [n-18] (the owner, 12-dic): «Cae Dyer, que era favorito», for a woman. The division says it
  // (isWomensDivision, the silhouettes' rule). Fallen so far: index 2 (Pardo) and 4 (Leal).
  it("[n-18] quien cae concuerda en género: una, varias, y mezclados en masculino", () => {
    const women = "Women's Strawweight";
    const lede = (view: LiveView) => text(block(nightHtml(view), "titular")).replace(/^.*resueltos? ?/, "");
    const one = (weightClass: string) =>
      rebuilt(viewOf("combate", 3, "live", { confirmed: true }), (b, i) => (i === 2 ? { ...b, weightClass } : b));
    expect(lede(one(women))).toBe("Cae Pardo, que era favorita.");
    expect(lede(one("Lightweight"))).toBe("Cae Pardo, que era favorito.");
    const two = (at: number[]) =>
      rebuilt(viewOf("combate", 6, "live", { confirmed: true }), (b, i) => (at.includes(i) ? { ...b, weightClass: women } : b));
    expect(lede(two([2, 4]))).toBe("Caen Pardo y Leal, que eran favoritas.");
    expect(lede(two([2]))).toBe("Caen Pardo y Leal, que eran favoritos.");
    expect(lede(two([]))).toBe("Caen Pardo y Leal, que eran favoritos.");
  });

  // [b-sellando-corta] (the owner, 7-dic): the short word is «Esperando», as the rows.
  it("b-sellando-corta: the sealing node says «Esperando», never «Sellando»", () => {
    const view = viewOf("sellando", 6, "sealing");
    const track = block(nightHtml(view, { prelims: new Date("2026-11-21T15:00:00Z"), main: new Date("2026-11-21T18:00:00Z") }), "track");
    expect(count(track, /class="nd nd--seal"/g)).toBe(1);
    expect(text(track)).toContain("7 Esperando");
    expect(track).toContain('aria-label="Combate 7: Aleksandre Topuria contra Santiago Luna, esperando al ganador"');
    expect(track).not.toMatch(/sellando/i);
  });

  it("the track: one node per fight, by slot, with its state, code and an aria-label", () => {
    const view = viewOf("combate", 6, "live", { confirmed: true });
    const html = nightHtml(view, { prelims: new Date("2026-11-21T15:00:00Z"), main: new Date("2026-11-21T18:00:00Z") });
    const track = block(html, "track");
    expect(count(track, /class="grp"/g)).toBe(2);
    expect(text(track)).toMatch(/^Preliminares · 16:00/);
    expect(text(track)).toContain("Estelar · 19:00");
    expect(count(track, /class="nd nd--fin"/g)).toBe(6);
    expect(count(track, /class="nd nd--live"/g)).toBe(1);
    expect(count(track, /class="nd nd--next"/g)).toBe(1);
    expect(count(track, /class="nd nd--pend"/g)).toBe(4);
    expect(track).toContain('aria-label="Combate 2: Ana Rojas contra Bea Azul, gana Ana Rojas por KO/TKO, ganó el favorito"');
    expect(track).toContain('aria-label="Combate 3: Carlos Pardo contra Dani Gil, gana Dani Gil por decisión unánime, perdió el favorito"');
    expect(track).toContain('aria-label="Combate 7: Aleksandre Topuria contra Santiago Luna, en curso"');
    expect(track).toContain('aria-label="Combate 8: Jared Cannonier contra Ikram Aliskerov, a continuación"');
    expect(track).toContain('aria-label="Combate 12: Jiri Prochazka contra Jamahal Stirling, por empezar"');
    // Codes of the finished, positions of the rest.
    expect(text(track)).toContain("KO Rojas");
    expect(text(track)).toContain("SUB Toro");
    expect(text(track)).toContain("7 Ahora");
    // The prelims' line is filled up to the fight on (index 6 of 7).
    expect(track).toContain('style="--n:7"');
    expect(track).toMatch(/<ol style="--fill:1">/);
  });

  it("terminado → «3 por KO/TKO · 1 por sumisión · 8 a los puntos» from the data, and the split by slot", () => {
    const view = viewOf("terminado", 12, null, { focusIndex: 11 });
    const html = nightHtml(view);
    expect(text(block(html, "methods"))).toBe("3 por KO/TKO 1 por sumisión 8 a los puntos");
    // Main card: Aliskerov ✓, Sol ✓, Vidal ✓, Rey ✓, Stirling ✓; prelims: Rojas ✓, Mora ✓ (Pardo, Toro and Topuria fell).
    const tit = block(html, "titular");
    expect(tit).toContain("<b>7 de 10</b>");
    expect(text(tit)).toBe("El favorito de las casas gana 7 de 10: los cinco del estelar y dos de las preliminares");
    expect(count(block(html, "track"), /class="nd nd--fin"/g)).toBe(12);
  });

  it("terminado with an upset in the main card → «4 de 5 en el estelar»", () => {
    const view = viewOf("terminado", 12, null, { focusIndex: 11 });
    // Stirling (the favourite at 60 %) loses the main event.
    const main = view.rows[11];
    const bout: EventBout = { ...main.bout, winnerId: main.bout.red.id };
    const rows = view.rows.map((r, i) => (i === 11 ? rowOf(bout, 11, "finished") : r));
    const html = nightHtml({ ...view, rows, tally: favoriteTally(rows.map((r) => r.bout)) });
    expect(text(block(html, "titular"))).toBe(
      "El favorito de las casas gana 6 de 10: 4 de 5 en el estelar y dos de las preliminares",
    );
  });

  it("terminado with the methods as the database writes them («SUB - Heel Hook», «KO/TKO - Punch»…) → the same count and codes", () => {
    const view = withDbMethods(viewOf("terminado", 12, null, { focusIndex: 11 }));
    const html = nightHtml(view);
    expect(text(block(html, "methods"))).toBe("3 por KO/TKO 1 por sumisión 8 a los puntos");
    const track = block(html, "track");
    expect(text(track)).toContain("SUB Toro");
    expect(text(track)).toContain("KO Rojas");
    expect(text(track)).toContain("KO Aliskerov");
    expect(text(track)).toContain("KO Stirling");
    expect(text(track)).not.toContain("—");
    expect(track).toContain('aria-label="Combate 5: Gema Toro contra Hugo Leal, gana Gema Toro por sumisión (llave de talón), perdió el favorito"');
    expect(track).toContain('aria-label="Combate 2: Ana Rojas contra Bea Azul, gana Ana Rojas por KO/TKO (golpe), ganó el favorito"');
    expect(html).not.toContain("SUB - Heel Hook");
  });

  it("terminado with one or no prelim favourite winning → «una» / «ninguna de las preliminares» (feminine)", () => {
    const base = viewOf("terminado", 12, null, { focusIndex: 11 });
    // Mora (index 5, the favourite) loses: Rojas is the only prelim favourite who won.
    const one = rebuilt(base, (b, i) => (i === 5 ? { ...b, winnerId: b.blue.id } : b));
    expect(text(block(nightHtml(one), "titular"))).toBe(
      "El favorito de las casas gana 6 de 10: los cinco del estelar y una de las preliminares",
    );
    // Rojas (index 1) loses too: none.
    const none = rebuilt(one, (b, i) => (i === 1 ? { ...b, winnerId: b.blue.id } : b));
    expect(text(block(nightHtml(none), "titular"))).toBe(
      "El favorito de las casas gana 5 de 10: los cinco del estelar y ninguna de las preliminares",
    );
  });

  it("previa → «12 combates esta noche y las casas tienen favorito en …», nothing resolved", () => {
    const view = viewOf("previa", 0, null, { focusIndex: 0 });
    const html = nightHtml(view);
    // 12 fights: one with no odds and one even → a favourite in ten.
    expect(text(block(html, "titular"))).toBe("12 combates esta noche y las casas tienen favorito en diez");
    expect(text(block(html, "tot"))).toContain("0/12 combates resueltos");
    expect(count(block(html, "track"), /class="nd nd--pend"/g)).toBe(12);
    expect(html).not.toContain('class="methods"');
  });

  it("sin → nothing", () => {
    const sin: LiveView = { ...viewOf("previa", 0, null), state: "sin", focus: null, rows: [], total: 0, tally: null };
    expect(nightHtml(sin)).toBe("");
  });
});

// ── «La noche» with the model's frozen forecast (UFC 1105, 5-dic-2026) ──────

// [la-noche] The real 1105 from the base (fights + fight_forecasts, source
// 'model', read on 6-dic): fight id, corners, winner, the odds and the model's
// p_red, in running order (bout_order 14 opened the night). The headline keeps
// the bookmakers' favourite; the counter on the right is now the model's.
const N1105: [number, number, number, number, number, number, number][] = [
  // fightId, red, blue, winner, oddsRed, oddsBlue, model p_red
  [22143, 9161, 7265, 9161, 1.345, 3.332, 0.603],
  [21253, 6295, 6347, 6347, 1.552, 2.512, 0.646],
  [21254, 9135, 9130, 9135, 1.777, 2.083, 0.677],
  [21251, 1807, 6543, 6543, 2.153, 1.727, 0.365],
  [21255, 9154, 3706, 3706, 2.065, 1.795, 0.634],
  [21792, 6349, 6896, 6896, 1.727, 2.158, 0.52],
  [21256, 9099, 7237, 9099, 1.515, 2.618, 0.431],
  [21252, 6855, 9153, 6855, 1.69, 2.225, 0.496],
  [21250, 9020, 7006, 9020, 1.548, 2.518, 0.695],
  [21249, 6229, 9151, 6229, 3.542, 1.317, 0.567],
  [21248, 9019, 6939, 9019, 2.337, 1.632, 0.58],
  [21785, 6242, 7085, 6242, 1.776, 2.096, 0.596],
  [21246, 6232, 6191, 6232, 1.696, 2.209, 0.604],
  [22315, 7090, 6271, 6271, 1.63, 2.339, 0.429],
];

const MODEL_1105: ModelForecast[] = N1105.map(([fightId, redId, blueId, , , , pRed]) => ({ fightId, redId, blueId, pRed }));

/** The 1105 with its first `done` fights decided, as the page would see it. */
function view1105(state: LivePageState, done: number): LiveView {
  const rows = N1105.map(([fightId, redId, blueId, winnerId, oddsRed, oddsBlue], i) => {
    const decided = i < done;
    const bout: EventBout = {
      fightId,
      weightClass: "Lightweight",
      method: decided ? "U-DEC" : null,
      endRound: decided ? 3 : null,
      endTime: decided ? "5:00" : null,
      scheduledRounds: i === N1105.length - 1 ? 5 : 3,
      winnerId: decided ? winnerId : null,
      boutOrder: N1105.length - i,
      cardSegment: i < 8 ? "prelims" : "main",
      status: null,
      isTitleFight: false,
      oddsRed,
      oddsBlue,
      red: fighter(redId, `Rojo ${i + 1}`),
      blue: fighter(blueId, `Azul ${i + 1}`),
    };
    return { ...rowOf(bout, i, decided ? "finished" : i === done ? "next" : "pending"), total: N1105.length };
  });
  return {
    state,
    focus: rows[Math.min(done, rows.length - 1)],
    rows,
    resolved: rows.filter((r) => r.outcome != null).length,
    total: rows.length,
    tally: favoriteTally(rows.map((r) => r.bout)),
    headline: { lead: "", strong: null, small: null },
    srMessage: "",
    refreshSeconds: state === "terminado" ? null : 20,
  };
}

const NOTE = "Cuando guardemos la predicción del modelo antes de cada velada";

describe("LiveNight with the model's frozen forecast (the real 1105)", () => {
  it("mid-night, 8 decided → headline «6 de 8» (bookmakers), counter «3/8 acertó nuestro modelo», no false note", () => {
    const html = nightHtml(view1105("entre", 8), undefined, MODEL_1105);
    const tit = block(html, "titular");
    expect(tit).toContain("<b>6 de 8</b>");
    expect(text(tit)).toMatch(/^El favorito de las casas gana 6 de 8/);
    const tot = text(block(html, "tot"));
    expect(tot).toContain("8/14 combates resueltos");
    expect(tot).toContain("3/8 acertó nuestro modelo");
    expect(tot).not.toContain("ganó el favorito de las casas");
    expect(html).not.toContain(NOTE);
    expect(html).not.toContain("tot__nota");
  });

  it("over → «9 de 14» for the bookmakers and «9/14 acertó nuestro modelo»", () => {
    const html = nightHtml(view1105("terminado", 14), undefined, MODEL_1105);
    expect(block(html, "titular")).toContain("<b>9 de 14</b>");
    expect(text(block(html, "tot"))).toContain("9/14 acertó nuestro modelo");
    expect(html).not.toContain(NOTE);
  });

  it("the nodes' aria-label say whether the model got it right (no new mark drawn)", () => {
    const track = block(nightHtml(view1105("entre", 8), undefined, MODEL_1105), "track");
    expect(track).toContain('aria-label="Combate 1: Rojo 1 contra Azul 1, gana Rojo 1 por decisión unánime, ganó el favorito; el modelo acertó"');
    expect(track).toContain('aria-label="Combate 2: Rojo 2 contra Azul 2, gana Azul 2 por decisión unánime, perdió el favorito; el modelo falló"');
    // Not decided yet: nothing about the model.
    expect(track).toContain('aria-label="Combate 9: Rojo 9 contra Azul 9, a continuación"');
  });

  it("forecasts kept but nothing decided (previa) → neither the model's counter nor the note", () => {
    const html = nightHtml(view1105("previa", 0), undefined, MODEL_1105);
    expect(html).not.toContain("acertó nuestro modelo");
    expect(html).not.toContain(NOTE);
  });

  it("no forecast frozen (read fine, nothing there) → the note, and no model counter", () => {
    for (const model of [undefined, [] as ModelForecast[]]) {
      const html = nightHtml(view1105("entre", 8), undefined, model);
      expect(html).toContain(NOTE);
      expect(html).not.toContain("acertó nuestro modelo");
      expect(text(block(html, "tot"))).not.toContain("ganó el favorito de las casas");
    }
  });

  it("the read FAILED (null) → neither the counter nor the note: the forecasts may well be stored", () => {
    const html = nightHtml(view1105("entre", 8), undefined, null);
    expect(html).not.toContain(NOTE);
    expect(html).not.toContain("tot__nota");
    expect(html).not.toContain("acertó nuestro modelo");
    expect(text(block(html, "tot"))).toContain("8/14 combates resueltos");
  });

  it("fight ids shuffled since the freeze (i5) → the forecasts move to their pair: still «3/8», no note", () => {
    // Every forecast frozen under its neighbour's fight id, as the ingesta's
    // reconcile() finds them («pareja barajada»).
    const ids = MODEL_1105.map((f) => f.fightId);
    const shuffled = MODEL_1105.map((f, i) => ({ ...f, fightId: ids[i ^ 1] }));
    const html = nightHtml(view1105("entre", 8), undefined, shuffled);
    expect(text(block(html, "tot"))).toContain("3/8 acertó nuestro modelo");
    expect(html).not.toContain(NOTE);
  });

  it("forecasts frozen only for the fights still to come → no counter yet, and no note (they ARE stored)", () => {
    const html = nightHtml(view1105("entre", 8), undefined, MODEL_1105.slice(8));
    expect(text(block(html, "tot"))).toContain("8/14 combates resueltos");
    expect(html).not.toContain("acertó nuestro modelo");
    expect(html).not.toContain(NOTE);
  });

  it("a forecast «a la par» (p = 0.5) counts in N, never as a hit, and its node says so", () => {
    const even = MODEL_1105.map((f, i) => (i === 0 ? { ...f, pRed: 0.5 } : f));
    const html = nightHtml(view1105("entre", 8), undefined, even);
    // Fight 1 was a hit at 0.603: now 2 of the same 8.
    expect(text(block(html, "tot"))).toContain("2/8 acertó nuestro modelo");
    expect(block(html, "track")).toContain(
      'aria-label="Combate 1: Rojo 1 contra Azul 1, gana Rojo 1 por decisión unánime, ganó el favorito; el modelo los veía a la par"',
    );
  });

  it("vocabulary: with the model, only «acertó nuestro modelo»; never «aciertos del modelo» nor «Predicción del modelo»", () => {
    const html = nightHtml(view1105("terminado", 14), undefined, MODEL_1105);
    for (const banned of [/Predicción del modelo/, /\bacierta\b/i, /Nuestra predicción/i, /El modelo da/i, /aciertos del modelo/i]) {
      expect(html).not.toMatch(banned);
    }
  });
});

// ── Vocabulary (DESIGN) ─────────────────────────────────────────────────────

describe("vocabulario: the bands never speak for the model", () => {
  const cases: [LivePageState, LiveView][] = [
    ["previa", viewOf("previa", 0, null, { focusIndex: 0 })],
    ["combate", viewOf("combate", 6, "live", { confirmed: true })],
    ["sellando", viewOf("sellando", 6, "sealing")],
    ["resultado", viewOf("resultado", 7, null, { focusIndex: 6 })],
    ["entre", viewOf("entre", 7, "next")],
    ["terminado", viewOf("terminado", 12, null, { focusIndex: 11 })],
  ];
  for (const [state, view] of cases) {
    it(`${state}: no «Predicción del modelo», «acierta», «Nuestra predicción», «El modelo da» nor «En vivo»`, () => {
      const html = band(view, { stats: view.focus ? statsOf(view) : null }) + nightHtml(view);
      expect(html.length).toBeGreaterThan(0);
      for (const banned of [/Predicción del modelo/, /\bacierta\b/i, /Nuestra predicción/i, /El modelo da/i, /el modelo daba/i, /aciertos del modelo/i, /En vivo/i]) {
        expect(html).not.toMatch(banned);
      }
    });
  }
});

// [t6-4] Mejora 4: the result's headline can end after the bold figure («… 83 a 15 en golpes»).
describe("LiveStatsBand · [t6-4] el titular con cola tras la cifra", () => {
  it("«… tras dominar los tres asaltos: <b>83 a 15</b> en golpes», y la entradilla debajo", () => {
    const base = viewOf("resultado", 6, "finished");
    const view = {
      ...base,
      headline: {
        lead: "Daniyalbekov gana a Bryczek a los puntos tras dominar los tres asaltos:",
        strong: "83 a 15",
        tail: "en golpes",
        small: "Decisión unánime tras 3 asaltos.",
      },
    };
    expect(band(view, { stats: statsOf(view) })).toContain(
      '<h3 class="titular">Daniyalbekov gana a Bryczek a los puntos tras dominar los tres asaltos: <b>83 a 15</b> en golpes<small>Decisión unánime tras 3 asaltos.</small></h3>',
    );
  });

  it("sin cola, el titular de siempre (sin espacio de más)", () => {
    const base = viewOf("resultado", 6, "finished");
    const view = { ...base, headline: { lead: "Luna gana a Topuria", strong: "a los puntos", small: null } };
    expect(band(view, { stats: statsOf(view) })).toContain('<h3 class="titular">Luna gana a Topuria <b>a los puntos</b></h3>');
  });

  // pel-3 (14-dic): the favourite of the previa in the colour of his corner.
  it.each([
    ["blue", '<b class="t-blue">Aliskerov</b>'],
    ["red", "<b>Aliskerov</b>"],
  ] as const)("el apellido del favorito, esquina %s: %s", (strongCorner, markup) => {
    const base = viewOf("resultado", 6, "finished");
    const headline = { lead: "Las casas ven más claro a", strong: "Aliskerov", strongCorner, small: null };
    const view = { ...base, headline };
    expect(band(view, { stats: statsOf(view) })).toContain(markup);
  });
});
