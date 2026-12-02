import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { idleLead, LiveIdle } from "@/components/live/live-idle";
import type { EventBout, EventBoutFighter, LastEventResults, NextEventHero, NextEventHeroFighter } from "@/lib/types";

// «SIN VELADA» on /en-vivo (tanda 6b, piece B10; final/v2/directo.html, the
// `idle` view): «Ahora no hay velada en directo», the next main event face to
// face with the countdown and «Ver la cartelera», and «Así acabó la última»
// with the bookmakers' box. Without a next event, «Ver próximos eventos».
// Server markup only: renderToStaticMarkup (vitest runs in node).

const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:;])/g, "$1")
    .trim();
const h1s = (s: string) => [...s.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
const links = (s: string) =>
  [...s.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: m[1].replace(/&amp;/g, "&"),
    label: text(m[2]),
  }));

function heroFighter(id: number, name: string, nationality: string, rank: number | null, record: [number, number, number]): NextEventHeroFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality,
    wins: record[0],
    losses: record[1],
    draws: record[2],
    rank,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
    fullBodyUrl: null,
    standingBodyUrl: null,
  };
}

/** Adesanya vs. Magomedov, Saturday 5 December in Riyadh: prelims 16:00 CET, main card 19:00 CET. */
function hero(over: Partial<NextEventHero> = {}): NextEventHero {
  return {
    id: 1105,
    name: "UFC Fight Night: Adesanya vs. Magomedov",
    eventDate: "2026-12-05",
    startTime: "2026-12-05T18:00:00+00:00",
    prelimsTime: "2026-12-05T15:00:00+00:00",
    earlyPrelimsTime: null,
    location: "The Venue, Riyadh, Saudi Arabia",
    imageUrl: null,
    broadcast: null,
    liveVideoId: null,
    liveVideoTitle: null,
    mainEvent: {
      fightId: 20001,
      weightClass: "Middleweight",
      red: heroFighter(11, "Israel Adesanya", "Nigeria", 9, [24, 6, 0]),
      blue: heroFighter(12, "Shara Magomedov", "Russia", 14, [17, 1, 0]),
    },
    ...over,
  };
}

function boutFighter(id: number, name: string): EventBoutFighter {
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

function bout(fightId: number, order: number, red: string, blue: string, winner: "red" | "blue", oddsRed: number, oddsBlue: number): EventBout {
  const r = boutFighter(fightId * 10 + 1, red);
  const b = boutFighter(fightId * 10 + 2, blue);
  return {
    fightId,
    weightClass: "Light Heavyweight",
    method: "KO/TKO",
    endRound: 2,
    endTime: "3:10",
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: winner === "red" ? r.id : b.id,
    boutOrder: order,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed,
    oddsBlue,
    red: r,
    blue: b,
  };
}

/** The last night: the favourite (lower odds) won the main event and lost the co-main. */
const LAST: LastEventResults = {
  id: 1100,
  name: "UFC Fight Night: Prochazka vs. Stirling",
  eventDate: "2026-11-21",
  location: "ABHA Arena, Doha, Qatar",
  bouts: [
    bout(30001, 1, "Jiri Prochazka", "Navajo Stirling", "blue", 1.6, 2.4),
    bout(30002, 2, "Ana Uno", "Berta Dos", "blue", 1.5, 2.6),
  ],
  // The idle page reads neither (they are the home's «Resultados»).
  sections: [],
  modelForecastKept: false,
};

const render = (props: { hero: NextEventHero | null; last: LastEventResults | null }) =>
  renderToStaticMarkup(createElement(LiveIdle, props));

describe("LiveIdle: with the next main event", () => {
  const out = render({ hero: hero(), last: null });

  it("has ONE h1: «Ahora no hay velada en directo»", () => {
    expect(h1s(out)).toEqual(["Ahora no hay velada en directo"]);
  });

  it("says who, when and where, from the data", () => {
    expect(text(out)).toContain(
      "La próxima, Adesanya vs. Magomedov, el sábado 5 de diciembre en Riad. Esta página se enciende sola esa tarde.",
    );
  });

  it("«Ver la cartelera» goes to the event, and «Cara a cara del estelar» to its fight", () => {
    expect(links(out)).toContainEqual({ href: "/eventos/1105", label: "Ver la cartelera" });
    expect(links(out)).toContainEqual({ href: "/fights/20001", label: "Cara a cara del estelar" });
    expect(links(out).map((l) => l.label)).not.toContain("Ver próximos eventos");
  });

  it("«Ver la cartelera» is THE red button of the view (one .btn--go)", () => {
    expect(out.match(/class="btn btn--go"/g)).toHaveLength(1);
    expect(out).toMatch(/<a class="btn btn--go" href="\/eventos\/1105">/);
  });

  it("the two corners face each other over the cage, with their plates", () => {
    expect(out).toMatch(/<section class="cara air"[^>]*aria-labelledby="idle-h"/);
    expect(text(out)).toContain("Esquina roja · #9");
    expect(text(out)).toContain("Esquina azul · #14");
    expect(text(out)).toContain("Israel Adesanya");
    expect(text(out)).toContain("Shara Magomedov");
    expect(text(out)).toContain("24-6-0");
  });

  it("counts down to the first segment (EventCountdown, the clock look)", () => {
    expect(out).toMatch(/<div class="clock__row" role="timer" aria-label="Cuenta atrás hasta las preliminares/);
  });

  it("adds no live region: the page has exactly two, neither here (amendment 10)", () => {
    expect(out).not.toMatch(/aria-live|role="status"/);
  });
});

describe("LiveIdle: without a next event", () => {
  const out = render({ hero: null, last: null });

  it("keeps the h1 and offers «Ver próximos eventos»", () => {
    expect(h1s(out)).toEqual(["Ahora no hay velada en directo"]);
    expect(links(out)).toContainEqual({ href: "/eventos?view=proximos", label: "Ver próximos eventos" });
    expect(links(out).map((l) => l.label)).not.toContain("Ver la cartelera");
  });

  it("has no countdown and no corners", () => {
    expect(out).not.toContain('role="timer"');
    expect(out).not.toContain("Esquina roja");
  });
});

describe("LiveIdle: a next event whose main event is not known yet", () => {
  const out = render({ hero: hero({ mainEvent: null }), last: null });

  it("names the event, keeps the countdown and «Ver la cartelera», with no corners", () => {
    expect(h1s(out)).toEqual(["Ahora no hay velada en directo"]);
    expect(text(out)).toContain("La próxima, UFC Fight Night: Adesanya vs. Magomedov, el sábado 5 de diciembre en Riad.");
    expect(out).toContain('role="timer"');
    expect(links(out)).toContainEqual({ href: "/eventos/1105", label: "Ver la cartelera" });
    expect(out).not.toContain("Esquina roja");
    expect(links(out).map((l) => l.label)).not.toContain("Cara a cara del estelar");
  });
});

describe("LiveIdle: «Así acabó la última»", () => {
  it("with the last event: its rótulo, the bookmakers' box and the way to the event", () => {
    const out = render({ hero: hero(), last: LAST });
    expect(text(out)).toContain("Así acabó la última");
    expect(text(out)).toContain("UFC Fight Night: Prochazka vs. Stirling");
    expect(text(out)).toContain("Favorito de las casas");
    // favoriteTally as is: the favourite lost both.
    expect(out).toMatch(/<p class="acierto__n">0<span class="acierto__de">\/2<\/span><\/p>/);
    expect(links(out)).toContainEqual({ href: "/eventos/1100", label: "Ver el evento completo" });
    // Still one h1: the recap is an h2.
    expect(h1s(out)).toHaveLength(1);
  });

  it("without it, nothing of the recap", () => {
    const out = render({ hero: hero(), last: null });
    expect(text(out)).not.toContain("Así acabó la última");
  });
});

describe("LiveIdle: the last winner's figure in «Así acabó la última» (h-13)", () => {
  const BODY = {
    fullBodyUrl: "https://ufc.com/stirling-full.png",
    standingBodyUrl: null,
    standingBodyUrlL: null,
    standingBodyUrlR: null,
  };

  it("with the main event's winner: the home's figure between the headline and the box", () => {
    const out = renderToStaticMarkup(createElement(LiveIdle, { hero: hero(), last: LAST, lastWinnerBody: BODY }));
    expect(out).toMatch(/<div class="res-top res-top--win">/);
    const fig = /<figure class="rh__win"[^>]*>[\s\S]*?<\/figure>/.exec(out)?.[0] ?? "";
    expect(fig).not.toBe("");
    // Its own caption id: the home's «hres-win-c» is another page's.
    expect(fig).toMatch(/^<figure class="rh__win" aria-labelledby="recap-win-c">/);
    expect(fig).toMatch(/<figcaption id="recap-win-c">/);
    expect(fig).toMatch(/<img[^>]*src="https:\/\/ufc\.com\/stirling-full\.png"/);
    expect(fig).toMatch(/<img[^>]*loading="lazy"/);
    const cap = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(fig)?.[1] ?? "";
    expect(cap).toContain('<span class="plate plate--tally">Gana</span>');
    expect(cap).toContain("<b>Navajo Stirling</b>");
    expect(text(cap)).toContain("KO/TKO");
    const titular = out.indexOf('class="titular');
    const figura = out.indexOf('<figure class="rh__win"');
    const caja = out.indexOf('<aside class="acierto"');
    expect(titular).toBeGreaterThan(-1);
    expect(figura).toBeGreaterThan(titular);
    expect(caja).toBeGreaterThan(figura);
    // Inside the .hres recap, so portada-resultados.css lays it out.
    expect(out.indexOf('class="band band--2 hres idle__recap"')).toBeLessThan(figura);
  });

  it("without body photos the figure stays (it falls back to his headshot, as on the home)", () => {
    const out = render({ hero: hero(), last: LAST });
    expect(out).toContain('<figure class="rh__win"');
    expect(out).toContain("res-top--win");
  });

  it("no winner in the main event (draw or no result yet): no figure", () => {
    for (const over of [
      { winnerId: null, method: "Draw" },
      { winnerId: null, method: null },
    ]) {
      const last = { ...LAST, bouts: [{ ...LAST.bouts[0], ...over }, LAST.bouts[1]] };
      const out = renderToStaticMarkup(createElement(LiveIdle, { hero: hero(), last, lastWinnerBody: BODY }));
      expect(out).not.toContain("rh__win");
      expect(out).not.toContain("res-top--win");
    }
  });
});

describe("LiveIdle: words", () => {
  it("speaks the vocabulary of DESIGN («En directo», never «En vivo»; the market, never the model)", () => {
    const all = [render({ hero: hero(), last: LAST }), render({ hero: null, last: null })].map(text).join(" ");
    expect(all).not.toMatch(/En vivo|Predicción del modelo|acierta|Nuestra predicción/i);
  });

  it("the component source writes no «En vivo» either", () => {
    const src = readFileSync(fileURLToPath(new URL("./live-idle.tsx", import.meta.url)), "utf8");
    expect(src).not.toMatch(/En vivo/);
  });
});

describe("idleLead: the line under the h1", () => {
  it("a main card in the Spanish evening → «esa tarde»", () => {
    expect(idleLead(hero())).toEqual({
      who: "Adesanya vs. Magomedov",
      day: "sábado 5 de diciembre",
      city: "Riad",
      when: "esa tarde",
    });
  });

  it("a card that starts after 21:00 in Spain (a PPV in Las Vegas) → «esa noche»", () => {
    const ppv = hero({
      location: "T-Mobile Arena, Las Vegas, Nevada, USA",
      eventDate: "2026-12-12",
      prelimsTime: "2026-12-13T00:00:00+00:00",
      startTime: "2026-12-13T03:00:00+00:00",
    });
    expect(idleLead(ppv)).toMatchObject({ day: "sábado 12 de diciembre", when: "esa noche" });
  });

  it("no time at all → «ese día», and the day from the venue's date", () => {
    expect(idleLead(hero({ prelimsTime: null, startTime: null }))).toMatchObject({
      day: "sábado 5 de diciembre",
      when: "ese día",
    });
  });

  it("a rival still to be named → the event's name, not «Adesanya vs. Por confirmar»", () => {
    const main = hero().mainEvent!;
    const tbd = hero({ mainEvent: { ...main, blue: { ...main.blue, id: null, name: "TBD" } } });
    expect(idleLead(tbd).who).toBe("UFC Fight Night: Adesanya vs. Magomedov");
  });
});
