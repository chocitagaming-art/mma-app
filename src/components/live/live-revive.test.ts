import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveIdle } from "@/components/live/live-idle";
import { RevivePlayer, reviveMethodText, reviveModelText, reviveWinnerText } from "@/components/live/live-revive";
import { groupBoutsBySegment } from "@/lib/event-sections";
import type { EventForecasts, FrozenForecast } from "@/lib/forecasts";
import type { ReviveFight } from "@/lib/live-revive";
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

describe("RevivePlayer · its texts", () => {
  const fight: ReviveFight = {
    fightId: 1,
    segment: "Estelar",
    weightClass: "Peso Medio",
    red: { name: "Adesanya", fullName: "Israel Adesanya", headshotUrl: null, meta: "Nigeria · 24-7-0" },
    blue: { name: "Kopylov", fullName: "Roman Kopylov", headshotUrl: null, meta: "Rusia · 17-5-0" },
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

  it("[pro] no % in the markup of the room with the switch on", () => {
    const out = render(sala(CARD_ROUNDS), TUESDAY, true);
    expect(out).toContain('data-revive=""');
    expect(text(out)).not.toMatch(/\d+ %/);
  });
});
