import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

import type { FightCompetitor, FightDetail, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// The home hero rendered for real (s22, tanda 5, final/v2/portada.html §1),
// with fixed data. The search box and the live button are client islands that
// need the router and /api/live/now: here they are stubs, the e2e drive them.
//   · una-protagonista: ONE face-off, ONE red button «Predecir <estelar>».
//   · hero-oscuro: always on air and `.dark`, also with the light theme.
//   · cuenta-atras: to the prelims with the REAL time of the data; without a
//     time, or without an event, there is no countdown.

vi.mock("@/components/search-hero", () => ({ SearchHero: () => createElement("form", { "data-stub": "search" }) }));
vi.mock("@/components/live/live-cta-button", () => ({ LiveCtaButton: () => null }));

const { HomeHero } = await import("@/components/home/home-hero");

const heroFighter = (id: number | null, name: string, rank: number | null): NextEventHeroFighter => ({
  id,
  name,
  nickname: null,
  headshotUrl: null,
  nationality: null,
  wins: 20,
  losses: 4,
  draws: 0,
  rank,
  heightCm: null,
  reachCm: null,
  stance: null,
  birthDate: null,
  fullBodyUrl: null,
  standingBodyUrl: null,
});

const competitor = (id: number | null, name: string): FightCompetitor => ({
  id,
  name,
  nickname: null,
  headshotUrl: null,
  nationality: null,
  stance: null,
  heightCm: 190,
  reachCm: 200,
  wins: 20,
  losses: 4,
  draws: 0,
});

// The 1105 as the base has it: prelims 15:00Z (16:00 in Spain), main 18:00Z.
const event = (over: Partial<NextEventHero> = {}): NextEventHero => ({
  id: 1105,
  name: "UFC Fight Night: Rojo vs. Azul",
  eventDate: "2026-12-05",
  startTime: "2026-12-05 18:00:00+00",
  prelimsTime: "2026-12-05 15:00:00+00",
  earlyPrelimsTime: null,
  location: "The Venue, Riyadh, Saudi Arabia",
  imageUrl: null,
  broadcast: null,
  liveVideoId: null,
  liveVideoTitle: null,
  mainEvent: { fightId: 77, weightClass: "Middleweight", red: heroFighter(1, "Israel Adesanya", 9), blue: heroFighter(2, "Shara Magomedov", 14) },
  ...over,
});

const fight = (over: Partial<FightDetail> = {}): FightDetail => ({
  id: 77,
  eventId: 1105,
  eventName: "UFC Fight Night: Rojo vs. Azul",
  eventDate: "2026-12-05",
  location: "The Venue, Riyadh, Saudi Arabia",
  weightClass: "Middleweight",
  scheduledRounds: 5,
  method: null,
  endRound: null,
  endTime: null,
  referee: null,
  winnerId: null,
  status: null,
  videoUrl: null,
  oddsRed: 1.601,
  oddsBlue: 2.37,
  red: competitor(1, "Israel Adesanya"),
  blue: competitor(2, "Shara Magomedov"),
  redStats: null,
  blueStats: null,
  scorecards: [],
  ...over,
});

const render = (props: Parameters<typeof HomeHero>[0]) => renderToStaticMarkup(createElement(HomeHero, props));
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;

describe("HomeHero", () => {
  it("una-protagonista: one face-off with both corners and ONE red button, the main event loaded", () => {
    const html = render({ event: event(), fight: fight(), coMain: null });
    expect(count(html, /data-face-off="/g)).toBe(1);
    expect(html).toContain('data-face-off="home-hero"');
    expect(count(html, /data-face-off-corner="/g)).toBe(2);
    expect(count(html, /btn--go/g)).toBe(1);
    expect(html).toMatch(/href="\/enfrentamiento\?red=1&amp;blue=2"[^>]*>Predecir Adesanya vs Magomedov/);
    expect(html).toContain("Ver la cartelera del sábado");
    expect(count(html, /<h1/g)).toBe(1);
    // the ranks in the plates, the old «PRÓXIMO EVENTO» card is gone
    expect(html).toContain("· #9");
    expect(html).not.toContain("PRÓXIMO EVENTO");
  });

  it("hero-oscuro: on air and .dark whatever the theme, over the arena (.cara--portada)", () => {
    const html = render({ event: event(), fight: fight(), coMain: null });
    expect(html).toMatch(/<section class="cara cara--portada air dark"/);
    const solo = render({ event: null, fight: null, coMain: null });
    expect(solo).toMatch(/<section class="cara cara--portada cara--solo air dark"/);
  });

  it("cuenta-atras: to the prelims of the data; 1.12 the date links to /ufc-hoy", () => {
    const html = render({ event: event(), fight: fight(), coMain: null });
    expect(count(html, /role="timer"/g)).toBe(1);
    // SSR formats in UTC (the client re-labels it in the visitor's zone).
    expect(html).toContain('aria-label="Cuenta atrás hasta las preliminares del sábado 5 de diciembre a las 15:00"');
    expect(html).toMatch(/<a class="hh__when" href="\/ufc-hoy"><span class="sr">Horarios en España: <\/span>/);
    expect(html).toContain("Favorito de las casas");
  });

  it("cuenta-atras: without a real time, or without an event, no countdown", () => {
    const noTime = render({
      event: event({ startTime: null, prelimsTime: null, earlyPrelimsTime: null }),
      fight: fight(),
      coMain: null,
    });
    expect(noTime).not.toContain('role="timer"');
    const none = render({ event: null, fight: null, coMain: null });
    expect(none).not.toContain('role="timer"');
    expect(none).not.toContain("Próxima velada");
    // and the red button still predicts, empty
    expect(none).toMatch(/href="\/enfrentamiento"[^>]*>Predecir una pelea/);
  });

  it("a rival still to be named: no face-off, «Predecir una pelea», the panel stays", () => {
    const html = render({
      event: event({ mainEvent: { fightId: 77, weightClass: null, red: heroFighter(1, "Israel Adesanya", 9), blue: heroFighter(null, "TBD", null) } }),
      fight: fight({ blue: competitor(null, "TBD") }),
      coMain: null,
    });
    expect(html).toContain('data-face-off="home-hero-solo"');
    expect(html).toContain("Predecir una pelea");
    expect(html).toContain("Próxima velada");
  });
});
