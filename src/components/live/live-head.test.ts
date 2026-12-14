import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// AutoRefresh (rendered inside LiveHead) needs the app router and the Server
// Action; neither exists in vitest's node environment.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
  unstable_isUnrecognizedActionError: () => false,
}));
vi.mock("@/app/en-vivo/actions", () => ({ refrescarDirecto: async () => ({ ok: true }) }));

import { AutoRefresh } from "@/components/live/auto-refresh";
import { LiveHead, LiveTicker, liveRounds } from "@/components/live/live-head";
import { cardPick, favoriteTally } from "@/lib/event-card";
import { boutOutcome } from "@/lib/fight-result";
import { liveTickerData } from "@/lib/live-ticker";
import type { LivePageState, LiveRow, LiveView } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter } from "@/lib/types";
import type { RoundCall } from "@/lib/live-round-winner";

// THE HEADER OF /en-vivo (tanda 6b, piece B8; final/v2/directo.html, `.ev` and
// `.st`): the event (h1, date, slots, venue; never a pay platform: D4), its side
// («N de M resueltos», «Favorito X de N», the plate), and the state line (plates,
// «Combate N de M», the REAL rounds R1-R3/R5, ESPN's clock or state, and the
// freshness line of AutoRefresh). Plus the live ticker, with the Shorts the
// page passes in its slot ([c-t6]: D7 is over).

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

const NAMES: [string, string][] = [
  ["Jiri Prochazka", "Jamahal Stirling"],
  ["Jared Cannonier", "Ikram Aliskerov"],
  ["A Uno", "B Uno"],
  ["A Dos", "B Dos"],
  ["Ikram Cuatro", "Jared Cuatro"],
  ["Aleksandre Topuria", "Santiago Luna"],
  ["Mario Bautista", "Pedro Falcao"],
  ["A Siete", "B Siete"],
  ["A Ocho", "B Ocho"],
  ["A Nueve", "B Nueve"],
  ["A Diez", "B Diez"],
  ["Shoaib Yousaf", "John Mitchell"],
];

/** boutOrder 1 is the main event; 1-5 the main card, 6-12 the prelims (12 opens the night). */
function bout(order: number, extra: Partial<EventBout> = {}): EventBout {
  const [r, b] = NAMES[order - 1];
  return {
    fightId: 7100 + order,
    weightClass: order === 1 ? "Light Heavyweight" : order === 6 ? "Bantamweight" : "Middleweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: null,
    boutOrder: order,
    cardSegment: order <= 5 ? "main" : "prelims",
    status: null,
    isTitleFight: false,
    oddsRed: 1.4,
    oddsBlue: 3.2,
    red: fighter(order * 2 - 1, r),
    blue: fighter(order * 2, b),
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
    position: 13 - (b.boutOrder ?? 0),
    total: 12,
    clock: null,
    endedAt: null,
    ...extra,
  };
}

const won = (order: number, corner: "red" | "blue", extra: Partial<EventBout> = {}) => {
  const b = bout(order);
  return bout(order, {
    winnerId: corner === "red" ? b.red.id : b.blue.id,
    method: "Decision - Unanimous",
    endRound: 3,
    endTime: "5:00",
    ...extra,
  });
};

function view(state: LivePageState, focus: LiveRow | null, rows: LiveRow[], extra: Partial<LiveView> = {}): LiveView {
  const resolved = rows.filter((r) => r.outcome != null).length;
  return {
    state,
    focus,
    rows,
    resolved,
    total: rows.length,
    tally: favoriteTally(rows.map((r) => r.bout)),
    headline: { lead: "", strong: null, small: null },
    srMessage: "",
    refreshSeconds: state === "terminado" || state === "sin" ? null : state === "previa" ? 90 : 20,
    ...extra,
  };
}

const EVENT = {
  name: "UFC Fight Night: Prochazka vs. Stirling",
  location: "ABHA Arena, Doha, Qatar",
  eventDate: "2026-11-21",
  earlyPrelimsTime: null,
  prelimsTime: "2026-11-21 15:00:00+00",
  startTime: "2026-11-21 18:00:00+00",
};
const NOW = new Date("2026-11-21T17:40:00Z");

/** The night up to the 6th prelim on the air: 6 results, the favourite (red) won 5. */
function nightRows(extra: { onAir?: Partial<LiveRow> } = {}): LiveRow[] {
  const rows: LiveRow[] = [];
  for (let order = 12; order >= 1; order--) {
    if (order >= 7) {
      const b = won(order, order === 7 ? "blue" : "red");
      rows.push(row(b, { state: "finished" }));
    } else if (order === 6) {
      rows.push(row(bout(6), { state: "live", confirmed: true, clock: "2:41", ...extra.onAir }));
    } else {
      rows.push(row(bout(order)));
    }
  }
  return rows;
}

function html(v: LiveView, props: { period?: number | null; now?: Date } = {}): string {
  return renderToStaticMarkup(createElement(LiveHead, { view: v, event: EVENT, now: props.now ?? NOW, period: props.period ?? null }));
}

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ").trim();

/** The text a sighted reader gets: without the reserved, hidden boxes (aria-hidden="true", one level deep). */
const shown = (markup: string) => text(markup.replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, " "));

/** The markup of the first element with this class, up to the matching close (one level deep is enough here). */
function block(markup: string, cls: string): string {
  const at = markup.search(new RegExp(`class="${cls}(?:[ "])`));
  expect(at, `no .${cls}`).toBeGreaterThan(-1);
  const open = markup.lastIndexOf("<", at);
  const tag = /^<([a-z0-9]+)/.exec(markup.slice(open))![1];
  let depth = 0;
  const re = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  re.lastIndex = open;
  for (let m = re.exec(markup); m; m = re.exec(markup)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return markup.slice(open, m.index + m[0].length);
  }
  throw new Error(`.${cls} is not closed`);
}

function rounds(markup: string): { label: string; cls: string; aria: string }[] {
  return [...block(markup, "rounds").matchAll(/<li class="rd rd--(\w+)" aria-label="([^"]+)">([^<]+)<\/li>/g)].map(
    (m) => ({ cls: m[1], aria: m[2], label: m[3] }),
  );
}

describe("liveRounds: the real rounds of the fight in focus", () => {
  it("estelar → 5 asaltos (and a 3-round fight, 3)", () => {
    const main = row(bout(1), { state: "live", confirmed: true, position: 12 });
    expect(liveRounds(view("combate", main, [main]), 3)).toEqual(["done", "done", "live", "pend", "pend"]);
    const prelim = row(bout(6), { state: "live", confirmed: true });
    expect(liveRounds(view("combate", prelim, [prelim]), 2)).toEqual(["done", "live", "pend"]);
  });

  it("estelar without scheduledRounds in the base → still 5 (the main event, or a title fight)", () => {
    const main = row(bout(1, { scheduledRounds: null }), { state: "live", confirmed: true });
    expect(liveRounds(view("combate", main, [main, row(bout(6))]), 1)).toHaveLength(5);
    const title = row(bout(4, { scheduledRounds: null, isTitleFight: true }), { state: "live", confirmed: true });
    expect(liveRounds(view("combate", title, [title, row(bout(1))]), 1)).toHaveLength(5);
    const plain = row(bout(4, { scheduledRounds: null }), { state: "live", confirmed: true });
    expect(liveRounds(view("combate", plain, [plain, row(bout(1))]), 1)).toHaveLength(3);
  });

  it("a round past the stored count means a 5-round fight (UFC schedules 3 or 5) [n-6]", () => {
    // Garry vs. Amosov (fight 21246, 5-dic-2026): the co-main, no title, stored
    // at 3 because ufc.com publishes no round count. It went to R4. Clamping
    // ESPN's period to 3 painted R4 as «R3 live», and the result as 3 of 3.
    const coMain = (extra: Partial<EventBout> = {}) => bout(2, { scheduledRounds: 3, ...extra });
    const live = row(coMain(), { state: "live", confirmed: true });
    expect(liveRounds(view("combate", live, [live]), 4)).toEqual(["done", "done", "done", "live", "pend"]);
    expect(liveRounds(view("sellando", live, [live]), 4)).toEqual(["done", "done", "done", "done", "off"]);
    const done = row(coMain({ winnerId: 7103, method: "Submission", endRound: 4, endTime: "3:44" }), {
      state: "finished",
    });
    expect(liveRounds(view("resultado", done, [done]), null)).toEqual(["done", "done", "done", "done", "off"]);
    // Nothing observed past 3: the stored 3 stands.
    expect(liveRounds(view("combate", live, [live]), 3)).toEqual(["done", "done", "live"]);
  });

  it("terminado → los no disputados tachados", () => {
    const main = row(won(1, "blue", { method: "KO/TKO", endRound: 2, endTime: "4:58" }), { state: "finished" });
    expect(liveRounds(view("terminado", main, [main]), null)).toEqual(["done", "done", "off", "off", "off"]);
    const m = html(view("terminado", main, [main]));
    expect(rounds(m)).toEqual([
      { label: "R1", cls: "done", aria: "Asalto 1: terminado" },
      { label: "R2", cls: "done", aria: "Asalto 2: terminado" },
      { label: "R3", cls: "off", aria: "Asalto 3: no se disputó" },
      { label: "R4", cls: "off", aria: "Asalto 4: no se disputó" },
      { label: "R5", cls: "off", aria: "Asalto 5: no se disputó" },
    ]);
  });

  it("resultado → the same: up to the end round done, the rest struck through", () => {
    const r = row(won(6, "blue", { method: "Submission", endRound: 1, endTime: "3:12" }), { state: "finished" });
    expect(liveRounds(view("resultado", r, [r]), null)).toEqual(["done", "off", "off"]);
  });

  it("sellando → done up to ESPN's period, the rest not fought; with no period, all done", () => {
    const r = row(bout(6), { state: "sealing" });
    expect(liveRounds(view("sellando", r, [r]), 2)).toEqual(["done", "done", "off"]);
    expect(liveRounds(view("sellando", r, [r]), null)).toEqual(["done", "done", "done"]);
  });

  it("previa, entre and no focus → no rounds at all", () => {
    const next = row(bout(5), { state: "next" });
    expect(liveRounds(view("entre", next, [next]), null)).toBeNull();
    expect(liveRounds(view("previa", next, [next]), null)).toBeNull();
    expect(liveRounds(view("combate", null, []), 1)).toBeNull();
  });
});

describe("LiveHead · the event (.ev)", () => {
  it("the h1 is the event's name; date, slots in Madrid time and the venue in Spanish", () => {
    const rows = nightRows();
    const m = html(view("combate", rows[6], rows), { period: 3 });
    expect(m).toMatch(/<h1 class="ev__h"[^>]*>UFC Fight Night: Prochazka vs\.(?:&nbsp;| | )Stirling<\/h1>/);
    const meta = text(block(m, "ev__meta"));
    expect(meta).toContain("Sáb 21 nov");
    expect(meta).toContain("Preliminares 16:00 · Estelar 19:00 CET");
    expect(meta).toContain("ABHA Arena, Doha");
  });

  it("[fecha-velada] a card after midnight in Spain names its two days, before and during it; once over, its plain day", () => {
    const rows = nightRows();
    const vegas = { ...EVENT, eventDate: "2027-01-16", prelimsTime: null, startTime: "2027-01-17 01:00:00+00" };
    const meta = (state: LivePageState) =>
      text(block(
        renderToStaticMarkup(createElement(LiveHead, { view: view(state, rows[6], rows), event: vegas, now: new Date("2027-01-17T00:30:00Z") })),
        "ev__meta",
      ));
    expect(meta("previa")).toContain("Noche del sáb 16 al dom 17 ene");
    expect(meta("combate")).toContain("Noche del sáb 16 al dom 17 ene");
    expect(meta("terminado")).toContain("Sáb 16 ene");
    expect(meta("terminado")).not.toContain("Noche");
  });

  it("D4: no pay platform anywhere", () => {
    const rows = nightRows();
    for (const v of [view("combate", rows[6], rows), view("previa", rows[0], rows), view("terminado", rows[11], rows)]) {
      expect(html(v)).not.toMatch(/ESPN\+|Fight Pass|Paramount|DAZN|Movistar/);
    }
  });

  it("side: «N de M resueltos», «Favorito X de N» and the «● En directo» plate", () => {
    const rows = nightRows();
    const side = text(block(html(view("combate", rows[6], rows), { period: 3 }), "ev__side"));
    expect(side).toContain("6 de 12 resueltos");
    expect(side).toContain("Favorito 5 de 6");
    expect(side).toContain("En directo");
    expect(side).not.toContain("En vivo");
  });

  it("side: no «Favorito» shown with nothing to count; «Hoy» before it starts; «Finalizado» at the end", () => {
    const fresh = [row(bout(12)), row(bout(1))];
    const pre = shown(block(html(view("previa", fresh[0], fresh)), "ev__side"));
    expect(pre).toContain("0 de 2 resueltos");
    expect(pre).not.toContain("Favorito");
    expect(pre).toContain("Hoy");
    const rows = nightRows();
    const end = text(block(html(view("terminado", rows[11], rows)), "ev__side"));
    expect(end).toContain("Finalizado");
  });
});

describe("LiveHead · the state line (.st), state by state", () => {
  it("combate: «En curso», «Combate 7 de 12 · última preliminar · Peso Gallo», ESPN's round and clock", () => {
    const rows = nightRows();
    const m = html(view("combate", rows[6], rows), { period: 3 });
    const st = text(block(m, "st"));
    expect(block(m, "st__pl")).toMatch(/plate plate--tally/);
    expect(st).toContain("En curso");
    expect(st).toContain("Combate 7 de 12 · última preliminar · Peso Gallo");
    // [reloj] 6-dic (directo-3-reloj.html option 1): ESPN's clock is the time LEFT, and it says so,
    // with the same word as the film's clock under it («quedan»)
    expect(st).toContain("Asalto 3 · quedan");
    expect(st).not.toContain("reloj de ESPN");
    expect(st).toContain("2:41");
    expect(st).toContain("en la última pasada");
    expect(rounds(m).map((r) => r.cls)).toEqual(["done", "done", "live"]);
  });

  // [reloj] fix 6-dic (revisión): ESPN's real break is the TEXT «-» (678 'in' samples with it),
  // not null; «-» is truthy and the scoreboard said «Asalto 1 · quedan -». Whatever is not a
  // running «m:ss» clock is no clock: «Asalto N» and «—», as the film (R1 —).
  it("combate sin reloj (el descanso: ESPN manda «-»): «Asalto 3» y «—», sin un «quedan» que no queda", () => {
    for (const clock of ["-", null, "", "End R3"]) {
      const rows = nightRows({ onAir: { clock } });
      const st = text(block(html(view("combate", rows[6], rows), { period: 3 }), "st"));
      expect(st, `reloj ${JSON.stringify(clock)}`).toContain("Asalto 3");
      expect(st, `reloj ${JSON.stringify(clock)}`).not.toContain("quedan");
      expect(st, `reloj ${JSON.stringify(clock)}`).toContain("—");
      expect(st, `reloj ${JSON.stringify(clock)}`).not.toMatch(/ - |End R3/);
    }
  });

  it("sellando: «Final» + «Esperando al ganador», «ESPN da el combate por terminado»", () => {
    const rows = nightRows({ onAir: { state: "sealing", confirmed: false, clock: null } });
    const st = text(block(html(view("sellando", rows[6], rows), { period: 3 }), "st"));
    expect(st).toContain("Final");
    // 6-dic, option 3 of directo-1-sellando: the owner's words
    expect(st).toContain("Esperando al ganador");
    expect(st).not.toContain("Sellando");
    expect(st).toContain("ESPN da el combate por terminado");
  });

  // [b-descanso] (the owner, 7-dic): between rounds the scoreboard says «Descanso», not «—».
  it("b-descanso: «End R1» con el reloj «-» → «Asalto 1» y «Descanso», sin «quedan» ni «—»", () => {
    const rows = nightRows({ onAir: { clock: "-", status: "STATUS_END_OF_ROUND" } });
    const st = text(block(html(view("combate", rows[6], rows), { period: 1 }), "st"));
    expect(st).toContain("Asalto 1 Descanso");
    expect(st).not.toContain("quedan");
    expect(st).not.toContain("—");
    expect(rounds(html(view("combate", rows[6], rows), { period: 1 })).map((r) => r.cls)).toEqual(["live", "pend", "pend"]);
  });

  // [e-ko-mitad] (the owner, 7-dic): this test kept ESPN's frozen clock («Asalto 2 · quedan 4:15»,
  // as if they kept fighting). Changed on purpose: «Fin del R2 · esperando a ESPN».
  it("e-ko-mitad: un KO parado en «End R2 · 4:15» → «Esperando a ESPN» + «Fin del R2», sin reloj ni descanso", () => {
    const rows = nightRows({ onAir: { clock: "4:15", status: "STATUS_END_OF_ROUND", stopped: true } });
    const m = html(view("combate", rows[6], rows), { period: 2 });
    const st = text(block(m, "st"));
    // the wait in the label, which the phone keeps (its small line is hidden there)
    expect(text(block(m, "espn"))).toBe("Esperando a ESPN Fin del R2 en la última pasada");
    expect(st).not.toContain("quedan");
    expect(st).not.toContain("4:15");
    expect(st).not.toContain("Descanso");
  });

  // Review 7-dic: ESPN tags a round still being fought «End of round» (15409: R3 2:29 → 0:22, a decision).
  it("e-ko-mitad: «End R3 · 1:58» sin sostener (siguen peleando, 15409) → «Asalto 3 · quedan 1:58», no «Esperando a ESPN»", () => {
    const rows = nightRows({ onAir: { clock: "1:58", status: "STATUS_END_OF_ROUND" } });
    const m = html(view("combate", rows[6], rows), { period: 3 });
    expect(text(block(m, "st"))).toContain("Asalto 3 · quedan 1:58");
    expect(text(m)).not.toContain("Esperando a ESPN");
    expect(text(m)).not.toContain("Fin del R3");
  });

  // [b-jueces] (the owner, 7-dic): the long case of directo-1-sellando.html, «Fin del R3» + «A los jueces».
  it("b-jueces: sellando al final del último asalto → «Fin del R3» + «A los jueces», ESPN «Fin R3 · sin ganador aún»", () => {
    const rows = nightRows({
      onAir: { state: "sealing", confirmed: false, clock: null, lastRound: { round: 3, judges: true } },
    });
    const m = html(view("sellando", rows[6], rows), { period: 3 });
    const st = text(block(m, "st"));
    expect(text(block(m, "st__pl"))).toBe("Fin del R3 A los jueces");
    expect(block(m, "st__pl")).toContain('<span class="plate plate--line">Fin del R3</span>');
    expect(block(m, "st__pl")).toContain('<span class="plate plate--dim">A los jueces</span>');
    expect(text(block(m, "espn"))).toBe("ESPN Fin R3 sin ganador aún");
    expect(st).not.toContain("EN CURSO");
    expect(st).not.toContain("En curso");
    expect(st).not.toContain("—");
    expect(rounds(m).map((r) => r.cls)).toEqual(["done", "done", "done"]);
  });

  it("b-jueces: KO en el último asalto (sin jueces) → «Fin del R3» + «Esperando al ganador»", () => {
    const rows = nightRows({
      onAir: { state: "sealing", confirmed: false, clock: null, lastRound: { round: 3, judges: false } },
    });
    const m = html(view("sellando", rows[6], rows), { period: 3 });
    expect(text(block(m, "st__pl"))).toBe("Fin del R3 Esperando al ganador");
    expect(text(block(m, "espn"))).toBe("ESPN Fin R3 sin ganador aún");
  });

  it("resultado: «Finalizada» + «Provisional», «Por Decisión · en directo», «R3 · 5:00», «UFCStats lo confirma mañana»", () => {
    const rows = nightRows();
    rows[6] = row(won(6, "blue"), { state: "finished" });
    const st = text(block(html(view("resultado", rows[6], rows)), "st"));
    expect(st).toContain("Finalizada");
    expect(st).toContain("Provisional");
    expect(st).toContain("Por Decisión · en directo");
    expect(st).toContain("R3 · 5:00");
    expect(st).toContain("UFCStats lo confirma mañana");
  });

  // [n-20] (the owner, 13-dic, option 8B): the round and the time over the judges' scoreboard, in the figure's place.
  it("n-20: resultado with the cards: «R3 · 5:00 Decisión dividida» over the scoreboard, and the judges' count", () => {
    const b = won(6, "blue", { method: "Decision" });
    const judges = { method: "S-DEC", cards: [[29, 28], [28, 29], [28, 29]], votes: 2 } as LiveRow["judges"];
    const rows = nightRows();
    rows[6] = row(b, { state: "finished", judges });
    const m = html(view("resultado", rows[6], rows));
    const espn = block(m, "espn");
    expect(text(espn)).toBe("R3 · 5:00 Decisión dividida Topuria 29 28 28 Luna 28 29 29 2 de 3 jueces, con Luna · oficial, mañana");
    expect(espn).toContain('<table class="jb jb--head"');
    expect(espn).not.toContain("num-l");
    expect(text(block(m, "st__pl"))).toBe("Finalizada Provisional");

    rows[6] = row(b, { state: "finished", judges: { method: "U-DEC", cards: [[28, 29], [28, 29], [27, 30]], votes: 3 } });
    expect(text(block(html(view("resultado", rows[6], rows)), "espn"))).toContain("los 3 jueces, con Luna · oficial, mañana");
    // a draw names no winner
    const draw = bout(6, { method: "Decision", endRound: 3, endTime: "5:00" });
    rows[6] = row(draw, { state: "finished", judges: { method: null, cards: [[28, 28], [28, 28], [29, 28]], votes: 0 } });
    expect(text(block(html(view("resultado", rows[6], rows)), "espn"))).toBe(
      "R3 · 5:00 Empate Topuria 28 28 29 Luna 28 28 28 UFCStats lo confirma mañana",
    );
  });

  it("n-20: terminado, the main event's cards: the same block, and it says «Estelar»", () => {
    const b = won(1, "red", { method: "Decision", endRound: 5 });
    const rows = [row(b, { state: "finished", judges: { method: "U-DEC", cards: [[48, 47], [48, 47], [49, 46]], votes: 3 } })];
    expect(text(block(html(view("terminado", rows[0], rows)), "espn"))).toBe(
      "R5 · 5:00 Estelar · Decisión unánime Prochazka 48 48 49 Stirling 47 47 46 los 3 jueces, con Prochazka · oficial, mañana",
    );
  });

  // [n-20] (11B): the head stays as in the fight; the notice is in the duel's slot.
  it("n-20: a fight stopped by a foul keeps the clock: «Asalto 2 · quedan 3:31», «En curso»", () => {
    const rows = nightRows({ onAir: { clock: "3:31", status: null, pause: { reason: "low_blow", round: 2, clock: "3:31" } } });
    const m = html(view("combate", rows[6], rows), { period: 2 });
    expect(text(block(m, "espn"))).toBe("Asalto 2 · quedan 3:31 en la última pasada");
    expect(text(block(m, "st__pl"))).toBe("En curso");
  });

  it("resultado with a no contest: «Sin resultado · en directo», never «Por Sin resultado»", () => {
    const rows = nightRows();
    rows[6] = row(bout(6, { method: "CNC", endRound: 1, endTime: "0:45" }), { state: "finished" });
    expect(rows[6].outcome).toBe("nc");
    const st = text(block(html(view("resultado", rows[6], rows)), "st"));
    expect(st).toContain("Sin resultado · en directo");
    expect(st).not.toContain("Por ");
    // The long «No Contest»: boutOutcome (fight-result.ts) reads it as a draw,
    // but the label must still say what the method says, not «Empate».
    rows[6] = row(bout(6, { method: "No Contest", endRound: 1, endTime: "0:45" }), { state: "finished" });
    const long = text(block(html(view("resultado", rows[6], rows)), "st"));
    expect(long).toContain("Sin resultado · en directo");
    expect(long).not.toContain("Por ");
    expect(long).not.toContain("Empate");
    rows[6] = row(bout(6, { method: "Overturned", endRound: 2, endTime: "1:10" }), { state: "finished" });
    const over = text(block(html(view("resultado", rows[6], rows)), "st"));
    expect(over).toContain("Resultado anulado · en directo");
    expect(over).not.toContain("Por ");
  });

  it("resultado with a draw: «Empate · en directo», never «Por Empate» or «Por Decisión»", () => {
    const rows = nightRows();
    rows[6] = row(bout(6, { method: "Draw", endRound: 3, endTime: "5:00" }), { state: "finished" });
    expect(rows[6].outcome).toBe("draw");
    const st = text(block(html(view("resultado", rows[6], rows)), "st"));
    expect(st).toContain("Empate · en directo");
    expect(st).not.toContain("Por ");
    rows[6] = row(bout(6, { method: "Decision - Split Draw", endRound: 3, endTime: "5:00" }), { state: "finished" });
    const split = text(block(html(view("resultado", rows[6], rows)), "st"));
    expect(split).toContain("Empate · en directo");
    expect(split).not.toContain("Por ");
  });

  it("entre: «Entre combates», «Siguiente: combate 8 de 12 · abre la cartelera estelar», minutes to the main card", () => {
    const rows = nightRows();
    rows[6] = row(won(6, "blue"), { state: "finished" });
    rows[7] = row(bout(5), { state: "next" });
    const m = html(view("entre", rows[7], rows));
    const st = text(block(m, "st"));
    expect(st).toContain("Entre combates");
    expect(st).toContain("Siguiente: combate 8 de 12 · abre la cartelera estelar · Peso Medio");
    expect(st).toContain("Empieza el estelar (19:00 CET) en");
    expect(st).toContain("20 min");
    expect(m).not.toContain('class="rounds"');
  });

  it("entre with the slot already started: no countdown, «A continuación»", () => {
    const rows = nightRows();
    rows[7] = row(bout(5), { state: "next" });
    const st = text(block(html(view("entre", rows[7], rows), { now: new Date("2026-11-21T18:30:00Z") }), "st"));
    expect(st).not.toContain("Empieza");
    expect(st).toContain("A continuación");
  });

  it("previa: «Previa», «12 combates · abre la noche Yousaf vs. Mitchell», «Por empezar»", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(bout(12 - i)));
    const st = text(block(html(view("previa", rows[0], rows)), "st"));
    expect(st).toContain("Previa");
    expect(st).toContain("12 combates · abre la noche Yousaf vs. Mitchell");
    expect(st).toContain("Estado en ESPN");
    expect(st).toContain("Por empezar");
  });

  it("terminado: «Finalizado» + «Provisional», «12 de 12 combates resueltos · el estelar acabó en el 2.º asalto»", () => {
    const rows: LiveRow[] = [];
    for (let order = 12; order >= 2; order--) rows.push(row(won(order, "red"), { state: "finished" }));
    rows.push(row(won(1, "blue", { method: "KO/TKO", endRound: 2, endTime: "4:58" }), { state: "finished" }));
    const st = text(block(html(view("terminado", rows[11], rows)), "st"));
    expect(st).toContain("Finalizado");
    expect(st).toContain("Provisional");
    expect(st).toContain("12 de 12 combates resueltos · el estelar acabó en el 2.º asalto");
    expect(st).toContain("Estelar · KO/TKO");
    expect(st).toContain("R2 · 4:58");
  });

  // P0-4 (amendment 14): the player sits under the state line, so .st keeps one
  // height in combate, sellando and resultado. Measured on 2-dic (e2e
  // turnero-intacto): at 1280 sellando had no <small> under ESPN's figure and
  // .st went 74 → 52 px (the player rose 22 px); at 390 the wider plates pushed
  // .st__t to a second row and «ESPN da el combate por terminado» wrapped
  // (+40 px). Same skeleton in the three phases, and a phone layout whose rows
  // do not depend on the text's length.
  it("P0-4: combate, sellando and resultado keep one skeleton (ESPN: label, figure and the small line)", () => {
    const rows = nightRows();
    const sealing = nightRows({ onAir: { state: "sealing", confirmed: false, clock: null } });
    const decided = nightRows();
    decided[6] = row(won(6, "blue"), { state: "finished" });
    for (const [fase, m] of [
      ["combate", html(view("combate", rows[6], rows), { period: 3 })],
      ["sellando", html(view("sellando", sealing[6], sealing), { period: 3 })],
      ["resultado", html(view("resultado", decided[6], decided))],
    ] as const) {
      const espn = block(m, "espn");
      expect(espn.match(/<p class="lbl">/g)?.length ?? 0, fase).toBe(1);
      expect(espn.match(/<span class="num num-l">/g)?.length ?? 0, fase).toBe(1);
      expect(espn.match(/<small>/g)?.length ?? 0, fase).toBe(1);
    }
    // D8's words for a fight over with no winner yet
    expect(text(block(html(view("sellando", sealing[6], sealing), { period: 3 }), "espn"))).toContain("sin ganador aún");
  });

  // P0-4, second pass (2-dic, review): equal CONTENT was not enough. With five
  // rounds «R3 · 5:00» wrapped beside them at 360-390 (+33.6 px, resultado
  // only), and at 1024 «ESPN da el combate por terminado» widened .st__r so the
  // plates and the line beside it took two rows (+4, and +59.5 with five
  // rounds). So .st RESERVES its height: fixed rows, each ONE line that never
  // wraps (an ellipsis where cutting loses nothing essential), and the room for
  // ESPN's long «entre» label made in advance (see the phone's test below).
  const CSS = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-cabecera.css", import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const WIDE = CSS.slice(0, CSS.indexOf("@media"));
  const PHONE = CSS.slice(CSS.indexOf("@media (max-width: 900px)"), CSS.indexOf("@media (prefers-reduced-motion"));
  /** The declarations of every rule whose selector list holds `selector`, in that slice. */
  const rule = (sheet: string, selector: string): string => {
    const found = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) =>
      sel.split(",").map((one) => one.trim()).includes(selector),
    );
    expect(found.length, `no rule for «${selector}»`).toBeGreaterThan(0);
    return found.map(([, , body]) => body.replace(/\s+/g, " ")).join(" ");
  };

  it("P0-4 at any width: the plates, the fight line, ESPN's lines and the freshness never wrap", () => {
    // Plates on one row and the fight line on a row of its own, at every width.
    expect(rule(WIDE, ".dir .st__l")).toMatch(/display: grid/);
    expect(rule(WIDE, ".dir .st__pl")).toMatch(/flex-wrap: nowrap/);
    expect(rule(WIDE, ".dir .st__pl")).toMatch(/overflow: hidden/);
    expect(rule(WIDE, ".dir .st__pl .plate")).toMatch(/white-space: nowrap/);
    expect(rule(WIDE, ".dir .st__pl .plate")).toMatch(/flex: none/);
    expect(rule(WIDE, ".dir .st__t")).toMatch(/white-space: nowrap; overflow: hidden; text-overflow: ellipsis/);
    // ESPN's label, figure and small line: one line each.
    for (const one of [".dir .espn .lbl", ".dir .espn .num", ".dir .espn small"]) {
      expect(rule(WIDE, one), one).toMatch(/white-space: nowrap/);
    }
    // The freshness: the bar and one line, cut with an ellipsis.
    expect(rule(WIDE, ".dir .st__fresh")).toMatch(/flex-wrap: nowrap/);
    expect(rule(WIDE, ".dir .st__fresh")).toMatch(/white-space: nowrap/);
    expect(rule(WIDE, ".dir .st__fresh > span")).toMatch(/text-overflow: ellipsis/);
  });

  it("P0-4 on the phone: .st__r reserves fixed rows; the figure shrinks to fit beside five rounds and never wraps", () => {
    const r = rule(PHONE, ".dir .st__r");
    expect(r).toMatch(/grid-template-areas: "lb lb" "rd n"/);
    // Two rows with a set height: no `auto`, so no text can make them taller.
    const rows = r.match(/grid-template-rows: ([^;]+)/)?.[1] ?? "";
    expect(rows.trim().split(/\s+/)).toHaveLength(2);
    expect(rows).not.toMatch(/auto|fr|min-content|max-content/);
    // The label's row: one line, cut with an ellipsis (nothing essential is that long with rounds beside it).
    expect(rule(PHONE, ".dir .espn .lbl")).toMatch(/white-space: nowrap; overflow: hidden; text-overflow: ellipsis/);
    // Five narrower rounds (5 × 34 + 4 × 6 = 194 px) and a figure that scales with the row:
    // «R3 · 5:00» is ~4.9 em, and 328 - 194 - 10 px at 360 is 124 px.
    expect(rule(PHONE, ".dir .rd")).toMatch(/min-width: 34px/);
    expect(rule(PHONE, ".dir .rounds")).toMatch(/gap: 6px/);
    // [n-18] Measured on the ROW itself (cqi), not on 100vw: 100vw counts a scrollbar that takes
    // room (15 px), so the figure was too big for its row and ran over the R5.
    expect(r).toMatch(/container: st-r \/ inline-size/);
    const figure = rule(PHONE, ".dir .espn .num");
    expect(figure).toMatch(/font-size: clamp\([^;]*100cqi - 204px\) \/ 5[^;]*\)/);
    // 100vw only as the fallback for Safari 15 (no cqi): written BEFORE, so cqi wins wherever it exists.
    expect(figure.match(/font-size:/g)).toHaveLength(2);
    expect(figure).toMatch(/100vw - 236px\) \/ 5[^;]*;\s*font-size:[^;]*100cqi - 204px/);
  });

  it("P0-4 on the phone, «entre»: with no rounds, ESPN's label takes their room, up to three lines, so it is never cut", () => {
    // «Empiezan las preliminares tempranas (16:00 CET) en» is ~440 px: one line
    // with an ellipsis lost the time at 360-375. Without rounds (previa, entre)
    // the label spans both reserved rows beside the figure: the same height.
    const solo = rule(PHONE, ".dir .st__r--solo");
    expect(solo).toMatch(/grid-template-areas: "lb n" "lb n"/);
    const label = rule(PHONE, ".dir .st__r--solo .espn .lbl");
    expect(label).toMatch(/white-space: normal/);
    expect(label).toMatch(/-webkit-line-clamp: 3/);
    expect(label).toMatch(/align-self: center/);
  });

  it("P0-4: with no rounds (previa, entre) the right block says so (st__r--solo); with rounds it does not", () => {
    const rows = nightRows();
    const next = nightRows({ onAir: { state: "next", confirmed: false, clock: null } });
    expect(html(view("combate", rows[6], rows), { period: 2 })).toContain('<div class="st__r">');
    expect(html(view("entre", next[6], next))).toContain('<div class="st__r st__r--solo">');
    expect(html(view("previa", rows[11], rows))).toContain('<div class="st__r st__r--solo">');
  });

  it("the side's figures keep their width (tabular, two digits), so .ev does not reflow when a result lands", () => {
    const b = rule(WIDE, ".dir .ev__cnt b");
    expect(b).toMatch(/font-variant-numeric: tabular-nums/);
    expect(b).toMatch(/min-width: 2ch/);
    // «Favorito 4 de 6»: the 6 grows with the night too, so it is a figure of its own.
    const rows = nightRows();
    expect(html(view("combate", rows[6], rows), { period: 2 })).toMatch(/Favorito <b>\d+<\/b> de <span class="ev__n">\d+<\/span>/);
    expect(rule(WIDE, ".dir .ev__n")).toMatch(/font-variant-numeric: tabular-nums/);
    expect(rule(WIDE, ".dir .ev__n")).toMatch(/min-width: 2ch/);
  });

  // P0-4, third pass (2-dic, review): with the night's first result «✓ Favorito
  // X de N» appeared on .ev's side (favoriteTally is null until then), the side
  // widened, the h1 and the meta beside it took another line and .ev grew: the
  // player under it dropped 25-48 px at 901-1100 px. The line is RESERVED from
  // the start: drawn with the same figures' boxes, hidden and out of the
  // accessibility tree while there is nothing to count.
  it("P0-4: the side reserves «✓ Favorito X de N» while there is no tally (hidden, aria-hidden)", () => {
    const rows = nightRows().map((r) => row({ ...r.bout, oddsRed: null, oddsBlue: null }, { state: r.state, confirmed: r.confirmed, clock: r.clock }));
    const v = view("combate", rows[6], rows);
    expect(v.tally).toBeNull();
    const side = block(html(v, { period: 2 }), "ev__side");
    const hold = side.match(/<p class="ev__cnt ev__cnt--hold" aria-hidden="true">[\s\S]*?<\/p>/)?.[0] ?? "";
    expect(hold, "no reserved favourite line").not.toBe("");
    expect(hold).toMatch(/Favorito <b>\d+<\/b> de <span class="ev__n">\d+<\/span>/);
    expect(shown(side)).not.toContain("Favorito");
    expect(rule(WIDE, ".dir .ev__cnt--hold")).toMatch(/visibility: hidden/);
    // With a tally, the same line, shown.
    const lit = nightRows();
    expect(block(html(view("combate", lit[6], lit), { period: 2 }), "ev__side")).toMatch(
      /<p class="ev__cnt"><svg[^>]*>[\s\S]*?<\/svg>Favorito <b>5<\/b> de <span class="ev__n">6<\/span><\/p>/,
    );
  });

  // P0-4, third pass: from ~1371 px ESPN's column (label, figure and small
  // line) is taller than the plates + line + freshness beside it, and previa,
  // entre and terminado had no small line: .st changed height (and the player
  // jumped 1.8-4.4 px) from resultado to entre and from entre to combate. The
  // three lines are always there in the live states; when the state has no
  // small line (or no ESPN block at all), its box is kept, hidden.
  it("P0-4: ESPN's three lines in every live state; a missing one keeps its box, hidden", () => {
    const rows = nightRows();
    const next = nightRows({ onAir: { state: "next", confirmed: false, clock: null } });
    const done: LiveRow[] = [];
    for (let order = 12; order >= 1; order--) done.push(row(won(order, "red"), { state: "finished" }));
    const decided = nightRows();
    decided[6] = row(won(6, "blue"), { state: "finished" });
    const cases = [
      ["previa", html(view("previa", rows[11], rows))],
      ["combate", html(view("combate", rows[6], rows), { period: 3 })],
      ["resultado", html(view("resultado", decided[6], decided))],
      ["entre", html(view("entre", next[6], next))],
      ["entre sin foco", html(view("entre", null, next))],
      ["terminado", html(view("terminado", done[11], done))],
      ["terminado sin estelar", html(view("terminado", null, done))],
    ] as const;
    for (const [fase, m] of cases) {
      const espn = block(m, "espn");
      expect(espn.match(/<p class="lbl">/g)?.length ?? 0, fase).toBe(1);
      expect(espn.match(/<span class="num num-l">/g)?.length ?? 0, fase).toBe(1);
      expect(espn.match(/<small[ >]/g)?.length ?? 0, fase).toBe(1);
    }
    expect(html(view("entre", null, next))).toContain('<div class="espn espn--hold" aria-hidden="true">');
    expect(block(html(view("previa", rows[11], rows)), "espn")).toContain('<small aria-hidden="true">');
    expect(rule(WIDE, ".dir .espn--hold")).toMatch(/visibility: hidden/);
  });

  // P2 of the same review: the optional words of the line (the slot, who opens
  // the night, how the main event ended) are .opt, and they go as a WHOLE when
  // the left column is narrow (a container query on .st__l) and on the phone,
  // instead of being cut mid-word by the ellipsis. They stay for the screen
  // reader (visually hidden, not display: none).
  it("the line's optional words are .opt: gone whole when .st__l is narrow and on the phone, kept for the screen reader", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(bout(12 - i)));
    expect(block(html(view("previa", rows[0], rows)), "st__t")).toMatch(
      /<b>12 combates<\/b><span class="opt"> · abre la noche Yousaf vs\. Mitchell<\/span>/,
    );
    const done: LiveRow[] = [];
    for (let order = 12; order >= 2; order--) done.push(row(won(order, "red"), { state: "finished" }));
    done.push(row(won(1, "blue", { method: "KO/TKO", endRound: 2, endTime: "4:58" }), { state: "finished" }));
    expect(block(html(view("terminado", done[11], done)), "st__t")).toMatch(
      /<\/b><span class="opt"> · el estelar acabó en el 2\.º asalto<\/span>/,
    );
    expect(rule(WIDE, ".dir .st__l")).toMatch(/container: st-l \/ inline-size/);
    const narrow = CSS.match(/@container st-l \(max-width: [\d.]+rem\)\s*\{([\s\S]*?\})\s*\}/)?.[1] ?? "";
    expect(narrow).toMatch(/\.dir \.st__t \.opt\s*\{[^}]*clip-path: inset\(50%\)/);
    // Visually hidden, never display: none (it stays for the screen reader).
    expect(narrow).not.toMatch(/display: none/);
    expect(rule(PHONE, ".dir .st__t .opt")).toMatch(/clip-path: inset\(50%\)/);
    expect(rule(PHONE, ".dir .st__t .opt")).not.toMatch(/display: none/);
  });

  // P2: at 901-1180 px with five rounds the freshness line lost «la tele va 1-2
  // min por delante» (the mock-up's warning against spoilers) to the ellipsis.
  // Its short form («Pasada cada 20 s · …») comes with a container query on
  // the freshness line itself, as on the phone.
  it("the freshness line takes its short form when it is narrow (a container query), as on the phone", () => {
    expect(rule(WIDE, ".dir .st__fresh")).toMatch(/container: st-f \/ inline-size/);
    const narrow = CSS.match(/@container st-f \(max-width: [\d.]+rem\)\s*\{([\s\S]*?\})\s*\}/)?.[1] ?? "";
    expect(narrow).toMatch(/\.dir \.fr-l\s*\{\s*display: none/);
    expect(narrow).toMatch(/\.dir \.fr-s\s*\{\s*display: inline/);
    // Narrower still (901 px with five rounds): only the warning, capitalised.
    const narrower = CSS.match(/@container st-f \(max-width: [\d.]+rem\)\s*\{([\s\S]*?\})\s*\}/g)?.[1] ?? "";
    expect(narrower).toMatch(/\.dir \.fr-p\s*\{\s*display: none/);
    expect(narrower).toMatch(/\.dir \.fr-w::first-letter\s*\{\s*text-transform: uppercase/);
  });

  // P2: a second plate cut by .st__pl's overflow was cut mid-letter («Sellando
  // resul»): it shrinks with an ellipsis instead.
  it("the second plate shrinks with an ellipsis, never cut mid-letter", () => {
    const r = rule(WIDE, ".dir .st__pl .plate + .plate");
    expect(r).toMatch(/flex: 0 1 auto/);
    expect(r).toMatch(/min-width: 0/);
    expect(r).toMatch(/overflow: hidden/);
    expect(r).toMatch(/text-overflow: ellipsis/);
  });

  it("sin → nothing at all (the idle view is B10's)", () => {
    expect(html(view("sin", null, []))).toBe("");
  });

  it("vocabulary: «En directo», never «En vivo», «Predicción del modelo» or «acierta»", () => {
    const rows = nightRows();
    for (const s of ["combate", "previa", "entre", "terminado"] as const) {
      const m = html(view(s, rows[6], rows), { period: 3 });
      expect(m).not.toMatch(/En vivo|Predicción del modelo|acierta|El modelo da/);
    }
  });
});

describe("LiveHead · freshness (AutoRefresh inside the state line)", () => {
  it("during the night: the drain bar at 20 s and «Próxima pasada en menos de 20 s», with no seconds counter", () => {
    const rows = nightRows();
    const fresh = block(html(view("combate", rows[6], rows), { period: 3 }), "fresh");
    expect(fresh).toMatch(/--per:20s/);
    expect(fresh).toContain('class="fresh__bar"');
    expect(text(fresh)).toContain("Próxima pasada en menos de 20 s");
    expect(text(fresh)).toContain("la tele puede no ir a la par");
    expect(fresh).not.toMatch(/Actualizado hace/);
  });

  it("before it starts: 90 s and «Comprueba de nuevo cada 90 s hasta que empiece»", () => {
    const rows = [row(bout(12)), row(bout(1))];
    const fresh = block(html(view("previa", rows[0], rows)), "fresh");
    expect(fresh).toMatch(/--per:90s/);
    expect(text(fresh)).toContain("Comprueba de nuevo cada 90 s hasta que empiece");
  });

  it("amendment 11: the server render never says data-fresh=\"run\" (only a mounted client does)", () => {
    const rows = nightRows();
    const m = html(view("combate", rows[6], rows), { period: 3 });
    expect(m).toContain("data-fresh=");
    expect(m).not.toContain('data-fresh="run"');
  });

  it("the pace changes 90 s → 20 s: AutoRefresh is keyed by it, so it remounts (as the two old branches did)", () => {
    const find = (node: ReactNode): ReactElement | null => {
      if (Array.isArray(node)) {
        for (const child of node) {
          const hit = find(child);
          if (hit) return hit;
        }
        return null;
      }
      if (!isValidElement(node)) return null;
      if (node.type === AutoRefresh) return node;
      return find((node.props as { children?: ReactNode }).children);
    };
    const head = (v: LiveView) => LiveHead({ view: v, event: EVENT, now: NOW, period: null });
    const pre = [row(bout(12)), row(bout(1))];
    const before = find(head(view("previa", pre[0], pre)));
    const rows = nightRows();
    const during = find(head(view("combate", rows[6], rows)));
    expect(before?.key).toBe("90");
    expect(during?.key).toBe("20");
  });

  it("terminado: no AutoRefresh, no bar, «Ya no se actualiza: la velada ha terminado»", () => {
    const rows = nightRows();
    const m = html(view("terminado", rows[11], rows));
    const fresh = block(m, "fresh");
    expect(text(fresh)).toBe("Ya no se actualiza: la velada ha terminado");
    expect(fresh).not.toContain("fresh__bar");
    expect(fresh).not.toContain('data-fresh="run"');
  });

  it("amendment 10: the header holds ONE live region, AutoRefresh's connection notice (the page's p.sr is the other)", () => {
    const rows = nightRows();
    const live = html(view("combate", rows[6], rows), { period: 3 });
    expect(live.match(/aria-live=/g) ?? []).toHaveLength(1);
    expect(live.match(/role="status"/g) ?? []).toHaveLength(1);
    // With nothing refreshing, there is no connection notice: none at all.
    const end = html(view("terminado", rows[11], rows));
    expect(end.match(/aria-live=|role="status"|role="alert"/g) ?? []).toHaveLength(0);
  });
});

// [c-t6] D7 is over: the page passes the ticker its «▶ Shorts» in `slot`
// (en-vivo/page.tsx, the shared ShortsSlot), as the mock-up's ticker
// (v2/directo.html:1341) and the home's and the fighter page's. LiveTicker
// alone draws none: without a slot there is nothing at the end.
describe("LiveTicker: the ticker, live, with the Shorts the page passes in `slot`", () => {
  const SHORTS = createElement("button", { className: "ticker__sh", type: "button" }, "Shorts");

  it("LiveTicker con slot → el HTML lleva ticker__sh, between the run and the pause, as the mock-up", () => {
    const rows = nightRows();
    const pre = Array.from({ length: 12 }, (_, i) => row(bout(12 - i)));
    for (const v of [
      view("previa", pre[0], pre),
      view("combate", rows[6], rows),
      view("terminado", rows[11], rows),
    ]) {
      const m = renderToStaticMarkup(createElement(LiveTicker, { view: v, event: EVENT, now: NOW, slot: SHORTS }));
      expect(m, v.state).toContain('class="ticker__sh"');
      expect(m.indexOf("ticker__run"), v.state).toBeLessThan(m.indexOf("ticker__sh"));
      expect(m.indexOf("ticker__sh"), v.state).toBeLessThan(m.indexOf("ticker__pause"));
    }
  });

  it("sin slot o en el estado sin → nada", () => {
    const rows = nightRows();
    expect(renderToStaticMarkup(createElement(LiveTicker, { view: view("combate", rows[6], rows), event: EVENT, now: NOW }))).not.toMatch(
      /ticker__sh|Shorts/,
    );
    expect(
      renderToStaticMarkup(createElement(LiveTicker, { view: view("sin", null, []), event: EVENT, now: NOW, slot: SHORTS })),
    ).toBe("");
  });

  it("on the night: «En directo · UFC Doha», live, one line per decided fight, latest first", () => {
    const rows = nightRows();
    const data = liveTickerData(view("combate", rows[6], rows), EVENT, NOW);
    expect(data).not.toBeNull();
    expect(data!.label).toBe("En directo");
    expect(data!.detail).toBe("UFC Doha");
    expect(data!.live).toBe(true);
    expect(data!.items).toHaveLength(6);
    // As the mock-up (directo.html:1877): round and time on decisions too.
    expect(data!.items[0]).toEqual({ name: "Falcao", text: "gana a Bautista · Decisión · R3 5:00" });
    const m = renderToStaticMarkup(createElement(LiveTicker, { view: view("combate", rows[6], rows), event: EVENT, now: NOW }));
    expect(m).toContain('data-live="true"');
    expect(m).not.toMatch(/ticker__sh|Shorts/);
  });

  it("before it starts: «Hoy · UFC Doha», the slots, the main event and the opener", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(bout(12 - i)));
    const data = liveTickerData(view("previa", rows[0], rows), EVENT, NOW)!;
    expect(data.label).toBe("Hoy");
    expect(data.live).toBe(false);
    expect(data.items).toEqual([
      { name: "Hoy", text: "Preliminares 16:00 · Estelar 19:00 CET" },
      // The mock-up's «Semipesado», without the «Peso» of formatWeightClass.
      { name: "Estelar", text: "Prochazka vs. Stirling · Semipesado" },
      { name: "Abre la noche", text: "Yousaf vs. Mitchell" },
    ]);
  });

  it("the eve (Friday 20:00 in Madrid, already in «pre»): «Mañana», as the side plate, never «Hoy»", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(bout(12 - i)));
    const eve = new Date("2026-11-20T19:00:00Z");
    const data = liveTickerData(view("previa", rows[0], rows), EVENT, eve)!;
    expect(data.label).toBe("Mañana");
    expect(data.items[0]).toEqual({ name: "Mañana", text: "Preliminares 16:00 · Estelar 19:00 CET" });
    expect(text(block(html(view("previa", rows[0], rows), { now: eve }), "ev__side"))).toContain("Mañana");
    // Further away: the short day.
    const far = liveTickerData(view("previa", rows[0], rows), EVENT, new Date("2026-11-18T12:00:00Z"))!;
    expect(far.label).toBe("21 nov");
    expect(far.items[0].name).toBe("21 nov");
  });

  it("combate or sellando with no result yet → the band STAYS (live, the night's lines), so the stage never jumps", () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      i === 0 ? row(bout(12), { state: "live", confirmed: true }) : row(bout(12 - i)),
    );
    const expected = [
      { name: "Hoy", text: "Preliminares 16:00 · Estelar 19:00 CET" },
      { name: "Estelar", text: "Prochazka vs. Stirling · Semipesado" },
      { name: "Abre la noche", text: "Yousaf vs. Mitchell" },
    ];
    const during = liveTickerData(view("combate", rows[0], rows), EVENT, NOW);
    expect(during).toEqual({ label: "En directo", detail: "UFC Doha", items: expected, live: true });
    const sealing = [row(bout(12), { state: "sealing" }), ...rows.slice(1)];
    expect(liveTickerData(view("sellando", sealing[0], sealing), EVENT, NOW)).toEqual({
      label: "En directo",
      detail: "UFC Doha",
      items: expected,
      live: true,
    });
    // Only a no contest so far: it IS a result ([n-18]), so the band tells it.
    const nc = [row(bout(12, { method: "CNC", endRound: 2, endTime: "1:28" }), { state: "finished" }), ...rows.slice(1)];
    expect(liveTickerData(view("resultado", nc[0], nc), EVENT, NOW)?.items).toEqual([
      { name: "Yousaf – Mitchell", text: "· Sin resultado · R2" },
    ]);
  });

  // [n-18] The owner, 12-dic: Hooper-Padilla ended in a no contest and the ticker skipped it.
  it("[n-18] un sin resultado y un empate también tienen su línea, con los dos nombres y en su orden", () => {
    const rows = nightRows();
    const at = (minute: number) => new Date(Date.UTC(2026, 10, 21, 16, minute));
    rows[4] = row(bout(8, { method: "CNC", endRound: 2, endTime: "1:28" }), { state: "finished", endedAt: at(30) });
    rows[5] = row(bout(7, { method: "M-DEC", endRound: 3, endTime: "5:00" }), { state: "finished", endedAt: at(50) });
    rows[3] = row(won(9, "red"), { state: "finished", endedAt: at(10) });
    const data = liveTickerData(view("combate", rows[6], rows), EVENT, NOW)!;
    expect(data.items).toHaveLength(6);
    expect(data.items.slice(0, 3)).toEqual([
      { name: "Bautista – Falcao", text: "· Empate · R3" },
      { name: "Siete – Siete", text: "· Sin resultado · R2" },
      { name: "Ocho", text: "gana a Ocho · Decisión · R3 5:00" },
    ]);
    // At the end too, and an overturned result keeps its own words; with no round, no «R».
    const end = rows.map((r) => (r.outcome == null ? row(won(r.bout.boutOrder!, "red"), { state: "finished" as const }) : r));
    end[0] = row(bout(12, { method: "Overturned" }), { state: "finished" });
    const last = liveTickerData(view("terminado", end[11], end), EVENT, NOW)!;
    expect(last.items).toHaveLength(12);
    expect(last.items).toContainEqual({ name: "Yousaf – Mitchell", text: "· Resultado anulado" });
  });

  // The 1097, 12-dic: Montague won and the base said CNC WITH her as the winner for hours. The two
  // facts contradict each other, so the ticker says neither (as before [n-18]); it never denies a win.
  it("[n-18] un «sin resultado» que trae ganador es un dato contradictorio: sin línea hasta que se arregle", () => {
    const rows = nightRows();
    rows[5] = row(won(7, "red", { method: "CNC", endRound: 2, endTime: "2:20" }), { state: "finished" });
    expect(rows[5].outcome).toBe("nc");
    const items = liveTickerData(view("combate", rows[6], rows), EVENT, NOW)!.items;
    expect(items).toHaveLength(5);
    expect(JSON.stringify(items)).not.toMatch(/Sin resultado|Bautista|Falcao/);
  });

  // Codex, 13-dic: a finish whose winner is still missing is not a draw.
  it.each(["KO/TKO", "SUB - Kimura", "DQ"])("[n-18] %s sin ganador todavía no es un «Empate»: sin línea", (method) => {
    const rows = nightRows();
    rows[5] = row(bout(7, { method, endRound: 1, endTime: "0:56" }), { state: "finished" });
    const items = liveTickerData(view("combate", rows[6], rows), EVENT, NOW)!.items;
    expect(items).toHaveLength(5);
    expect(JSON.stringify(items)).not.toMatch(/Empate|Bautista|Falcao/);
  });

  it("[n-18] un combate acabado sin ganador NI método (ESPN aún no lo ha dado) sigue sin línea", () => {
    const rows = nightRows();
    rows[5] = row(bout(7), { state: "finished" });
    expect(liveTickerData(view("combate", rows[6], rows), EVENT, NOW)!.items).toHaveLength(5);
  });

  it("at the end: «Resultados · UFC Doha · 21 nov», not live", () => {
    const rows: LiveRow[] = [];
    for (let order = 12; order >= 1; order--) rows.push(row(won(order, "red"), { state: "finished" }));
    const data = liveTickerData(view("terminado", rows[11], rows), EVENT, NOW)!;
    expect(data.label).toBe("Resultados");
    expect(data.detail).toBe("UFC Doha · 21 nov");
    expect(data.live).toBe(false);
    expect(data.items).toHaveLength(12);
  });

  it("no velada → no ticker", () => {
    expect(liveTickerData(view("sin", null, []), EVENT, NOW)).toBeNull();
    expect(renderToStaticMarkup(createElement(LiveTicker, { view: view("sin", null, []), event: EVENT, now: NOW }))).toBe("");
  });
});

// [e-metodos] review of 7-dic: with its detail the method made ESPN's label
// too long for a phone. «Por Sumisión (triángulo de brazo) · en directo» needs
// 377 px and a 390 px screen has 358: the one-line ellipsis cut «en directo».
// The detail goes in its own span, hidden on the phone (the results' rows
// below still carry it); a method with no detail stays one text node (the e2e
// directo-estados swaps that node for its longest label).
describe("ESPN's label: the method's detail never cuts «en directo» on a phone [e-metodos]", () => {
  const CSS = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-cabecera.css", import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const PHONE = CSS.slice(CSS.indexOf("@media (max-width: 900px)"), CSS.indexOf("@media (prefers-reduced-motion"));
  const WIDE = CSS.slice(0, CSS.indexOf("@media"));

  it("resultado: «Por Sumisión», the detail in .lbl__d, then «· en directo»", () => {
    const rows = nightRows();
    rows[6] = row(won(6, "blue", { method: "SUB - Arm Triangle", endRound: 2, endTime: "3:10" }), { state: "finished" });
    const lbl = block(block(html(view("resultado", rows[6], rows)), "espn"), "lbl");
    expect(lbl).toBe('<p class="lbl">Por Sumisión<span class="lbl__d"> (triángulo de brazo)</span> · en directo</p>');
    expect(text(lbl)).toBe("Por Sumisión (triángulo de brazo) · en directo");
  });

  it("terminado: «Estelar · KO/TKO» and the detail in .lbl__d", () => {
    const rows = nightRows();
    rows[11] = row(won(1, "red", { method: "KO/TKO - Corner Stoppage", endRound: 3, endTime: "5:00" }), { state: "finished" });
    const lbl = block(block(html(view("terminado", rows[11], rows)), "espn"), "lbl");
    expect(lbl).toBe('<p class="lbl">Estelar · KO/TKO<span class="lbl__d"> (parada de la esquina)</span></p>');
  });

  it("a method with no detail stays one text node: «Por Decisión · en directo»", () => {
    const rows = nightRows();
    rows[6] = row(won(6, "blue"), { state: "finished" });
    const lbl = block(block(html(view("resultado", rows[6], rows)), "espn"), "lbl");
    expect(lbl).toBe('<p class="lbl">Por Decisión · en directo</p>');
  });

  it("the detail is hidden on the phone (≤ 900 px) and shown wider", () => {
    expect(PHONE).toMatch(/\.dir \.espn \.lbl__d\s*\{\s*display:\s*none;?\s*\}/);
    expect(WIDE).not.toMatch(/\.lbl__d/);
  });
});

// [t6-4] Mejora 3, option 3 + 3b-2: the pills R1-R5 that are already there take
// the colour of whoever landed more significant strikes in each CLOSED round
// (lib/live-round-winner.ts); a corner marks a tie-break, the line under says
// «Asaltos con más golpes: X n · Y m» and the warning. Without `rounds`, today's markup.
describe("[t6-4] las pastillas de los asaltos, pintadas de quien hizo más golpes", () => {
  const onAir = () => {
    const rows = nightRows();
    const focus = rows.find((r) => r.state === "live")!;
    return { rows, focus };
  };
  const call = (round: number, winner: "red" | "blue" | null, by: "ssl" | "td" | "ctrl" | null, r = 10, b = 5) => ({
    round,
    red: { ssl: r, td: 0, ctrl: 0 },
    blue: { ssl: b, td: by === "td" ? 1 : 0, ctrl: 0 },
    winner,
    by,
  });
  const head = (calls: RoundCall[] | null, period = 3) => {
    const { rows, focus } = onAir();
    return renderToStaticMarkup(
      createElement(LiveHead, { view: view("combate", focus, rows), event: EVENT, now: NOW, period, rounds: calls }),
    );
  };

  it("R1 por golpes (rojo), R2 desempatado por un derribo (azul, con esquinita), R3 en curso", () => {
    const out = head([call(1, "red", "ssl"), call(2, "blue", "td", 7, 7)]);
    expect(out).toMatch(/<li class="rd rd--done rd--r" aria-label="Asalto 1: terminado; R1, más golpes: [^"]+" title="R1, más golpes: [^"]+">R1<\/li>/);
    expect(out).toMatch(/<li class="rd rd--done rd--b rd--tb" aria-label="Asalto 2: terminado; R2: 7 a 7; desempata 1 derribo de [^"]+"/);
    expect(out).toMatch(/<li class="rd rd--live" aria-label="Asalto 3: en curso">R3<\/li>/);
    const legend = block(out, "rd-l");
    // Review 8-dic (Codex, finding 6): the R2 was not «más golpes» (7 a 7): apart, and whose in the note
    expect(text(legend)).toMatch(/^Asaltos con más golpes: \S+ 1 · \S+ 0 · 1 desempatado R2: 7 a 7, desempata 1 derribo de \S+ · no es la tarjeta de los jueces$/);
    expect(legend).toContain('<b class="rd-l__r">');
    expect(legend).toContain('<b class="rd-l__b">');
  });

  // Review 8-dic (Codex, finding 6): and it is said «terminado», never «en curso».
  it("en el descanso, el asalto que acaba de cerrarse (aún el periodo de ESPN) también se pinta, y está terminado", () => {
    const out = head([call(1, "red", "ssl"), call(2, "red", "ssl"), call(3, "blue", "ssl", 4, 9)], 3);
    expect(out).toMatch(/<li class="rd rd--done rd--b" aria-label="Asalto 3: terminado; R3, más golpes: [^"]+"/);
    expect(out).not.toContain("en curso");
  });

  it("un desempate pendiente (falta el dato): sin color, no «igualado», y la línea lo cuenta aparte", () => {
    const pending = { ...call(1, null, null, 6, 6), red: { ssl: 6, td: null, ctrl: 0 }, pending: "td" as const };
    const out = head([pending], 2);
    expect(out).toMatch(/<li class="rd rd--done" aria-label="Asalto 1: terminado; R1: 6 a 6; sin datos de derribos para desempatar"/);
    expect(text(block(out, "rd-l"))).toContain("· 1 sin desempatar");
    expect(text(block(out, "rd-l"))).not.toContain("igualado");
  });

  it("un asalto igualado: sin color y lo dice", () => {
    const out = head([call(1, null, null, 6, 6)], 2);
    expect(out).toMatch(/<li class="rd rd--done rd--even" aria-label="Asalto 1: terminado; R1: 6 a 6; igualado en golpes, derribos y control"/);
    expect(text(block(out, "rd-l"))).toContain("· 1 igualado");
  });

  it("con el R1 en marcha (ninguno cerrado): la línea de debajo está reservada y oculta (P0-4)", () => {
    const out = head([], 1);
    expect(out).toContain('<p class="rd-l rd-l--hold" aria-hidden="true">');
    expect(out).not.toMatch(/rd--r|rd--b"/);
  });

  it("sin `rounds` (null): las pastillas de siempre, byte a byte", () => {
    const { rows, focus } = onAir();
    const before = renderToStaticMarkup(createElement(LiveHead, { view: view("combate", focus, rows), event: EVENT, now: NOW, period: 3 }));
    expect(head(null)).toBe(before);
    expect(before).not.toContain("rd-l");
  });

  it("nunca dice «ganó» ni «asalto para»", () => {
    expect(text(head([call(1, "red", "ssl"), call(2, "blue", "td", 7, 7)]))).not.toMatch(/gan[óo] el asalto|asalto para/i);
  });
});
