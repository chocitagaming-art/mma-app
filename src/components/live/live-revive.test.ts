import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveIdle } from "@/components/live/live-idle";
import {
  FILM_DEFAULT_WIDTH,
  ReviveAfterReveal,
  ReviveFilm,
  ReviveRoom,
  RevivePlayer,
  cardGroups,
  filmSize,
  reviveMethodText,
  reviveModelText,
  reviveWinnerText,
} from "@/components/live/live-revive";
import { groupBoutsBySegment } from "@/lib/event-sections";
import type { EventForecasts, FrozenForecast } from "@/lib/forecasts";
import { fightSeconds, reviveCardKey, reviveFits, type ReviveFight } from "@/lib/live-revive";
import type { SalaExtras } from "@/lib/live-view-types";
import type { CardRoundRow } from "@/lib/queries/card-round-stats";
import type { EventBout, EventBoutFighter, LastEventResults, NextEventHero } from "@/lib/types";

// [d-20] «Revive la última» (maqueta-envivo, Sunday-Wednesday, phase 2), server markup only
// (renderToStaticMarkup: no DOM here, the motion is lib/live-revive.test's). What the server
// sends: the player above «Así acabó la última» on its first fight, and the recap READABLE (the
// spoiler cover is put on by the client only: without JS nothing is hidden). No record read →
// no player, the recap as before. Behind Pro, no %.

const text = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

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

function bout(fightId: number, order: number, red: string, blue: string, winner: "red" | "blue", over: Partial<EventBout> = {}): EventBout {
  const r = fighter(fightId * 10 + 1, red);
  const b = fighter(fightId * 10 + 2, blue);
  return {
    fightId,
    weightClass: "Middleweight",
    method: "U-DEC",
    endRound: 3,
    endTime: "5:00",
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: winner === "red" ? r.id : b.id,
    boutOrder: order,
    cardSegment: order === 1 ? "main" : "prelims",
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: r,
    blue: b,
    ...over,
  };
}

const MAIN = bout(30001, 1, "Israel Adesanya", "Roman Kopylov", "blue", { endRound: 5, endTime: "5:00" });
const PRELIM = bout(30002, 2, "Anvarbek Daniyalbekov", "Robert Bryczek", "red");

const LAST: LastEventResults = {
  id: 1105,
  name: "UFC Fight Night: Riad",
  eventDate: "2026-12-05",
  location: "Riyadh, Saudi Arabia",
  bouts: [MAIN, PRELIM],
  sections: groupBoutsBySegment([MAIN, PRELIM]),
  modelForecastKept: true,
};

function record(b: EventBout, per: [number, number][]): CardRoundRow[] {
  return per.flatMap(([r, bl], i) => [
    { fightId: b.fightId, fighterId: b.red.id!, round: i + 1, sigStrikesLanded: r, takedownsLanded: 0 },
    { fightId: b.fightId, fighterId: b.blue.id!, round: i + 1, sigStrikesLanded: bl, takedownsLanded: 0 },
  ]);
}
const CARD_ROUNDS = [
  ...record(MAIN, [[19, 7], [21, 15], [30, 13], [26, 26], [18, 15]]),
  ...record(PRELIM, [[32, 6], [26, 1], [25, 8]]),
];

const ff = (b: EventBout, pRed: number, source: "model" | "casas"): FrozenForecast => ({
  source,
  fightId: b.fightId,
  redId: b.red.id!,
  blueId: b.blue.id!,
  pRed,
  reason: null,
  lowConfidence: false,
  factors: [],
});
const FORECASTS: EventForecasts = {
  ours: [],
  model: [ff(MAIN, 0.43, "model"), ff(PRELIM, 0.6, "model")],
  casas: [ff(MAIN, 0.6, "casas"), ff(PRELIM, 0.7, "casas")],
};

function sala(cardRounds: CardRoundRow[] | null | undefined): SalaExtras {
  return { last: { mainRaw: null, samples: [], acta: [], forecasts: FORECASTS, cardRounds }, next: null };
}

/** A night four days ahead: Tuesday is «revive». */
const HERO = {
  id: 1106,
  name: "UFC 335",
  eventDate: "2026-12-12",
  startTime: "2026-12-12T22:00:00+00:00",
  prelimsTime: null,
  earlyPrelimsTime: null,
  location: "Las Vegas, Nevada, USA",
  imageUrl: null,
  broadcast: null,
  liveVideoId: null,
  liveVideoTitle: null,
  mainEvent: null,
} as unknown as NextEventHero;
const TUESDAY = new Date("2026-12-08T11:00:00Z");
const THURSDAY = new Date("2026-12-10T11:00:00Z");

const render = (s: SalaExtras | null, now = TUESDAY, pro = false) =>
  renderToStaticMarkup(createElement(LiveIdle, { hero: HERO, last: LAST, sala: s, now, pro }));

describe("LiveIdle · «Revive la última» (revive phase)", () => {
  const html = render(sala(CARD_ROUNDS));

  it("the player sits ABOVE «Así acabó la última», under its own heading", () => {
    expect(html).toContain('data-revive=""');
    expect(html.indexOf('id="revive-t"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="revive-t"')).toBeLessThan(html.indexOf('id="recap-t"'));
    expect(text(html)).toContain("Revive la última UFC Fight Night: Riad · sáb 5 dic · 2 combates, en el orden en que se pelearon");
  });

  it("starts on the FIRST fight of the night (the prelim), the main event last in the card list", () => {
    expect(text(html)).toContain("Combate 1 de 2 · Peso Medio");
    expect(text(html)).toContain("Daniyalbekov");
    const list = /<div class="rv__card">([\s\S]*?)<\/ol>/.exec(html)![1];
    expect(text(list)).toMatch(/Preliminares 1 Daniyalbekov vs Bryczek Ahora Estelar 2 Adesanya vs Kopylov/);
  });

  it("nothing played yet: the clock at 5:00 of R1, zeros, the hint and «Reproducir»; no result is spoiled", () => {
    expect(text(html)).toContain("R1 quedan 5:00");
    expect(html).toContain("Aún no ha empezado · pulsa «Reproducir»");
    expect(text(html)).toContain("Pulsa «Reproducir»: cada asalto");
    expect(text(html)).toContain("Reproducir");
    expect(text(html)).toContain("Siguiente combate");
    expect(text(html)).toContain("Saltar al final");
    expect(html).not.toContain("rv__res is-on");
    const player = html.slice(html.indexOf('data-revive=""'), html.indexOf('id="recap-t"'));
    expect(player.length).toBeGreaterThan(100);
    expect(text(player)).not.toMatch(/Gana |Acierto|Fallo/);
  });

  it("the tally starts at 0 de 0, one pip per fight with a frozen forecast", () => {
    expect(text(html)).toContain("El modelo, esta velada 0 de 0 aciertos hasta ahora");
    expect(/<ol class="rv__pips"[^>]*>([\s\S]*?)<\/ol>/.exec(html)![1].match(/<li/g)).toHaveLength(2);
  });

  it("the recap below is READABLE in the server's markup (the cover is client-only), never `hidden`", () => {
    expect(html).toContain('data-revive-recap=""');
    expect(html).not.toContain("data-revive-veil");
    expect(html).not.toMatch(/data-revive-recap=""[^>]*hidden|hidden=""[^>]*data-revive-recap/);
    expect(text(html)).toContain("Kopylov");
    expect(text(html)).toMatch(/El modelo acertó 2 de 2/);
  });

  it("the note says where it all comes from and why the bars grow at a steady pace", () => {
    expect(text(html)).toContain("la barra del asalto en curso crece a ritmo constante hasta su total");
  });

  it("no record read (null) or none asked (absent): no player, the recap as before", () => {
    for (const s of [sala(null), sala(undefined)]) {
      const out = render(s);
      expect(out).not.toContain("data-revive");
      expect(out).toContain('id="recap-t"');
    }
  });

  it("«semana» (Thursday): no player, even with the record", () => {
    expect(render(sala(CARD_ROUNDS), THURSDAY)).not.toContain('data-revive=""');
  });

  it("no last night: nothing to replay", () => {
    expect(renderToStaticMarkup(createElement(LiveIdle, { hero: HERO, last: null, sala: sala(CARD_ROUNDS), now: TUESDAY }))).not.toContain(
      "data-revive",
    );
  });
});

describe("LiveIdle · the head's intro (review)", () => {
  it("with the player: the replay, in the mock-up's words, not the covered recap", () => {
    const out = text(render(sala(CARD_ROUNDS))).replace(/ ([,.])/g, "$1");
    expect(out).toContain("Hoy, la última velada, UFC Fight Night: Riad, combate a combate, como si fuera en directo.");
    expect(out).not.toContain("Hoy, cómo acabó la última velada");
  });

  it("no player (the record could not be read): the recap's words, as before", () => {
    const out = text(render(sala(null))).replace(/ ([,.])/g, "$1");
    expect(out).toContain("Hoy, cómo acabó la última velada, UFC Fight Night: Riad.");
    expect(out).not.toContain("como si fuera en directo");
  });
});

describe("ReviveFilm · its size follows its box (review)", () => {
  const five: ReviveFight = {
    fightId: 9,
    segment: "Estelar",
    weightClass: "Peso Medio",
    division: "Middleweight",
    red: { name: "A", fullName: "Ann A", headshotUrl: null, meta: "" },
    blue: { name: "B", fullName: "Bea B", headshotUrl: null, meta: "" },
    scheduledRounds: 5,
    outcome: "blue",
    method: "Decisión unánime",
    endRound: 5,
    endSeconds: 300,
    rounds: [
      { red: 19, blue: 7, redTd: 0, blueTd: 0 },
      { red: 21, blue: 15, redTd: 0, blueTd: 1 },
      { red: 30, blue: 13, redTd: 0, blueTd: 0 },
      { red: 26, blue: 26, redTd: 2, blueTd: 0 },
      { red: 18, blue: 15, redTd: 0, blueTd: 3 },
    ],
    model: null,
  };
  const film = (width: number, t = fightSeconds(five), started = true) =>
    renderToStaticMarkup(createElement(ReviveFilm, { f: five, t, started, width }));

  it("the size: the box's width between 300 and 640, 180 tall under 500 (the mock-up's film())", () => {
    expect(filmSize(324)).toEqual({ w: 324, h: 180 });
    expect(filmSize(200)).toEqual({ w: 300, h: 180 });
    expect(filmSize(900)).toEqual({ w: 640, h: 200 });
    expect(filmSize(0)).toEqual({ w: FILM_DEFAULT_WIDTH, h: 200 });
    expect(filmSize(Number.NaN)).toEqual({ w: FILM_DEFAULT_WIDTH, h: 200 });
  });

  it("a phone (324 px): the viewBox IS the box, so the text keeps its true size", () => {
    expect(film(324)).toContain('viewBox="0 0 324 180"');
    expect(film(FILM_DEFAULT_WIDTH)).toContain('viewBox="0 0 640 200"');
  });

  it("narrow columns: the takedowns go under (blue) or over (red) the bar, centred; none beside it", () => {
    const out = film(324);
    expect(out).toContain(">3»<");
    expect(out).toContain(">2»<");
    expect(out).toContain(">»<");
    // Centred on the column, never at its left (text-anchor end).
    expect(out).not.toMatch(/text-anchor="end"[^>]*>\d?»</);
    expect(out.match(/text-anchor="middle"[^>]*>\d?»</g)).toHaveLength(3);
    // No per-round numbers beside the bars either: there is no room (they are in the list below).
    expect(out).not.toMatch(/rv__v--r"[^>]*>30</);
  });

  it("the hint fits a 300 px film", () => {
    const out = film(300, 0, false);
    const x = Number(out.match(/class="rv__hintb" x="([\d.]+)"/)?.[1]);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + 260).toBeLessThanOrEqual(300);
  });
});

describe("RevivePlayer · its texts", () => {
  const fight: ReviveFight = {
    fightId: 1,
    segment: "Estelar",
    weightClass: "Peso Medio",
    division: "Middleweight",
    red: { name: "Adesanya", fullName: "Israel Adesanya", headshotUrl: null, meta: "Nigeria" },
    blue: { name: "Kopylov", fullName: "Roman Kopylov", headshotUrl: null, meta: "Rusia" },
    scheduledRounds: 5,
    outcome: "blue",
    method: "Decisión unánime",
    endRound: 5,
    endSeconds: 300,
    rounds: [],
    model: { corner: "blue", pct: 57, verdict: "hit" },
  };

  it("«Gana X · método · R · tiempo» and «El modelo: X N %»", () => {
    expect(reviveWinnerText(fight)).toBe("Gana Kopylov");
    expect(reviveMethodText(fight)).toBe("Decisión unánime · R5 · 5:00");
    expect(reviveModelText(fight)).toBe("El modelo: Kopylov 57 %");
  });

  it("a draw, a no contest; no forecast, no model line; behind Pro, the pick without its %", () => {
    expect(reviveWinnerText({ ...fight, outcome: "draw" })).toBe("Empate");
    expect(reviveWinnerText({ ...fight, outcome: "nc" })).toBe("Sin resultado");
    expect(reviveModelText({ ...fight, model: null })).toBeNull();
    expect(reviveModelText({ ...fight, model: { corner: "blue", pct: null, verdict: "hit" } })).toBe("El modelo: Kopylov");
    expect(reviveMethodText({ ...fight, method: null, endRound: null, endSeconds: null })).toBe("");
  });

  it("a fight with no record per round: no film and no rounds, a plain line instead", () => {
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [fight] }));
    expect(out).not.toContain("rv__svg");
    expect(out).not.toContain("rv__rounds");
    expect(text(out)).toContain("Este combate no tiene acta por asaltos: solo su resultado.");
  });

  it("[review] a KO with no official round or time: the method alone, no fake «R3 final 5:00» in the bar", () => {
    const ko: ReviveFight = { ...fight, method: "KO/TKO (golpes)", endRound: null, endSeconds: null, rounds: [], scheduledRounds: 3 };
    expect(reviveMethodText(ko)).toBe("KO/TKO (golpes)");
    expect(reviveMethodText({ ...ko, endRound: 1 })).toBe("KO/TKO (golpes) · R1");
    const atEnd = { idx: 0, t: fightSeconds(ko), done: [true], playing: false, hold: 0 };
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [ko], initial: atEnd }));
    const clock = out.match(/<span class="rv__clock[^"]*"[^>]*>(.*?)<\/span>/)?.[1] ?? "";
    expect(text(clock)).toBe("final");
    expect(text(out)).not.toContain("5:00");
    // Not started: a fight that knows no round has no clock at all (it would walk through R2, R3).
    expect(renderToStaticMarkup(createElement(RevivePlayer, { fights: [ko] }))).not.toContain("rv__clock");
  });

  it("[review] a partial record with no official end: the film and the rounds never say «no se peleó»", () => {
    const partial: ReviveFight = {
      ...fight,
      scheduledRounds: 3,
      endRound: null,
      endSeconds: null,
      rounds: [
        { red: 10, blue: 4, redTd: 0, blueTd: 0 },
        { red: 7, blue: 9, redTd: 0, blueTd: 0 },
      ],
    };
    const atEnd = { idx: 0, t: fightSeconds(partial), done: [true], playing: false, hold: 0 };
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [partial], initial: atEnd }));
    expect(text(out)).not.toContain("no se peleó");
    expect(out).not.toContain("rv__nf");
    expect(text(out)).toContain("R3 sin acta");
    // With the official end in R2, R3 is «no se peleó» as before.
    const ko = { ...partial, endRound: 2, endSeconds: 44 };
    const out2 = renderToStaticMarkup(createElement(RevivePlayer, { fights: [ko], initial: { ...atEnd, t: fightSeconds(ko) } }));
    expect(text(out2)).toContain("R3 no se peleó");
    expect(out2).toContain("rv__nf");
  });

  it("[review] a women's fight with no headshot draws the female silhouette in the duel", () => {
    const w: ReviveFight = { ...fight, division: "Women's Strawweight", weightClass: "Peso paja femenino" };
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [w] }));
    expect(out).toContain("silhouette-headshot-female");
    expect(out).not.toContain("silhouette-headshot-male");
  });

  it("[review] the meta: the country alone; empty, no empty line", () => {
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [{ ...fight, blue: { ...fight.blue, meta: "" } }] }));
    expect(out).toContain("<small>Nigeria</small>");
    expect(out).not.toContain("<small></small>");
    expect(text(out)).not.toMatch(/\d+-\d+-\d+/);
  });

  it("[review] at the end «Siguiente» and «Saltar al final» stay focusable (aria-disabled, never `disabled`)", () => {
    const atEnd = { idx: 0, t: fightSeconds(fight), done: [true], playing: false, hold: 0 };
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [fight], initial: atEnd }));
    expect(out).not.toMatch(/<button[^>]*\sdisabled[=\s>]/);
    expect(out.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(text(out)).toContain("Volver a empezar");
    const first = renderToStaticMarkup(createElement(RevivePlayer, { fights: [fight] }));
    expect(first.match(/aria-disabled="false"/g)).toHaveLength(2);
  });

  // [d-20] Codex review: IdleRefresh reloads the page data; a card that shrank
  // while the player was on fight 2 left fights[idx] undefined (a TypeError
  // that broke /en-vivo). The player is keyed by the card (reviveCardKey) and,
  // defensively, a state that does not fit the card starts over.
  it("[codex] a state that does not fit the card (it shrank on a refresh): starts over, never a TypeError", () => {
    const two = { idx: 1, t: 30, done: [true, false], playing: true, hold: 0 };
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [fight], initial: two }));
    expect(text(out)).toContain("Combate 1 de 1");
    expect(text(out)).toContain("Aún no ha empezado");
  });

  it("[codex] the same length in another order: the finished results are not carried to other fights", () => {
    expect(reviveFits({ idx: 0, t: 0, done: [true, false], playing: false, hold: 0 }, [fight, { ...fight, fightId: 2 }])).toBe(true);
    expect(reviveCardKey([fight, { ...fight, fightId: 2 }])).not.toBe(reviveCardKey([{ ...fight, fightId: 2 }, fight]));
    expect(reviveCardKey([fight])).toBe(reviveCardKey([{ ...fight }]));
  });

  // [d-20] Codex review: the takedowns were only in the aria-hidden film.
  it("[codex] the rounds' accessible text says the takedowns when there are any («2 derribos», «1 derribo»)", () => {
    const td: ReviveFight = {
      ...fight,
      scheduledRounds: 2,
      endRound: 2,
      endSeconds: 300,
      rounds: [
        { red: 10, blue: 4, redTd: 2, blueTd: 1 },
        { red: 7, blue: 9, redTd: 0, blueTd: 0 },
      ],
    };
    const end = { idx: 0, t: fightSeconds(td), done: [true], playing: false, hold: 0 };
    const out = renderToStaticMarkup(createElement(RevivePlayer, { fights: [td], initial: end }));
    const rounds = text(out.slice(out.indexOf("rv__rounds"), out.indexOf("</ol>", out.indexOf("rv__rounds"))));
    expect(rounds).toContain("10 Adesanya, 2 derribos");
    expect(rounds).toContain("4 Kopylov, 1 derribo");
    expect(rounds).not.toContain("0 derribos");
    expect(rounds.match(/derribo/g)).toHaveLength(2);
  });

  it("[pro] no % in the markup of the room with the switch on", () => {
    const out = render(sala(CARD_ROUNDS), TUESDAY, true);
    expect(out).toContain('data-revive=""');
    expect(text(out)).not.toMatch(/\d+ %/);
  });
});

// [d-20] What would spoil the replay (the porra's Sunday result) waits for the room to be
// uncovered. Server markup: a room starts covered, so nothing; outside a room, drawn as is.
// The uncovering itself (the button, the replay's end) is the e2e's (directo-sin-velada.spec.ts).
describe("ReviveAfterReveal · holds its children until the replay is uncovered", () => {
  const child = createElement("p", { className: "spoiler" }, "Tu porra: 3 de 5");

  it("inside a room, not yet uncovered: nothing in the server's markup", () => {
    const out = renderToStaticMarkup(createElement(ReviveRoom, null, createElement(ReviveAfterReveal, null, child)));
    expect(out).toBe("");
  });

  it("outside a room (no replay on the page): its children as they are", () => {
    const out = renderToStaticMarkup(createElement(ReviveAfterReveal, null, child));
    expect(out).toBe('<p class="spoiler">Tu porra: 3 de 5</p>');
  });

  it("the room itself draws no box: its other children pass through", () => {
    const out = renderToStaticMarkup(
      createElement(ReviveRoom, null, createElement("section", { id: "s" }), createElement(ReviveAfterReveal, null, child)),
    );
    expect(out).toBe('<section id="s"></section>');
  });
});

// ── [d-20] Retoques de «La sala» (the owner's picks on maqueta-envivo, 8-dic-2026) ──

describe("[d-20 retoques] the h1 and the strip say «Revive la última» when the player is on the page", () => {
  const h1 = (html: string) => text(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)![1]);
  const firstDay = (html: string) => text(/<ol class="sala__week"[^>]*>\s*<li[^>]*>([\s\S]*?)<\/li>/.exec(html)![1]);

  it("with the player: «La sala Revive la última», and the strip's Dom-mié too", () => {
    const html = render(sala(CARD_ROUNDS));
    expect(h1(html)).toBe("La sala Revive la última");
    expect(firstDay(html)).toBe("Dom-mié Hoy Revive la última");
  });

  it("no player (no record per round): «Así acabó la última», as before", () => {
    const html = render(sala(null));
    expect(h1(html)).toBe("La sala Así acabó la última");
    expect(firstDay(html)).toBe("Dom-mié Hoy Así acabó la última");
  });
});

describe("[d-20 retoques] cardGroups · each group with its segment's start in Spain's time", () => {
  const f = (fightId: number, segment: string, hour: string | null | undefined): ReviveFight => ({
    fightId,
    segment,
    hour,
    weightClass: null,
    division: null,
    red: { name: "A", fullName: "A A", headshotUrl: null, meta: "" },
    blue: { name: "B", fullName: "B B", headshotUrl: null, meta: "" },
    scheduledRounds: 3,
    outcome: "red",
    method: null,
    endRound: 3,
    endSeconds: 300,
    rounds: [],
    model: null,
  });

  it("«Preliminares · 01:00», «Cartelera estelar · 03:00»; the main event stays under the main card", () => {
    const card = [f(1, "Preliminares", "01:00"), f(2, "Preliminares", "01:00"), f(3, "Cartelera estelar", "03:00"), f(4, "Estelar", "03:00")];
    expect(cardGroups(card)).toEqual(["Preliminares · 01:00, hora de España", null, "Cartelera estelar · 03:00", null]);
  });

  it("an «Estelar» heading of its own (a card with no segments) does not repeat the hour already said", () => {
    const card = [f(1, "Cartelera", "23:00"), f(2, "Estelar", "23:00")];
    expect(cardGroups(card)).toEqual(["Cartelera · 23:00, hora de España", "Estelar"]);
  });

  it("no hour for the segment: only its name", () => {
    const card = [f(1, "Preliminares", null), f(2, "Cartelera estelar", undefined), f(3, "Estelar", undefined)];
    expect(cardGroups(card)).toEqual(["Preliminares", "Cartelera estelar", null]);
  });

  it("«hora de España» only once: on the first heading that says an hour, even when an earlier one has none", () => {
    const card = [f(1, "Preliminares tempranas", null), f(2, "Preliminares", "23:00"), f(3, "Cartelera estelar", "02:00")];
    expect(cardGroups(card)).toEqual(["Preliminares tempranas", "Preliminares · 23:00, hora de España", "Cartelera estelar · 02:00"]);
  });
});

describe("[d-20 retoques] the replay's card list carries the hours (server markup)", () => {
  it("«Preliminares · 22:00» and «Estelar · 01:00» from the last night's times, in Madrid", () => {
    const last: LastEventResults = {
      ...LAST,
      prelimsTime: "2026-12-05T21:00:00+00:00",
      startTime: "2026-12-06T00:00:00+00:00",
      earlyPrelimsTime: null,
    };
    const html = renderToStaticMarkup(createElement(LiveIdle, { hero: HERO, last, sala: sala(CARD_ROUNDS), now: TUESDAY, pro: false }));
    const list = /<div class="rv__card">([\s\S]*?)<\/ol>/.exec(html)![1];
    expect(text(list)).toMatch(/Preliminares · 22:00, hora de España 1 Daniyalbekov vs Bryczek Ahora Estelar · 01:00 2 Adesanya vs Kopylov/);
  });
});
