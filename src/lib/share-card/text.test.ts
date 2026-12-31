import { describe, expect, it } from "vitest";

import { cardDay, eventCardText, fightCardText, fighterCardText } from "@/lib/share-card/text";

const NOW = new Date("2026-12-31T19:00:00Z");
type Fight = Parameters<typeof fightCardText>[0];
const fight = (over: Partial<Fight> = {}): Fight => ({
  status: null, winnerId: 1, method: "KO/TKO - Punches", endRound: 3, endTime: "2:02", scheduledRounds: 3,
  weightClass: "Bantamweight", isTitleFight: false, isBmfFight: false,
  eventName: "Crypto.com UFC 331: Van vs. Pantoja 2", eventDate: "2026-09-19", location: "Los Angeles, California, USA",
  red: { id: 1, name: "Marlon Vera" }, blue: { id: 2, name: "Charles Jourdain" }, ...over,
});

describe("fightCardText", () => {
  it("a KO names the winner, in the colour of the corner, and when", () => {
    expect(fightCardText(fight(), NOW)).toEqual({
      state: "result", plate: { text: "KO, gana Vera", tone: "red" }, sub: "Asalto 3, minuto 2:02",
      event: "UFC 331", names: { red: "Vera", blue: "Jourdain" }, loser: "blue",
    });
  });

  it("the blue corner wins a decision: blue plate, no minute", () => {
    const text = fightCardText(fight({ winnerId: 2, method: "U-DEC", endTime: "5:00" }), NOW);
    expect(text.plate).toEqual({ text: "Decisión, gana Jourdain", tone: "blue" });
    expect(text.sub).toBe("Tras 3 asaltos");
    expect(text.loser).toBe("red");
  });

  it("a draw and a no contest: white plate and nobody in the dark", () => {
    const draw = fightCardText(fight({ winnerId: null, method: "M-DEC" }), NOW);
    expect(draw.plate).toEqual({ text: "Empate", tone: "white" });
    expect(draw.loser).toBeNull();
    const nc = fightCardText(fight({ winnerId: null, method: "CNC" }), NOW);
    expect(nc.plate).toEqual({ text: "Sin resultado", tone: "white" });
    expect(nc.loser).toBeNull();
  });

  it("a winner without its record yet: who, and nothing made up", () => {
    const text = fightCardText(fight({ method: null, endRound: null, endTime: null }), NOW);
    expect(text.plate.text).toBe("Gana Vera");
    expect(text.sub).toBeNull();
  });

  it("before the night: the day and what is at stake", () => {
    const next = { winnerId: null, method: null, endRound: null, endTime: null, eventDate: "2027-01-16", scheduledRounds: 5, weightClass: "Featherweight" };
    expect(fightCardText(fight(next), NOW)).toMatchObject({
      state: "upcoming", plate: { text: "Sáb 16 ene", tone: "white" }, sub: "Peso pluma, 5 asaltos", loser: null,
    });
    expect(fightCardText(fight({ ...next, isTitleFight: true }), NOW).sub).toBe("Cinturón del peso pluma, 5 asaltos");
    expect(fightCardText(fight({ ...next, blue: { id: null, name: "TBD" } }), NOW).names.blue).toBe("Por confirmar");
  });

  it("cancelled wins over everything", () => {
    expect(fightCardText(fight({ status: "cancelled", winnerId: null, method: null }), NOW)).toMatchObject({
      state: "cancelled", plate: { text: "Combate cancelado", tone: "white" }, loser: null,
    });
  });
});

describe("cardDay", () => {
  it("another year is said; next January is not", () => {
    expect(cardDay("2027-01-16", NOW)).toBe("Sáb 16 ene");
    expect(cardDay("2015-12-05", NOW)).toBe("Sáb 5 dic 2015");
    expect(cardDay(null, NOW)).toBeNull();
  });
});

describe("eventCardText", () => {
  it("without a known main event, the event's name and its brand once", () => {
    const text = eventCardText(
      { name: "UFC Fight Night: TBD vs. TBD", eventDate: "2027-03-27", startTime: null, prelimsTime: null, earlyPrelimsTime: null, bouts: [] },
      NOW,
    );
    expect(text.mainFightId).toBeNull();
    expect(text.plate.text).not.toContain("UFC");
    expect(text.line).toBe("UFC Fight Night, sáb 27 mar");
  });
});

describe("fighterCardText", () => {
  type Detail = Parameters<typeof fighterCardText>[0];
  const detail = (over: object) =>
    ({
      fighter: { name: "Charles Oliveira", wins: 0, losses: 0, draws: 0, winsByKo: null, winsBySubmission: null, firstRoundFinishes: null, ...over },
      history: [],
      espnHistory: [],
    }) as unknown as Detail;

  it("no known record: neither 0-0-0 nor invented finishes", () => {
    expect(fighterCardText(detail({}))).toEqual({ first: "Charles", last: "Oliveira", record: null, finishes: null });
  });

  it("the surname goes big wherever it is written", () => {
    expect(fighterCardText(detail({ name: "Zhang Weili", wins: 26, losses: 4 }))).toMatchObject({
      first: "Weili", last: "Zhang", record: "26-4-0",
    });
  });
});
