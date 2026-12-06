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

function nightHtml(view: LiveView, slots?: { prelims?: Date | null; main?: Date | null }) {
  return renderToStaticMarkup(createElement(LiveNight, { view, slots }));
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

  it("entre with a method as the database writes it → «Sumisión», never «SUB - Heel Hook»", () => {
    // Toro (index 4) wins by «SUB - Heel Hook» and is the last result.
    const view = withDbMethods(viewOf("entre", 5, "next"));
    const html = band(view);
    expect(text(block(block(html, "last"), "last__m"))).toBe("Sumisión · R3 · 4:34 Sorpresa Leal 70 %");
    expect(html).not.toContain("SUB - Heel Hook");
    // And a «KO/TKO - Punch» one.
    const ko = withDbMethods(viewOf("entre", 2, "next"));
    expect(text(block(block(band(ko), "last"), "last__m"))).toBe("KO/TKO · R1 · 2:10 Favorito Rojas 70 %");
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
      "Mañana UFCStats confirma si las decisiones fueron unánimes o divididas y la película de cada combate queda en su ficha.",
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
    // 5-dic: the TV (Fight Pass) went 5-6 min BEHIND ESPN, not «uno o dos minutos» ahead of us.
    expect(text(html)).not.toMatch(/uno o dos minutos|1-2 min/);
    expect(text(html)).toContain("la tele puede ir varios minutos por detrás");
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
    expect(text(tot)).toContain("2/4 ganó el favorito de las casas");
    expect(text(tot)).toContain(
      "Cuando guardemos la predicción del modelo antes de cada velada, aquí saldrán sus aciertos.",
    );
    expect(html).not.toContain('class="methods"');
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
    expect(track).toContain('aria-label="Combate 5: Gema Toro contra Hugo Leal, gana Gema Toro por sumisión, perdió el favorito"');
    expect(track).toContain('aria-label="Combate 2: Ana Rojas contra Bea Azul, gana Ana Rojas por KO/TKO, ganó el favorito"');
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
