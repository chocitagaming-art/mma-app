import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { FighterHistoryItem } from "@/lib/types";

import type { FichaDetail } from "./comun";
import { CabeceraSection } from "./cabecera";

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
