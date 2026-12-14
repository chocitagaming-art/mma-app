import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { cardShortName, EventMainFaceOff, FightPageFaceOff, NextBoutFaceOff } from "@/components/fight/fight-face-off";
import { FightPredictionProvider } from "@/components/market-model-comparison";
import type { LiveFightStats } from "@/lib/live-stats";
import type { FightCompetitor, FightDetail } from "@/lib/types";

// BackLink (r-2, 30-nov-2026) calls useRouter: outside the App Router it needs this stub.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));


// The fighter page's next bout in the one face-off (s22, tanda 4). Against
// final/ficha.html §2, on 29-nov the panel lacked «Favorito de las casas» (the
// bar of the odds, already in FightDetail) and the plates lacked the rank
// («Esquina roja · #9»): FaceOffFighter.rank existed and nobody filled it.

function corner(id: number, name: string): FightCompetitor {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    stance: "Orthodox",
    heightCm: 190,
    reachCm: 200,
    wins: 20,
    losses: 5,
    draws: 0,
  };
}

function fight(extra: Partial<FightDetail> = {}): FightDetail {
  return {
    id: 21245,
    eventId: 900,
    eventName: "UFC Fight Night",
    eventDate: "2026-12-05",
    location: "Riad",
    weightClass: "Middleweight",
    scheduledRounds: 5,
    method: null,
    endRound: null,
    endTime: null,
    referee: null,
    winnerId: null,
    status: null,
    videoUrl: null,
    oddsRed: null,
    oddsBlue: null,
    red: corner(1, "Israel Adesanya"),
    blue: corner(2, "Shara Magomedov"),
    redStats: null,
    blueStats: null,
    scorecards: [],
    ...extra,
  };
}

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("NextBoutFaceOff (ficha)", () => {
  it("[fecha-velada] a card after midnight in Spain names its two days, here and on /fights/[id]; a fought one keeps its date", () => {
    const vegas = { eventDate: "2027-01-16", startTime: "2027-01-17 01:00:00+00", prelimsTime: null, earlyPrelimsTime: null };
    const night = "Noche del sáb 16 al dom 17 ene";
    expect(texto(renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(vegas), count: 1, fighterId: 1 })))).toContain(night);
    expect(texto(renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight(vegas) })))).toContain(`${night} · 02:00`);
    const fought = texto(renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ ...vegas, winnerId: 1, method: "KO/TKO" }) })));
    expect(fought).toContain("16 ene 2027");
    expect(fought).not.toContain("Noche del");
  });

  // d-7 «A + C» (T2): «Favorito de las casas» is the section's banda foco
  // (CasasFoco): HIS percentage is the protagonist figure, in his corner's
  // colour, and the bar is red filled against blue hatched. Until d-7 it was
  // the shared CasasPred (both corners in solid colour, no figure).
  it("with odds, the panel has «Favorito de las casas» as its banda foco, red left and blue right, adding up to 100 %", () => {
    // 1.62 / 2.35 → 59 % / 41 % without the bookmaker's margin.
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }), count: 1, fighterId: 1 }),
    );
    expect(html).toMatch(/class="cfoco"[^>]*data-own="red"/);
    expect(html).toContain('class="foco-cifra ');
    expect(texto(html)).toContain("Favorito de las casas");
    expect(html).toMatch(/<b class="num num-foco">59 %<\/b>/);
    expect(html).toMatch(/class="cfoco__r"[^>]*--w:59%/);
    expect(html).toMatch(/class="cfoco__b hb"[^>]*--w:41%/);
    // the figures are text, read once: the bar is drawing (aria-hidden), no label repeating them
    expect(html).toMatch(/<div class="cfoco__bar" aria-hidden="true">/);
    expect(html).not.toContain("Las casas de apuestas dan a Israel Adesanya");
    // `rotulo-casas`: a bar from odds never calls itself the model's.
    expect(texto(html)).not.toContain("Predicción del modelo");
    // The shared bar of the other pages is not drawn here any more.
    expect(html).not.toContain('class="pred__bar"');
  });

  it("D3: on the blue corner's page his figure is his, in blue, and the corners stay where they are", () => {
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }), count: 1, fighterId: 2 }),
    );
    expect(html).toMatch(/class="cfoco"[^>]*data-own="blue"/);
    expect(html).toMatch(/<b class="num num-foco t-blue">41 %<\/b>/);
    // the red corner is still Adesanya, on the left; the bar still starts red
    expect(html).toMatch(/data-face-off-corner="red"[\s\S]*Israel Adesanya[\s\S]*data-face-off-corner="blue"/);
    expect(html).toMatch(/class="cfoco__r"[^>]*--w:59%/);
  });

  it("without odds there is no bar and no figure: the band says the odds are not out yet", () => {
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1, fighterId: 1 }));
    expect(html).not.toContain('class="pred"');
    expect(html).not.toContain("cfoco__bar");
    expect(html).not.toMatch(/<b class="num num-foco/);
    expect(texto(html)).not.toContain("Favorito de las casas");
    expect(texto(html)).toContain("Las casas aún no dan cuotas");
  });

  it("the ficha's tape carries a bar under each measure (5 rows); the fight page's tape, none", () => {
    const full = (id: number, name: string, over: Partial<FightCompetitor>): FightCompetitor => ({
      ...corner(id, name),
      weightGrams: 70300,
      legReachCm: 104,
      birthDate: "1989-10-17",
      ...over,
    });
    const f = fight({ red: full(1, "Charles Oliveira", { heightCm: 178 }), blue: full(2, "Diego Lopes", { heightCm: 180 }) });
    const ficha = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: f, count: 1, fighterId: 1 }));
    expect(ficha.match(/class="cr"/g) ?? []).toHaveLength(5);
    expect(ficha).toMatch(/class="cr__l"><i style="--w:98\.9%"><\/i>/);
    expect(ficha).toMatch(/class="cr__r"><i class="hb" style="--w:100%"><\/i>/);
    const pelea = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: f }));
    expect(pelea).not.toContain('class="cr"');
  });

  it("the rank goes on each plate when there is one («Esquina roja · #9», «Esquina azul · C»)", () => {
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, { fight: fight(), count: 1, fighterId: 1, ranks: { red: "#9", blue: "C" } }),
    );
    expect(texto(html)).toContain("Esquina roja · #9");
    expect(texto(html)).toContain("Esquina azul · C");
    const sin = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1, fighterId: 1 }));
    expect(sin).not.toContain("l3__rk");
  });

  // e-apodo (the owner, 7-dic): «Do Bronxs» is about the NAME, so it goes on the name's plate,
  // under it; the data plate keeps only country and record.
  it("the nickname sits on the name's plate, not on the country's («Do Bronxs» under Charles Oliveira)", () => {
    const red = { ...corner(1, "Charles Oliveira"), nickname: "Do Bronxs", nationality: "Brazil" };
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight({ red }), count: 1, fighterId: 1 }));
    const nombre = html.match(/<p class="l3__name">[\s\S]*?<\/p>/)?.[0] ?? "";
    const datos = html.match(/<p class="l3__sub">[\s\S]*?<\/p>/)?.[0] ?? "";
    expect(texto(nombre)).toBe("Charles Oliveira «Do Bronxs»");
    expect(nombre).toContain('class="l3__nk"');
    expect(datos).not.toContain("Do Bronxs");
    expect(texto(datos)).toMatch(/^Brasil · 20-5-0$/);
  });

  // Review of 29-nov: on the fighter page the face-off starts ~1.900 px down at
  // 390, and its two <img> loaded eagerly, competing with the hero's LCP.
  it("its photos load lazily: it sits far below the first screen", () => {
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1, fighterId: 1 }));
    const fotos = html.match(/<img[^>]*data-testid="face-off-photo"[^>]*>/g) ?? [];
    expect(fotos).toHaveLength(2);
    for (const foto of fotos) expect(foto).toContain('loading="lazy"');
  });

  // final/ficha.html §2 and function 3.38: the panel has the countdown to the
  // first segment with a known time, and the times of the segments under it.
  it("with the event's times, the panel has the countdown (EventCountdown) and «Preliminares … · Estelar …»", () => {
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, {
        fight: fight({ prelimsTime: "2026-12-05 15:00:00+00", startTime: "2026-12-05 18:00:00+00" }),
        count: 1,
        fighterId: 1,
      }),
    );
    expect(html).toContain('class="clock"');
    expect(html).toMatch(/class="clock__row"[^>]*role="timer"/);
    expect(texto(html)).toMatch(/Preliminares \d{2}:\d{2} · Estelar \d{2}:\d{2}/);
  });

  // Review of 29-nov (final/ficha.html §2): the timer's name says what it
  // counts down to. It was «Cuenta atrás para el evento», which does not tell
  // the prelims from the main card. In SSR the hour is UTC (event-start-time).
  it("the timer's name says the segment it counts to, its day and its hour", () => {
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, {
        fight: fight({ prelimsTime: "2026-12-05 15:00:00+00", startTime: "2026-12-05 18:00:00+00" }),
        count: 1,
        fighterId: 1,
      }),
    );
    expect(html).toContain(
      'role="timer" aria-label="Cuenta atrás hasta las preliminares del sábado 5 de diciembre a las 15:00"',
    );
    const soloEstelar = renderToStaticMarkup(
      createElement(NextBoutFaceOff, { fight: fight({ startTime: "2026-12-06 03:00:00+00" }), count: 1, fighterId: 1 }),
    );
    expect(soloEstelar).toContain('aria-label="Cuenta atrás hasta el estelar del domingo 6 de diciembre a las 03:00"');
  });

  it("without any time there is no countdown (not even to midnight of the day)", () => {
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1, fighterId: 1 }));
    expect(html).not.toContain('class="clock"');
    expect(html).not.toContain('role="timer"');
  });
});

describe("FightPageFaceOff (pelea)", () => {
  it("its photos are NOT lazy: there the face-off is the first screen", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight() }));
    const fotos = html.match(/<img[^>]*data-testid="face-off-photo"[^>]*>/g) ?? [];
    expect(fotos).toHaveLength(2);
    for (const foto of fotos) expect(foto).not.toContain('loading="lazy"');
  });

  // WCAG 2.5.3: the accessible name contains the visible label. Until 29-nov
  // the button read «Buscar el combate en YouTube» and was named «Ver el combate …».
  it("the video button's accessible name starts with its visible text", () => {
    const html = renderToStaticMarkup(
      createElement(FightPageFaceOff, { fight: fight({ winnerId: 1, method: "KO/TKO", endRound: 1, endTime: "2:10" }) }),
    );
    const boton = /<a class="btn btn--go"[^>]*aria-label="([^"]*)"[^>]*>(.*?)<\/a>/.exec(html);
    expect(boton).not.toBeNull();
    const visible = texto(boton![2]);
    expect(visible).toBe("Buscar el combate en YouTube");
    expect(boton![1].startsWith(visible)).toBe(true);
  });

  // Function 6.1 (final/pelea.html §1, «Cartelera · UFC Doha»): the back link
  // names ITS card. Until 29-nov it read just «Cartelera», for every fight.
  it("the back link names its card: «Cartelera · UFC 306», and its accessible name contains it", () => {
    const html = renderToStaticMarkup(
      createElement(FightPageFaceOff, { fight: fight({ eventName: "UFC 306: Riyadh Season Noche UFC" }) }),
    );
    const back = /<a class="back"([^>]*)>(.*?)<\/a>/.exec(html);
    expect(back).not.toBeNull();
    expect(back![1]).toContain('href="/eventos/900"');
    expect(texto(back![2])).toBe("Cartelera · UFC 306");
    expect(back![1]).toContain('aria-label="Volver a Cartelera · UFC 306"');
  });

  // Review of 29-nov: cutting at the colon made every Fight Night (most cards)
  // «Cartelera · UFC Fight Night», which tells no card from another.
  it("cardShortName: the number of a numbered event, else its city in Spanish, else its headliners", () => {
    expect(cardShortName("UFC 306: Riyadh Season Noche UFC", "Sphere, Las Vegas, NV, United States")).toBe("UFC 306");
    expect(cardShortName("Polymarket UFC 334: Gane vs. Hokit", "Madison Square Garden, New York, NY, United States")).toBe(
      "UFC 334",
    );
    expect(cardShortName("UFC Fight Night: Adesanya vs. Magomedov", "The Venue, Riyadh, Saudi Arabia")).toBe("UFC Riad");
    expect(cardShortName("UFC Fight Night: Prochazka vs. Stirling", "ABHA Arena, Doha, Qatar")).toBe("UFC Doha");
    expect(cardShortName("Noche UFC: Silva vs. Delgado", "Desert Diamond Arena, Glendale, AZ, United States")).toBe(
      "UFC Glendale",
    );
    expect(cardShortName("Road To UFC: Maheshate vs. Flowers", null)).toBe("UFC · Maheshate vs Flowers");
    expect(cardShortName(null, "ABHA Arena, Doha, Qatar")).toBeNull();
  });

  // Review of 29-nov (2): every Fight Night at the Apex gave «Cartelera · UFC
  // Las Vegas» (seen on /fights/18659), and most cards are of that kind: the
  // same problem as «UFC Fight Night», somewhere else. Las Vegas carries the
  // short date; a numbered event or another city does not need it.
  it("cardShortName: a card in Las Vegas carries its short date («UFC Las Vegas · 14 jun»)", () => {
    const apex = "UFC APEX, Las Vegas, NV, United States";
    expect(cardShortName("UFC Fight Night: Usman vs. Buckley", apex, "2026-06-14")).toBe("UFC Las Vegas · 14 jun");
    expect(cardShortName("UFC Fight Night: Royval vs. Kape", apex, "2026-03-01")).toBe("UFC Las Vegas · 1 mar");
    expect(cardShortName("UFC Fight Night: Royval vs. Kape", apex, null)).toBe("UFC Las Vegas");
    expect(cardShortName("UFC 306: Riyadh Season Noche UFC", "Sphere, Las Vegas, NV, United States", "2024-09-14")).toBe(
      "UFC 306",
    );
    expect(cardShortName("UFC Fight Night: Prochazka vs. Stirling", "ABHA Arena, Doha, Qatar", "2026-06-14")).toBe("UFC Doha");
  });

  it("a Fight Night's back link names its city: «Cartelera · UFC Riad»", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight() }));
    expect(texto(/<a class="back"[^>]*>(.*?)<\/a>/.exec(html)![1])).toBe("Cartelera · UFC Riad");
  });

  it("an event name without a colon goes whole; without an event, back to «Eventos»", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ eventName: "UFC 300" }) }));
    expect(texto(html)).toContain("Cartelera · UFC 300");
    const sin = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ eventId: null }) }));
    const back = /<a class="back"([^>]*)>/.exec(sin);
    expect(back![1]).toContain('href="/eventos"');
    expect(back![1]).toContain('aria-label="Volver a Eventos"');
  });

  // «pelea-pasada», the upcoming half: «Predecir» stays at the top. Until
  // 29-nov, an upcoming bout WITHOUT odds had its «Predecir esta pelea con IA»
  // at the very bottom of the page, under the radar.
  it("upcoming without odds: «Predecir esta pelea» is the face-off's red button, towards /enfrentamiento (6.22)", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight() }));
    expect(html).toMatch(
      /<a class="btn btn--go" href="\/enfrentamiento\?red=1&amp;blue=2">Predecir esta pelea/,
    );
  });

  // Review of 7-dic (4): an upcoming bout WITHOUT odds today but with its
  // forecast frozen draws it in the band at the bottom (FrozenForecastBand); the
  // face-off sent the reader to compute another one with «Predecir esta pelea».
  it("upcoming without odds but with its frozen forecast: no «Predecir esta pelea», it points to the band below", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight(), frozenForecast: true }));
    const t = texto(html);
    expect(t).not.toContain("Predecir esta pelea");
    expect(t).toContain("guardada antes de la velada");
    expect(html).toMatch(/<a [^>]*href="#prediccion"/);
  });

  // Review of 29-nov (final/pelea.html «futura»: «Las cuotas y el botón
  // Predecir están en el centro del cara a cara»). Until then this test
  // asserted the opposite: no red button in the face-off, the odds and the
  // button in a band under it, 1,5 screens down at 1440 and 1,8 at 390.
  it("upcoming with odds: the centre panel has «Favorito de las casas» and «Predecir con el modelo»", () => {
    const html = renderToStaticMarkup(
      createElement(
        FightPredictionProvider,
        { fightId: 21245, redFighterId: 1, blueFighterId: 2 },
        createElement(FightPageFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }) }),
      ),
    );
    const mid = /<div class="cara__mid"[\s\S]*?data-model-panel[\s\S]*$/.exec(html);
    expect(mid, "el bloque de casas y modelo está en el centro del cara a cara").not.toBeNull();
    expect(texto(mid![0])).toContain("Favorito de las casas");
    expect(html).toMatch(/<button[^>]*class="btn btn--go"[^>]*>Predecir con el modelo/);
    expect(texto(html)).not.toContain("Predecir esta pelea");
    // One odds bar only: the panel's, not the panel's and the one of «Previa».
    expect(html.match(/class="pred__bar"/g) ?? []).toHaveLength(1);
  });

  // Review of 8-dic-2026 (/fights/19243): «La clave» now sits right under the
  // face-off, so the note points to «Quién gana» by name, not to «debajo».
  it("🪤 upcoming with odds: the note says «más abajo, en «Quién gana»», never just «debajo»", () => {
    const html = renderToStaticMarkup(
      createElement(
        FightPredictionProvider,
        { fightId: 21245, redFighterId: 1, blueFighterId: 2 },
        createElement(FightPageFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }) }),
      ),
    );
    expect(texto(html)).toContain("más abajo, en «Quién gana»");
    expect(texto(html)).not.toMatch(/; debajo,/u);
  });

  // [fights] 5-dic-2026, fight 22143: the header said «PREVIA · Aún no se ha
  // disputado» while the fight was on (the film under it drew 3 rounds).
  describe("on now (live_fight_stats 'in', a round under way)", () => {
    const live: LiveFightStats = {
      fightId: 21245,
      state: "in",
      statusName: "STATUS_IN_PROGRESS",
      statusDetail: "R2 3:12",
      period: 2,
      displayClock: "3:12",
      updatedAt: "2026-12-05T15:10:00Z",
      byFighter: {},
    };

    it("the header says «En curso», with the live plate and its light, and the round and clock from ESPN", () => {
      const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight(), live }));
      expect(texto(html)).not.toContain("Aún no se ha disputado");
      expect(texto(html)).not.toMatch(/\bPrevia\b/);
      expect(html).toMatch(/<span class="plate plate--tally"><span class="dot is-live" aria-hidden="true"><\/span>En curso<\/span>/);
      expect(texto(html)).toContain("Asalto 2 · 3:12");
      // The rótulo over the h1 too.
      expect(/<header class="rotulo[^"]*"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1]).toMatch(/En curso/);
      expect(html).toContain('href="/en-vivo"');
    });

    it("between rounds: «Descanso · fin del asalto 1»", () => {
      const html = renderToStaticMarkup(
        createElement(FightPageFaceOff, {
          fight: fight(),
          live: { ...live, statusName: "STATUS_END_OF_ROUND", period: 1, displayClock: "0:00" },
        }),
      );
      expect(texto(html)).toContain("Descanso · fin del asalto 1");
    });

    // ESPN sends intros and walkouts with state 'in' and ROUND 1 (measured in
    // live_fight_stat_samples, 6-dic): the fight has not started.
    it("intros, walkouts or no live row: the preview stays as it was", () => {
      for (const l of [
        { ...live, statusName: "STATUS_FIGHTERS_INTRODUCTION", statusDetail: "Intros", period: 1 },
        { ...live, statusName: "STATUS_FIGHTERS_WALKING", statusDetail: "Walkouts", period: 1 },
        { ...live, statusName: "STATUS_FIGHTERS_WALKING", period: 0 },
        null,
      ]) {
        const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight(), live: l }));
        expect(texto(html)).toContain("Aún no se ha disputado");
        expect(texto(html)).not.toContain("En curso");
      }
    });

    // 21254, 5-dic: END_OF_ROUND with round 3 of 3 for 12 minutes. No rest.
    it("the end of the last scheduled round: waiting for the decision, not «Descanso» nor «Se está disputando»", () => {
      const html = renderToStaticMarkup(
        createElement(FightPageFaceOff, {
          fight: fight({ scheduledRounds: 3 }),
          live: { ...live, statusName: "STATUS_END_OF_ROUND", period: 3, displayClock: "0:00" },
        }),
      );
      expect(texto(html)).toContain("Fin del asalto 3 · esperando la decisión");
      expect(texto(html)).not.toContain("Descanso");
      expect(texto(html)).not.toContain("Se está disputando ahora");
    });

    // 22143, 5-dic: 'post' at 15:13:21Z, the result ~76 s later. In between
    // the page went back to «PREVIA · Aún no se ha disputado».
    it("ESPN closed it and the result is not in yet: «Terminado», never back to the preview", () => {
      for (const l of [
        { ...live, state: "post" as const, statusName: "STATUS_FINAL", period: 3 },
        { ...live, statusName: "STATUS_END_OF_FIGHT", period: 3 },
      ]) {
        const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ scheduledRounds: 3 }), live: l }));
        expect(texto(html)).not.toContain("Aún no se ha disputado");
        expect(texto(html)).not.toMatch(/\bPrevia\b/);
        expect(texto(html)).not.toContain("Se está disputando ahora");
        expect(texto(html)).toContain("Resultado en camino");
        expect(/<header class="rotulo[^"]*"[^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1]).toMatch(/Terminado/);
        // Not live any more and no result yet: no live light, a dim plate
        // (the red one is for a corner, live or a result).
        expect(html).not.toContain("dot is-live");
        expect(html).toContain('<span class="plate plate--dim">Terminado</span>');
        expect(html).not.toMatch(/<span class="plate plate--tally">(En curso|Final)/);
        for (const p of html.match(/<p\b[\s\S]*?<\/p>/g) ?? []) expect(p).not.toMatch(/<div\b/);
      }
    });

    it("a result in the base wins over a live row that is still 'in'", () => {
      const html = renderToStaticMarkup(
        createElement(FightPageFaceOff, {
          fight: fight({ winnerId: 1, method: "KO/TKO", endRound: 2, endTime: "3:30" }),
          live,
        }),
      );
      expect(texto(html)).toContain("Final");
      expect(texto(html)).not.toContain("En curso");
    });

    it("no <div> inside a <p> (React #418)", () => {
      const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight(), live }));
      for (const p of html.match(/<p\b[\s\S]*?<\/p>/g) ?? []) expect(p).not.toMatch(/<div\b/);
    });
  });

  it("upcoming with a rival to be confirmed: says so (6.23) and offers no prediction", () => {
    const tbd = { ...fight().blue, id: null, name: "Por confirmar" };
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ blue: tbd }) }));
    expect(texto(html)).toContain("El rival aún está por confirmar");
    expect(texto(html)).not.toContain("Predecir");
  });
});

// Final side-by-side check against mock-up A (8-dic-2026, «Combate pasado» and
// «Combate próximo»): the hero of the build still had the old header (a full
// size «VS», a lede the mock-up does not carry, «Previa» as a small rótulo) and
// lacked pieces the mock-up draws from data we have.
describe("FightPageFaceOff · hero as mock-up A", () => {
  const finished = () => fight({ winnerId: 2, method: "KO/TKO", endRound: 1, endTime: "2:27", scheduledRounds: 5 });

  it("the h1 carries a small «vs» between the names, in both states", () => {
    for (const f of [finished(), fight()]) {
      const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: f }));
      expect(html).toMatch(/<h1 class="dh__h" id="h1">Israel Adesanya <em class="dh__vs">vs<\/em> Shara Magomedov<\/h1>/);
    }
  });

  it("no lede under the h1 (the mock-up goes from the h1 to the stage)", () => {
    for (const f of [finished(), fight()]) {
      const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: f }));
      expect(html).not.toContain('class="dh__sub"');
    }
  });

  it("«Previa» is the big plate, like «Resultado»", () => {
    for (const f of [finished(), fight()]) {
      const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: f }));
      expect(html).toMatch(/<header class="rotulo rotulo--major">/);
    }
  });

  it("«Combate» says how long of how long: «2:27 de 25:00»; without the scheduled rounds, «en total»", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: finished() }));
    expect(texto(html)).toContain("Combate 2:27 de 25:00");
    const sinAsaltos = renderToStaticMarkup(
      createElement(FightPageFaceOff, { fight: fight({ winnerId: 2, method: "KO/TKO", endRound: 2, endTime: "1:00", scheduledRounds: null }) }),
    );
    expect(texto(sinAsaltos)).toContain("Combate 6:00 en total");
  });

  it("a UFC belt bout carries the gold plate «Cinturón del peso medio»; any other bout, none", () => {
    const belt = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: { ...finished(), isTitleFight: true } }));
    expect(belt).toContain('<span class="plate plate--gold">Cinturón del peso medio</span>');
    const upcomingBelt = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: { ...fight(), isTitleFight: true } }));
    expect(upcomingBelt).toContain('<span class="plate plate--gold">Cinturón del peso medio</span>');
    const plain = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: finished() }));
    expect(plain).not.toContain("plate--gold");
  });

  it("a finished bout's note says the record, age and last fight are today's", () => {
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: finished() }));
    expect(texto(html)).toContain("Récord, edad y última pelea son los de hoy.");
    const upcoming = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight() }));
    expect(texto(upcoming)).not.toContain("son los de hoy");
  });

  it("upcoming with odds: «Compararlos» towards /enfrentamiento sits by the note, as in the mock-up", () => {
    const html = renderToStaticMarkup(
      createElement(
        FightPredictionProvider,
        { fightId: 21245, redFighterId: 1, blueFighterId: 2 },
        createElement(FightPageFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }) }),
      ),
    );
    expect(html).toMatch(/<a class="btn btn--line" href="\/enfrentamiento\?red=1&amp;blue=2">Compararlos/);
  });

  it("the rank goes after the record on the country's line («Brasil · 37-11-0 · N.º 3 ligero»)", () => {
    const html = renderToStaticMarkup(
      createElement(FightPageFaceOff, { fight: fight(), ranks: { red: "N.º 3 medio", blue: null } }),
    );
    expect(html).toMatch(/<span class="l3__rn"[^>]*>N\.º 3 medio<\/span>/);
    expect(html.match(/class="l3__rn"/g) ?? []).toHaveLength(1);
  });

  it("upcoming with the event's times: the centre panel has the countdown, not just the date", () => {
    const html = renderToStaticMarkup(
      createElement(FightPageFaceOff, {
        fight: fight({ startTime: "2026-12-13 02:00:00+00", prelimsTime: "2026-12-13 00:00:00+00", earlyPrelimsTime: null }),
      }),
    );
    expect(html).toContain('role="timer"');
    expect(texto(html)).not.toContain("Aún no se ha disputado");
  });
});

// [n-30] final/v2/evento-proximo.html §1: the main event from the waist up, like the home's hero.
describe("EventMainFaceOff (upcoming event)", () => {
  // [juez-6] centred, a night with its two days fills the line and left a «·» hanging
  it("«hora de España» under a night with two days, beside a plain date", () => {
    const head = (dateLabel: string) =>
      renderToStaticMarkup(createElement(EventMainFaceOff, { fight: fight({}), head: null, dateLabel }));
    expect(head("Noche del sáb 16 al dom 17 ene")).toContain("<b>Noche del sáb 16 al dom 17 ene</b><br/>hora de España");
    expect(head("Sáb 5 dic")).toContain("<b>Sáb 5 dic</b> · hora de España");
  });

  const url = (kind: string, name: string, side: "L" | "R") =>
    `https://www.ufc.com/images/styles/${kind}/s3/2026-03/${name}_${side}_03-28.png`;
  const BIO = "athlete_bio_full_body";
  const STANDING = "event_fight_card_upper_body_of_standing_athlete";
  const withPhotos = (c: FightCompetitor, name: string, side: "L" | "R", bio = true): FightCompetitor => ({
    ...c,
    fullBodyUrl: bio ? url(BIO, name, side) : null,
    standingBodyUrl: url(STANDING, name, side),
  });
  const kinds = (html: string) => [...html.matchAll(/data-photo-kind="(\w+)"/g)].map((m) => m[1]);
  const render = (extra: Partial<FightDetail>) =>
    renderToStaticMarkup(createElement(EventMainFaceOff, { fight: fight(extra), head: null, dateLabel: "5 dic 2026" }));
  const red = corner(1, "Israel Adesanya");
  const blue = corner(2, "Shara Magomedov");

  it("both corners take the bio cut, not the standing figure", () => {
    const html = render({ red: withPhotos(red, "ADESANYA", "L"), blue: withPhotos(blue, "MAGOMEDOV", "R") });
    expect(kinds(html)).toEqual(["bio", "bio"]);
    expect(html).not.toContain(STANDING);
    expect(html).toMatch(/<section class="cara cara--evento air" data-face-off="event"/);
  });

  it("one without it: both standing, never one of each", () => {
    const html = render({ red: withPhotos(red, "ADESANYA", "L"), blue: withPhotos(blue, "MAGOMEDOV", "R", false) });
    expect(kinds(html)).toEqual(["standing", "standing"]);
  });

  it("no photo at all: the silhouettes, as before", () => {
    expect(kinds(render({}))).toEqual(["silhouette", "silhouette"]);
  });

  it("the fight page and the fighter page keep the standing photo", () => {
    const photos = { red: withPhotos(red, "ADESANYA", "L"), blue: withPhotos(blue, "MAGOMEDOV", "R") };
    const page = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ ...photos, winnerId: 1, method: "KO/TKO" }) }));
    expect(kinds(page)).toEqual(["standing", "standing"]);
    expect(page).not.toContain("cara--evento");
  });
});
