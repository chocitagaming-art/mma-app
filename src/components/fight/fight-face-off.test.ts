import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightPageFaceOff, NextBoutFaceOff } from "@/components/fight/fight-face-off";
import type { FightCompetitor, FightDetail } from "@/lib/types";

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
  it("with odds, the panel has the bar «Favorito de las casas», red left and blue right, adding up to 100 %", () => {
    // 1.62 / 2.35 → 59 % / 41 % without the bookmaker's margin.
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }), count: 1 }),
    );
    expect(html).toContain('class="pred"');
    expect(texto(html)).toContain("Favorito de las casas");
    expect(html).toMatch(/class="pred__r"[^>]*--w:59%/);
    expect(html).toMatch(/class="pred__b"[^>]*--w:41%/);
    expect(html).toContain("Las casas de apuestas dan a Israel Adesanya un 59 % y a Shara Magomedov un 41 %");
    // `rotulo-casas`: a bar from odds never calls itself the model's.
    expect(texto(html)).not.toContain("Predicción del modelo");
  });

  it("without odds there is no bar", () => {
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1 }));
    expect(html).not.toContain('class="pred"');
    expect(texto(html)).not.toContain("Favorito de las casas");
  });

  it("the rank goes on each plate when there is one («Esquina roja · #9», «Esquina azul · C»)", () => {
    const html = renderToStaticMarkup(
      createElement(NextBoutFaceOff, { fight: fight(), count: 1, ranks: { red: "#9", blue: "C" } }),
    );
    expect(texto(html)).toContain("Esquina roja · #9");
    expect(texto(html)).toContain("Esquina azul · C");
    const sin = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1 }));
    expect(sin).not.toContain("l3__rk");
  });

  // Review of 29-nov: on the fighter page the face-off starts ~1.900 px down at
  // 390, and its two <img> loaded eagerly, competing with the hero's LCP.
  it("its photos load lazily: it sits far below the first screen", () => {
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1 }));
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
      }),
    );
    expect(html).toContain('class="clock"');
    expect(html).toMatch(/class="clock__row"[^>]*role="timer"/);
    expect(texto(html)).toMatch(/Preliminares \d{2}:\d{2} · Estelar \d{2}:\d{2}/);
  });

  it("without any time there is no countdown (not even to midnight of the day)", () => {
    const html = renderToStaticMarkup(createElement(NextBoutFaceOff, { fight: fight(), count: 1 }));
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

  it("upcoming with odds: the face-off has no «Predecir» of its own (the model block right below has it)", () => {
    const html = renderToStaticMarkup(
      createElement(FightPageFaceOff, { fight: fight({ oddsRed: 1.62, oddsBlue: 2.35 }) }),
    );
    expect(texto(html)).not.toContain("Predecir esta pelea");
    expect(html).not.toContain("btn--go");
  });

  it("upcoming with a rival to be confirmed: says so (6.23) and offers no prediction", () => {
    const tbd = { ...fight().blue, id: null, name: "Por confirmar" };
    const html = renderToStaticMarkup(createElement(FightPageFaceOff, { fight: fight({ blue: tbd }) }));
    expect(texto(html)).toContain("El rival aún está por confirmar");
    expect(texto(html)).not.toContain("Predecir");
  });
});
