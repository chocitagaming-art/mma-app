import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { FighterHistoryItem, FighterUpcomingBout } from "@/lib/types";

import type { FichaDetail } from "./comun";
import { CabeceraSection } from "./cabecera";
import { recordLabels } from "./comun";

// d-7 «A + C» (T1, Op-AC-foco-y-esquinas §1): the header's streak opens with
// the «banda foco» (FocoCifra): a flat plate with a 5 px rule on the left and
// ONE protagonist figure. It stays the page's one .num-xl, the direct child of
// h2.titular.racha-t (D1: entonacion.spec.ts:161, jaula-contraste.spec.ts:172
// and ficha-retransmision.spec.ts:88 are not touched). The squares stay grey.
// D2: a losing streak keeps the colour it has today (the key red) and only
// gains the frame. «Sin racha activa» is a band with no figure.

// The client pieces that need the app router or the browser are not what this
// checks: drawn as nothing.
vi.mock("@/components/broadcast/back-link", () => ({ BackLink: () => null }));
vi.mock("@/components/favorites/favorite-toggle", () => ({ FavoriteToggle: () => null }));
vi.mock("@/components/fighter/fighter-social-links", () => ({ FighterSocialLinks: () => null }));

let nextId = 1;
const fight = (result: FighterHistoryItem["result"], opponentName: string, eventDate: string): FighterHistoryItem => ({
  fightId: nextId++,
  eventId: 1,
  eventName: "UFC 326",
  eventDate,
  opponentId: null,
  opponentName,
  result,
  method: result === "draw" ? "Decision - Split" : "KO/TKO",
  endRound: 3,
  endTime: "5:00",
  weightClass: "Lightweight",
  videoUrl: null,
  origin: "ufc",
});

function detail(history: FighterHistoryItem[]): FichaDetail {
  return {
    fighter: {
      id: 6493,
      name: "Charles Oliveira",
      nickname: "Do Bronxs",
      nationality: "Brazil",
      stance: "Orthodox",
      wins: 37,
      losses: 11,
      draws: 0,
      heightCm: 178,
      reachCm: 188,
      legReachCm: null,
      weightGrams: 70300,
      birthDate: null,
      birthPlace: null,
      trainsAt: null,
      octagonDebut: null,
      headshotUrl: null,
      fullBodyUrl: null,
      standingBodyUrl: null,
    },
    history,
    espnHistory: [],
    ufcRecord: { wins: 25, losses: 11, draws: 0 },
    latestWeightClass: "Lightweight",
    homonymWeightClass: null,
    ranking: null,
    socialProfiles: [],
  } as unknown as FichaDetail;
}

const render = (history: FighterHistoryItem[]) =>
  renderToStaticMarkup(
    createElement(CabeceraSection, { detail: detail(history), fullHistory: history, upcomingBouts: [] }),
  );

/** The .fh__side column, where the band lives. */
const side = (html: string) => html.slice(html.indexOf('class="fh__side"'));

describe("cabecera: la racha es la banda foco", () => {
  it("2 victorias seguidas: una banda key, la cifra XL roja hija directa del h2.racha-t", () => {
    const html = side(
      render([
        fight("win", "Max Holloway", "2026-03-07"),
        fight("win", "Mateusz Gamrot", "2025-10-11"),
        fight("loss", "Ilia Topuria", "2025-06-28"),
      ]),
    );
    expect(html.match(/class="foco-cifra /g)).toHaveLength(1);
    expect(html).toMatch(
      /^class="fh__side"><div class="foco-cifra foco-cifra--key"><h2 class="titular foco-cifra__t racha-t" aria-label="2 victorias seguidas"><b class="num num-xl">2<\/b><span class="foco-cifra__txt">victorias seguidas<\/span><\/h2><\/div><ol class="racha"/,
    );
    // the squares stay grey: the system's ResultMark, no red class
    expect(html).toContain('<span class="res res--v"');
    expect(html).not.toMatch(/racha__sq[^>]*>[^<]*<span class="res res--v [^"]*"/);
  });

  it("D2: una racha de derrotas lleva la misma banda key (el rojo de hoy), solo gana el marco", () => {
    const html = side(
      render([
        fight("loss", "Ilia Topuria", "2025-06-28"),
        fight("loss", "Islam Makhachev", "2022-10-22"),
        fight("win", "Justin Gaethje", "2022-05-07"),
      ]),
    );
    expect(html).toMatch(
      /^class="fh__side"><div class="foco-cifra foco-cifra--key"><h2 class="titular foco-cifra__t racha-t" aria-label="2 derrotas seguidas"><b class="num num-xl">2<\/b>/,
    );
    expect(html).not.toContain("t-blue");
    expect(html).not.toContain("t-plain");
  });

  it("sin racha activa (la última fue un empate): la banda sale sin cifra, con su texto", () => {
    const html = side(
      render([fight("draw", "Rafael Fiziev", "2025-01-01"), fight("win", "Mateusz Gamrot", "2024-10-11")]),
    );
    expect(html).toMatch(
      /^class="fh__side"><div class="foco-cifra foco-cifra--plain"><h2 class="titular foco-cifra__t racha-t racha-t--none"><span class="foco-cifra__txt">Sin racha activa<\/span><\/h2><\/div>/,
    );
    expect(html).not.toContain("num-xl");
  });

  it("debutante sin peleas en la UFC: la banda sin cifra dentro del estado vacío", () => {
    const html = side(render([]));
    expect(html).toMatch(
      /^class="fh__side"><div class="fh__empty" data-testid="fighter-debutant"><div class="foco-cifra foco-cifra--plain"><h2 class="titular foco-cifra__t racha-t racha-t--none"><span class="foco-cifra__txt">Aún sin peleas en la UFC<\/span><\/h2><\/div>/,
    );
    expect(html).not.toContain("<b ");
  });
});

// The owner's choice, 13-dic: option B. The rival's face on his blue plate, the
// result's mark on the plate's corner, «Última pelea» over the name.
describe("cabecera: «Última pelea»", () => {
  const box = (over: Partial<FighterHistoryItem> = {}) => {
    const html = side(render([{ ...fight("win", "Max Holloway", "2026-03-07"), opponentNationality: "United States", ...over }]));
    return html.slice(html.indexOf('data-testid="last-fight"'));
  };

  it("the rival's plate is the blue corner's, with the mark beside it (never inside the hidden plate)", () => {
    const html = box();
    expect(html).toMatch(/<div class="lastf__face"><span class="pf pf--blue [^"]*lastf__pf[^"]*" aria-hidden="true">/);
    expect(html).toMatch(/<\/span><span class="res res--v" role="img" aria-label="Victoria">V<\/span><\/div><div class="lastf__who"><p class="lbl lastf__k">Última pelea<\/p><b/);
  });

  it.each([
    ["loss", "res res--d", "Derrota", "D"],
    ["draw", "res res--n", "Empate", "E"],
    ["nc", "res res--n", "Sin resultado", "NC"],
  ] as const)("%s: the mark says it to a screen reader too", (result, cls, label, letter) => {
    expect(box({ result })).toContain(`<span class="${cls}" role="img" aria-label="${label}">${letter}</span>`);
  });

  it("the round and its minute are joined by a no-break space", () => {
    expect(box()).toContain("<span>Victoria</span><span>KO/TKO</span><span>R3\u00a05:00</span>");
  });

  it("a no contest is not said twice, and a missing method leaves no dash", () => {
    expect(box({ result: "nc", method: "CNC" })).toContain('<span class="lastf__bits"><span>Sin resultado</span><span>R3\u00a05:00</span></span>');
    expect(box({ method: null, endRound: null, endTime: null })).toContain('<span class="lastf__bits"><span>Victoria</span></span>');
  });

  it("a long surname narrows its letters (data-long, --n); a short one does not", () => {
    expect(box({ opponentName: "Zabit Magomedsharipov" })).toContain('<b data-long="" style="--n:15">');
    expect(box()).toContain('<b style="--n:8">');
  });

  it("with no country and no photo: the silhouette on the plate and the result first", () => {
    const html = box({ opponentNationality: null, opponentHeadshotUrl: null });
    expect(html).toContain("Silueta de Max Holloway");
    expect(html).toMatch(/<\/b><span><span class="lastf__res">/);
  });
});

describe("cabecera: one UFC bout, a no contest", () => {
  it("never says «Sin peleas en la UFC»", () => {
    const history = [fight("nc", "Max Holloway", "2026-03-07")];
    const base = detail(history);
    const html = renderToStaticMarkup(
      createElement(CabeceraSection, {
        detail: { ...base, ufcRecord: { wins: 0, losses: 0, draws: 0 } },
        fullHistory: history,
        upcomingBouts: [],
      }),
    );
    expect(html).not.toContain("Sin peleas en la UFC");
    expect(html).toContain("En la UFC <b>0-0-0 (1 sin resultado)</b> · 1 pelea registrada");
  });

  it("a no contest outside the UFC does not count, and a normal record reads as always", () => {
    const none = { wins: 0, losses: 0, draws: 0 };
    const espn = { ...fight("nc", "Max Holloway", "2026-03-07"), origin: "espn" as const };
    expect(recordLabels(none, [espn]).ufcFights).toBe(0);
    const some = recordLabels({ wins: 3, losses: 1, draws: 0 }, [fight("nc", "Max Holloway", "2026-03-07")]);
    expect(some).toMatchObject({ ufcFights: 5, ufcRecordLabel: "3-1-0" });
  });
});

// [cartel] option C (owner, 13-dic): the next rival as a poster.
describe("cabecera: «Próximo combate» en cartel", () => {
  const next = (over: Partial<FighterUpcomingBout> = {}): string => {
    const bout = {
      fightId: 1, eventId: 1104, eventName: "UFC Fight Night: Rodriguez vs. Garcia", eventDate: "2027-01-16",
      opponentId: 7032, opponentName: "Yair Rodriguez", opponentHeadshotUrl: null,
      opponentWins: 21, opponentLosses: 6, opponentDraws: 0, corner: "blue", eventTier: null, ...over,
    } as FighterUpcomingBout;
    const html = renderToStaticMarkup(
      createElement(CabeceraSection, { detail: detail([]), fullHistory: [], upcomingBouts: [bout] }),
    );
    return html.slice(html.indexOf('<a class="nx'), html.indexOf('<dl class="ttape"'));
  };

  it("el campo lleva el color de la esquina del RIVAL, no la del dueño de la ficha", () => {
    expect(next({ corner: "blue" })).toContain('class="afiche afiche--red"');
    expect(next({ corner: "red" })).toContain('class="afiche afiche--blue"');
  });

  it("las palabras: placa, rival, fecha, evento y «Cara a cara»", () => {
    const words = next().replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    expect(words).toBe("Próximo combate vs. Yair Rodriguez 16 ene 2027 UFC Fight Night: Rodriguez vs. Garcia Cara a cara");
  });

  it("[fecha-velada] la fecha, la noche en España que trae la consulta", () => {
    expect(next({ when: "Noche del sáb 16 al dom 17 ene · 02:00" })).toContain('<span class="nx__d">Noche del sáb 16 al dom 17 ene · 02:00</span>');
  });

  it("sin rival conocido no hay cartel (ni silueta de nadie)", () => {
    const html = next({ opponentId: null, opponentName: null });
    expect(html).toContain("vs. oponente por confirmar");
    expect(html).toContain("Ver el combate");
    expect(html).not.toContain("Cara a cara");
    expect(html).not.toContain("afiche");
    expect(html).not.toContain("<img");
  });

  it("un apellido largo estrecha su letra", () => {
    expect(next({ opponentName: "Zabit Magomedsharipov" })).toContain('data-long="" style="--n:15"');
    expect(next()).not.toContain("data-long");
  });
});

// luch-10: what the base does not know is not announced («Nacionalidad no
// disponible», «Altura —»): the plate or the row is simply not there.
describe("cabecera: the missing data is left out", () => {
  const page = (over: Record<string, unknown>, extra: { history?: FighterHistoryItem[]; inHallOfFame?: boolean } = {}) => {
    const base = detail(extra.history ?? []);
    return renderToStaticMarkup(
      createElement(CabeceraSection, {
        detail: { ...base, ...(over.latestWeightClass === null ? { latestWeightClass: null } : {}), fighter: { ...base.fighter, ...over } },
        fullHistory: extra.history ?? [],
        upcomingBouts: [],
        inHallOfFame: extra.inHallOfFame,
      }),
    );
  };
  const rows = (html: string) => [...html.matchAll(/<dt class="lbl">([^<]+)<\/dt>/g)].map((m) => m[1]);

  it("with the data: the three plates and the rows", () => {
    const html = page({});
    expect(html).toContain("Brasil");
    expect(html).toMatch(/Guardia ortodoxa/);
    expect(rows(html)).toEqual(["Altura", "Alcance", "Peso"]);
  });

  it("🔴 without it: no plate, no row, no dash", () => {
    const html = page({ nationality: null, stance: null, heightCm: null, reachCm: null, birthPlace: null });
    expect(html).not.toMatch(/no disponible|desconocida|—/);
    expect(html).not.toContain('class="pais');
    expect(rows(html)).toEqual(["Peso"]);
  });

  it("🔴 with no row at all there is no empty strip", () => {
    expect(page({ heightCm: null, reachCm: null, weightGrams: null })).not.toContain("ttape");
  });

  it("🔴 a retired Hall of Famer's last division is closed; anyone else's stays open", () => {
    const history = [fight("loss", "Rich Franklin", "2010-06-12"), fight("win", "Kevin Randleman", "2001-05-04")].map((f, i) => ({
      ...f,
      weightClass: i === 0 ? "Light Heavyweight Bout" : "Middleweight Bout",
    }));
    expect(page({}, { history, inHallOfFame: true })).toContain("Semipesado 2010<");
    expect(page({}, { history })).toContain("Semipesado 2010-<");
  });
});
