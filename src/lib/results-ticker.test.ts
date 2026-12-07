import { describe, expect, it } from "vitest";

import { buildResultsTicker } from "@/lib/results-ticker";
import type { EventBout, EventBoutFighter, LastEventResults } from "@/lib/types";

// The results ticker (cinta) of the fighter page (s22, tanda 4; owner decision
// 2, 27-nov: home, fighter page and live page carry it, always with «Shorts»).
// It reads the main card of the last event with results (getLastEventResults,
// the home's own block) and writes one line per decided bout, estelar first:
// «Stirling gana a Prochazka · KO/TKO · R2 4:58». A decision has no round.

function corner(id: number, name: string): EventBoutFighter {
  return { id, name, nickname: null, headshotUrl: null, nationality: null, wins: 0, losses: 0, draws: 0, rank: null } as EventBoutFighter;
}

function bout(overrides: Partial<EventBout>): EventBout {
  return {
    fightId: 1,
    weightClass: null,
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: 1,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: corner(1, "Jamahal Hill"),
    blue: corner(2, "Jiri Prochazka"),
    ...overrides,
  };
}

const EVENT: LastEventResults = {
  id: 1100,
  name: "UFC Fight Night: Doha",
  eventDate: "2026-11-21",
  location: "Doha, Qatar",
  bouts: [
    bout({ red: corner(10, "Caio Borralho"), blue: corner(11, "Jiri Prochazka"), winnerId: 10, method: "KO/TKO - Punches", endRound: 2, endTime: "4:58" }),
    bout({ red: corner(12, "Dan Hooker"), blue: corner(13, "Brian Ortega"), winnerId: 13, method: "U-DEC", endRound: 3, endTime: "5:00" }),
    // Not decided yet, a draw or a no contest: no line.
    bout({ red: corner(14, "A B"), blue: corner(15, "C D"), winnerId: null, method: null }),
    bout({ red: corner(16, "E F"), blue: corner(17, "G H"), winnerId: null, method: "Draw" }),
  ],
  // The whole card (portada-res): the ticker never reads it.
  sections: [],
  modelForecastKept: false,
};

describe("buildResultsTicker", () => {
  it("one line per decided bout, estelar first, with the winner's surname as the lead", () => {
    const ticker = buildResultsTicker(EVENT);
    expect(ticker?.items).toEqual([
      { name: "Borralho", text: "gana a Prochazka · KO/TKO (golpes) · R2 4:58" },
      { name: "Ortega", text: "gana a Hooker · Decisión unánime" },
    ]);
  });

  it("the label says «Resultados» and the detail names the event and its date", () => {
    const ticker = buildResultsTicker(EVENT);
    expect(ticker?.label).toBe("Resultados");
    expect(ticker?.detail).toMatch(/^UFC Fight Night: Doha · 21 nov/);
  });

  // The home's ticker (final/v2/portada.html: «Resultados · UFC Doha · 21 nov»):
  // the event's short name, never «UFC Fight Night: Prochazka vs. Stirling · 21
  // nov 2026», which a 768 px ticker cut with «…».
  it("short: a Fight Night by its city, a numbered event by its number, the date without the year", () => {
    const fn = { ...EVENT, name: "UFC Fight Night: Prochazka vs. Stirling", location: "ABHA Arena, Doha, Qatar" };
    expect(buildResultsTicker(fn, { short: true })?.detail).toBe("UFC Doha · 21 nov");
    const ppv = { ...EVENT, name: "UFC 323: Dvalishvili vs. Yan 2", eventDate: "2026-12-06", location: "T-Mobile Arena, Las Vegas, NV" };
    expect(buildResultsTicker(ppv, { short: true })?.detail).toBe("UFC 323 · 6 dic");
    // No city: the series; no series either: the name as it is.
    expect(buildResultsTicker({ ...fn, location: null }, { short: true })?.detail).toBe("UFC Fight Night · 21 nov");
    expect(buildResultsTicker({ ...fn, name: "Noche UFC", location: null, eventDate: null }, { short: true })?.detail).toBe("Noche UFC");
    // The fighter page keeps the full name (tanda 4).
    expect(buildResultsTicker(fn)?.detail).toMatch(/^UFC Fight Night: Prochazka vs\. Stirling · 21 nov/);
  });

  it("no event, or nothing decided → null (the page draws no ticker)", () => {
    expect(buildResultsTicker(null)).toBeNull();
    expect(buildResultsTicker({ ...EVENT, bouts: [bout({})] })).toBeNull();
  });
});
