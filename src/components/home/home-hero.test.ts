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
    // v-3 (owner, 9-dic): the h1 says what the site is, read as one sentence.
    const h1 = html.match(/<h1[^>]*>[\s\S]*?<\/h1>/)?.[0] ?? "";
    expect(h1.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()).toBe(
      "Estadísticas y predicciones de cada combate de la UFC",
    );
    expect(html).not.toContain("Inteligencia");
    expect(h1, "no line of the h1 may be hidden from screen readers").not.toMatch(/aria-hidden="true"/);
    // the ranks in the plates, the old «PRÓXIMO EVENTO» card is gone
    expect(html).toContain("· #9");
    expect(html).not.toContain("PRÓXIMO EVENTO");
  });

  // h-12 (owner's review, 2-dic-2026): the home's face-off drew no flag. Then
  // two per corner: one before the country (desktop) and one before the record
  // (under 901 px, where the country hid). banderas (the owner, 6-dic, lifts
  // r-6): ONE piece per corner, flag + country in Spanish, out of .l3__nk, at
  // every width and in every FaceOff; none for a fighter without a country.
  it("banderas: one flag + country per corner, before the record, at every width", () => {
    const html = render({
      event: event(),
      fight: fight({
        red: { ...competitor(1, "Israel Adesanya"), nationality: "Nigeria" },
        blue: { ...competitor(2, "Shara Magomedov"), nationality: "Russia" },
      }),
      coMain: null,
    });
    expect(count(html, /src="https:\/\/flagcdn\.com\/ng\.svg"/g)).toBe(1);
    expect(count(html, /src="https:\/\/flagcdn\.com\/ru\.svg"/g)).toBe(1);
    expect(html).not.toContain("cara__flag--m");
    // the piece opens the data plate (e-apodo, 7-dic: the nickname moved to the name's plate), and
    // sits before the record
    expect(html).toMatch(
      /<p class="l3__sub"><span class="l3__pais"><span class="pais"><img class="pais__b" src="https:\/\/flagcdn\.com\/ng\.svg"[^>]*\/><span class="pais__n">Nigeria<\/span><\/span><span class="l3__dot" aria-hidden="true"> · <\/span><\/span><b>/,
    );

    const unknown = render({ event: event(), fight: fight(), coMain: null });
    expect(unknown).not.toContain("flagcdn.com");
  });

  // BEFORE the corners took the standing photo (ufc.com's whole figure, 185×649):
  // small figures with room to spare on desktop, and a blurry crop at the waist.
  // NOW the maquette's portrait (final/v2/portada.html §1): ufc.com's
  // athlete_bio_full_body cut, head to waist at 460×700, when there is one.
  it("retrato-v2: the corners take the bio portrait (head to waist) over the standing figure", () => {
    const bio = "https://www.ufc.com/images/styles/athlete_bio_full_body/s3/2026-03/ADESANYA_ISRAEL_L_03-28.png";
    const standing = "https://www.ufc.com/images/styles/event_fight_card_upper_body_of_standing_athlete/s3/2026-03/ADESANYA_ISRAEL_L_03-28.png";
    const html = render({
      event: event(),
      fight: fight({ red: { ...competitor(1, "Israel Adesanya"), fullBodyUrl: bio, standingBodyUrl: standing, standingBodyUrlL: standing } }),
      coMain: null,
    });
    expect(html).toContain(`src="${bio}"`);
    expect(html).not.toContain(`src="${standing}"`);
    expect(html).toContain('data-photo-kind="bio"');
    // without a bio cut, the standing figure as before
    const onlyStanding = render({
      event: event(),
      fight: fight({ red: { ...competitor(1, "Israel Adesanya"), fullBodyUrl: null, standingBodyUrlL: standing } }),
      coMain: null,
    });
    expect(onlyStanding).toContain(`src="${standing}"`);
  });

  // lcp-portada: the LCP is the arena, a CSS background the browser finds late.
  // BEFORE nothing preloaded it and the «high» went to the two fighters' photos.
  it("lcp-portada: the arena preloaded with high priority, per width; the photos eager but not «high»", () => {
    for (const html of [render({ event: event(), fight: fight(), coMain: null }), render({ event: null, fight: null, coMain: null })]) {
      expect(html).toMatch(/<link rel="preload" as="image" href="\/hero\/arena-movil\.v1\.webp" media="\(max-width: 640px\)" fetchPriority="high"\/>/);
      expect(html).toMatch(/<link rel="preload" as="image" href="\/hero\/arena\.v1\.webp" media="\(min-width: 641px\)" fetchPriority="high"\/>/);
    }
    const html = render({ event: event(), fight: fight(), coMain: null });
    expect(html).not.toMatch(/<img[^>]*fetchPriority="high"[^>]*data-testid="face-off-photo"/);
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

  // BEFORE: «5 dic 2026 · UFC Fight Night · The Venue, Riyadh, Saudi Arabia»,
  // two lines at 1024 and 1440, and the link carried only the date. NOW the
  // maquette's «Sáb 5 dic · … · The Venue, Riad», with the first segment's time
  // inside the link to /ufc-hoy.
  it("panel-fecha: «Sáb 5 dic · 16:00» inside the link and the short venue", () => {
    const html = render({ event: event(), fight: fight(), coMain: null });
    // The space before «·» is a NO-BREAK one: the link is a flex box (32 px
    // target) and flex drops a leading ordinary space of its text run, which
    // read «SÁB 5 DIC· 16:00» (Chromium and WebKit, 390 and 1440).
    expect(html).toMatch(/<a class="hh__when" href="\/ufc-hoy"><span class="sr">Horarios en España: <\/span><b>Sáb 5 dic<\/b> · 16:00<\/a>/);
    expect(html).toContain(" · The Venue, Riad");
    expect(html).not.toContain("Saudi Arabia");
  });

  // «Ver en directo» comes after mounting (/api/live/now). Within 24 h of the
  // card, or during it, its row is kept from the server: it no longer pushes
  // the corners and the panel down when it arrives (CLS).
  it("directo-sin-salto: the live button's row is reserved only near the card", () => {
    const near = render({ event: event(), fight: fight(), coMain: null, now: new Date("2026-12-05T10:00:00Z") });
    expect(near).toMatch(/<div class="hh__live" data-reserve="true">/);
    const far = render({ event: event(), fight: fight(), coMain: null, now: new Date("2026-11-29T10:00:00Z") });
    expect(far).toMatch(/<div class="hh__live" data-reserve="false">/);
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

  // BEFORE: a rival still to be named dropped the face-off («home-hero-solo»)
  // and with it the known fighter's corner. NOW the face-off stays, with the
  // empty corner «Por confirmar» (as the fight page, 6.15) and no tape.
  it("a rival still to be named: the face-off with an empty «Por confirmar» corner, «Predecir una pelea»", () => {
    const html = render({
      event: event({ mainEvent: { fightId: 77, weightClass: null, red: heroFighter(1, "Israel Adesanya", 9), blue: heroFighter(null, "TBD", null) } }),
      fight: fight({ blue: competitor(null, "TBD") }),
      coMain: null,
    });
    expect(html).toContain('data-face-off="home-hero"');
    expect(count(html, /data-face-off-corner="/g)).toBe(2);
    expect(html).toMatch(/href="\/fighters\/1"[^>]*>Israel Adesanya</);
    expect(html).toMatch(/data-testid="face-off-name">Por confirmar</);
    expect(html).not.toContain(">TBD<");
    // no country on either side (banderas: a fighter without one shows only his record), and no market against «TBD»
    expect(html).not.toContain("País desconocido");
    expect(html).not.toContain('class="pais"');
    expect(html).not.toContain("Favorito de las casas");
    expect(html).not.toContain("ctape");
    expect(html).toContain("Predecir una pelea");
    expect(html).toContain("Próxima velada");
  });

  it("both rivals still to be named: no face-off, the panel stays", () => {
    const html = render({
      event: event({ mainEvent: { fightId: 77, weightClass: null, red: heroFighter(null, "TBD", null), blue: heroFighter(null, "TBD", null) } }),
      fight: fight({ red: competitor(null, "TBD"), blue: competitor(null, "TBD") }),
      coMain: null,
    });
    expect(html).toContain('data-face-off="home-hero-solo"');
    expect(html).toContain("Próxima velada");
  });
});
