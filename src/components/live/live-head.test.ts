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
import { LiveHead, LiveTicker, liveRounds, liveTickerData } from "@/components/live/live-head";
import { cardPick, favoriteTally } from "@/lib/event-card";
import { boutOutcome } from "@/lib/fight-result";
import type { LivePageState, LiveRow, LiveView } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// THE HEADER OF /en-vivo (tanda 6b, piece B8; final/v2/directo.html, `.ev` and
// `.st`): the event (h1, date, slots, venue; never a pay platform: D4), its side
// («N de M resueltos», «Favorito X de N», the plate), and the state line (plates,
// «Combate N de M», the REAL rounds R1-R3/R5, ESPN's clock or state, and the
// freshness line of AutoRefresh). Plus the live ticker, with no Shorts (D7).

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

  it("side: no «Favorito» with nothing to count; «Hoy» before it starts; «Finalizado» at the end", () => {
    const fresh = [row(bout(12)), row(bout(1))];
    const pre = text(block(html(view("previa", fresh[0], fresh)), "ev__side"));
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
    expect(st).toContain("Asalto 3 · reloj de ESPN");
    expect(st).toContain("2:41");
    expect(st).toContain("en la última pasada");
    expect(rounds(m).map((r) => r.cls)).toEqual(["done", "done", "live"]);
  });

  it("sellando: «Final» + «Sellando resultado», «ESPN da el combate por terminado»", () => {
    const rows = nightRows({ onAir: { state: "sealing", confirmed: false, clock: null } });
    const st = text(block(html(view("sellando", rows[6], rows), { period: 3 }), "st"));
    expect(st).toContain("Final");
    expect(st).toContain("Sellando resultado");
    expect(st).toContain("ESPN da el combate por terminado");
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

  it("P0-4 on the phone: the text under the plates and ESPN's label get rows of their own, one line each", () => {
    const css = readFileSync(fileURLToPath(new URL("../../app/en-vivo/directo-cabecera.css", import.meta.url)), "utf8");
    const phone = css.slice(css.indexOf("@media (max-width: 900px)"));
    expect(phone).toMatch(/\.dir \.st__t\s*\{[^}]*flex-basis:\s*100%/);
    expect(phone).toMatch(/\.dir \.espn\s*\{[^}]*display:\s*contents/);
    expect(phone).toMatch(/\.dir \.espn \.lbl\s*\{[^}]*grid-area:\s*lb[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);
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
    expect(text(fresh)).toContain("la tele va 1-2 min por delante");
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

describe("LiveTicker: the ticker, live and without Shorts (D7)", () => {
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
    // Only a no contest so far (no winner line): the band stays as well.
    const nc = [row(bout(12, { method: "CNC" }), { state: "finished" }), ...rows.slice(1)];
    expect(liveTickerData(view("resultado", nc[0], nc), EVENT, NOW)?.items).toEqual(expected);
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
