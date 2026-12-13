import { describe, expect, it } from "vitest";

import { carteleraLabel, coMainOf, panelWhen, predictLink, weekdayOfVelada } from "@/lib/home-hero";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// The home hero (s22, tanda 5, final/v2/portada.html §1): ONE red button,
// «Predecir <estelar>» with the bout already loaded (enmienda T5: without a
// card, «Predecir una pelea»), and «Ver la cartelera del sábado» beside it.

const fighter = (id: number | null, name: string): EventBoutFighter => ({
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
});

const bout = (over: Partial<EventBout>): EventBout => ({
  fightId: 1,
  weightClass: null,
  method: null,
  endRound: null,
  endTime: null,
  scheduledRounds: 3,
  winnerId: null,
  boutOrder: null,
  cardSegment: "main",
  status: null,
  isTitleFight: false,
  oddsRed: null,
  oddsBlue: null,
  red: fighter(1, "Rojo Uno"),
  blue: fighter(2, "Azul Dos"),
  ...over,
});

describe("predictLink", () => {
  it("with both corners named: the bout loaded in /enfrentamiento, by surnames", () => {
    expect(
      predictLink({ red: { id: 7090, name: "Israel Adesanya" }, blue: { id: 6914, name: "Shara Magomedov" } }),
    ).toEqual({ href: "/enfrentamiento?red=7090&blue=6914", label: "Predecir Adesanya vs Magomedov" });
  });

  it("a rival still to be named (no id) or no main event: «Predecir una pelea», empty", () => {
    const empty = { href: "/enfrentamiento", label: "Predecir una pelea" };
    expect(predictLink({ red: { id: 7090, name: "Israel Adesanya" }, blue: { id: null, name: "TBD" } })).toEqual(empty);
    expect(predictLink(null)).toEqual(empty);
  });
});

describe("weekdayOfVelada / carteleraLabel", () => {
  // 1105: prelims 15:00Z = 16:00 in Madrid, Saturday 5-dic-2026.
  const riad = { eventDate: "2026-12-05", earlyPrelimsTime: null, prelimsTime: "2026-12-05 15:00:00+00", startTime: "2026-12-05 18:00:00+00" };
  // UFC 335 in Las Vegas: the local Saturday ends on Sunday in Spain (02:00Z);
  // the day is the FIRST segment's, in Madrid: 22:00Z = 23:00 of Saturday.
  const vegas = { eventDate: "2026-12-12", earlyPrelimsTime: "2026-12-12 22:00:00+00", prelimsTime: null, startTime: "2026-12-13 02:00:00+00" };

  it("the day is the velada's in Spain, from its first segment", () => {
    expect(weekdayOfVelada(riad)).toBe("sábado");
    expect(weekdayOfVelada(vegas)).toBe("sábado");
  });

  it("«Ver la cartelera del sábado»; any other day says its own; no date, no day", () => {
    expect(carteleraLabel(riad)).toBe("Ver la cartelera del sábado");
    expect(carteleraLabel({ ...riad, prelimsTime: null, startTime: "2026-12-06 18:00:00+00" })).toBe(
      "Ver la cartelera del domingo",
    );
    expect(carteleraLabel({ eventDate: null, earlyPrelimsTime: null, prelimsTime: null, startTime: null })).toBe(
      "Ver la cartelera",
    );
  });
});

// The panel's date (final/v2/portada.html §1: «Sáb 5 dic»), the link to
// /ufc-hoy, with the first segment's time in Spain inside it (1.12).
describe("panelWhen", () => {
  it("«Sáb 5 dic» and the first segment's time in Spain", () => {
    expect(
      panelWhen({ eventDate: "2026-12-05", earlyPrelimsTime: null, prelimsTime: "2026-12-05 15:00:00+00", startTime: "2026-12-05 18:00:00+00" }),
    ).toEqual({ day: "Sáb 5 dic", time: "16:00" });
  });

  it("Las Vegas: Saturday 23:00 in Spain, its early prelims", () => {
    expect(
      panelWhen({ eventDate: "2026-12-12", earlyPrelimsTime: "2026-12-12 22:00:00+00", prelimsTime: null, startTime: "2026-12-13 02:00:00+00" }),
    ).toEqual({ day: "Sáb 12 dic", time: "23:00" });
  });

  it("after midnight: the night names its two days, the month once unless it changes", () => {
    const at = (startTime: string) =>
      panelWhen({ eventDate: null, earlyPrelimsTime: null, prelimsTime: null, startTime });
    expect(at("2027-01-17 01:00:00+00")).toEqual({ day: "Noche del sáb 16 al dom 17 ene", time: "02:00" });
    expect(at("2026-10-31 23:30:00+00")).toEqual({ day: "Noche del sáb 31 oct al dom 1 nov", time: "00:30" });
    expect(at("2027-01-16 22:00:00+00"), "before midnight, the day alone").toEqual({ day: "Sáb 16 ene", time: "23:00" });
    expect(at("2027-01-16 05:00:00+00"), "from 06:00, already its own day").toEqual({ day: "Sáb 16 ene", time: "06:00" });
  });

  it("no time: the day of event_date, no time; no date at all: null", () => {
    expect(panelWhen({ eventDate: "2026-12-05", earlyPrelimsTime: null, prelimsTime: null, startTime: null })).toEqual({
      day: "Sáb 5 dic",
      time: null,
    });
    expect(panelWhen({ eventDate: null, earlyPrelimsTime: null, prelimsTime: null, startTime: null })).toBeNull();
  });
});

describe("coMainOf", () => {
  it("the second bout of the order, never a cancelled one", () => {
    const bouts = [
      bout({ fightId: 10, boutOrder: 1 }),
      bout({ fightId: 11, boutOrder: 2, status: "cancelled" }),
      bout({ fightId: 12, boutOrder: 3 }),
    ];
    expect(coMainOf(bouts, 10)?.fightId).toBe(12);
  });

  it("without a known order there is no co-main (guessing it by id lied on 42 old cards)", () => {
    expect(coMainOf([bout({ fightId: 10 }), bout({ fightId: 11 })], 10)).toBeNull();
  });

  it("a rival still to be named does not make a co-main line", () => {
    const bouts = [bout({ fightId: 10, boutOrder: 1 }), bout({ fightId: 11, boutOrder: 2, blue: fighter(null, "TBD") })];
    expect(coMainOf(bouts, 10)).toBeNull();
  });
});
