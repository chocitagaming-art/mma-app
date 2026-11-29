import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NextBoutFaceOff } from "@/components/fight/fight-face-off";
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
});
