import { describe, expect, it } from "vitest";

import { pastDayText, veladaWhen, veladaWhenSentence, veladaWhenText } from "@/lib/velada-when";

// fecha-velada (the owner, 14-dic-2026): an upcoming event says its date with
// the same words on every page. Two kinds of night: the ones that start after
// midnight in Spain (two days) and the European or Arabian afternoons (one).

const at = (startTime: string | null, eventDate: string | null = null) => ({ eventDate, startTime });

describe("veladaWhenText", () => {
  it("after midnight in Spain: the two days of the night and the hour", () => {
    expect(veladaWhenText(at("2027-01-17 01:00:00+00", "2027-01-16"))).toBe("Noche del sáb 16 al dom 17 ene ·\u00a002:00");
    // a card in Macao or Perth: Friday night in Spain
    expect(veladaWhenText(at("2027-02-06 02:00:00+00", "2027-02-06"))).toBe("Noche del vie 5 al sáb 6 feb ·\u00a003:00");
  });

  it("the same day in Spain (London, Abu Dhabi): that day alone", () => {
    expect(veladaWhenText(at("2027-03-20 20:00:00+00", "2027-03-20"))).toBe("Sáb 20 mar ·\u00a021:00");
    expect(
      veladaWhenText({ eventDate: "2026-12-05", prelimsTime: "2026-12-05 15:00:00+00", startTime: "2026-12-05 18:00:00+00" }),
      "the hour is the first bout's, not the main card's",
    ).toBe("Sáb 5 dic ·\u00a016:00");
    expect(veladaWhenText(at("2027-01-16 22:59:00+00")), "a minute before midnight").toBe("Sáb 16 ene ·\u00a023:59");
  });

  it("the nights the clocks change", () => {
    // 28-mar-2027, 02:00 → 03:00: 02:00Z is already summer time, 04:00
    expect(veladaWhenText(at("2027-03-28 02:00:00+00", "2027-03-27"))).toBe("Noche del sáb 27 al dom 28 mar ·\u00a004:00");
    expect(veladaWhenText(at("2027-03-28 00:30:00+00", "2027-03-27"))).toBe("Noche del sáb 27 al dom 28 mar ·\u00a001:30");
    // 25-oct-2026, 03:00 → 02:00: 01:00Z is winter time already, the second 02:00
    expect(veladaWhenText(at("2026-10-25 01:00:00+00", "2026-10-24"))).toBe("Noche del sáb 24 al dom 25 oct ·\u00a002:00");
    expect(veladaWhenText(at("2026-10-24 22:30:00+00", "2026-10-24"))).toBe("Noche del sáb 24 al dom 25 oct ·\u00a000:30");
  });

  it("the night that crosses the month or the year names both months", () => {
    expect(veladaWhenText(at("2026-11-01 02:00:00+00"))).toBe("Noche del sáb 31 oct al dom 1 nov ·\u00a003:00");
    expect(veladaWhenText(at("2028-01-01 02:00:00+00"))).toBe("Noche del vie 31 dic al sáb 1 ene ·\u00a003:00");
  });

  it("no hour yet: the day, no «·» hanging; no date: null", () => {
    expect(veladaWhenText(at(null, "2027-02-27"))).toBe("Sáb 27 feb");
    expect(veladaWhen(at(null, null))).toBeNull();
    expect(veladaWhenText(at(null, null))).toBeNull();
  });
});

describe("pastDayText (juez-15)", () => {
  it("the weekday and the year; no date, nothing", () => {
    expect(pastDayText("2026-11-21")).toBe("Sáb 21 nov 2026");
    expect(pastDayText("2027-01-03")).toBe("Dom 3 ene 2027");
    expect(pastDayText(null)).toBeNull();
  });
});

describe("veladaWhenSentence (inside a sentence of /ufc-hoy)", () => {
  it("«la noche del…», «el sáb…», «a la 01:00», and the day alone with no hour", () => {
    expect(veladaWhenSentence(at("2027-01-17 01:00:00+00"))).toBe("la noche del sáb 16 al dom 17 ene, a las\u00a002:00");
    expect(veladaWhenSentence(at("2027-01-17 00:00:00+00"))).toBe("la noche del sáb 16 al dom 17 ene, a la\u00a001:00");
    expect(veladaWhenSentence(at("2026-12-05 15:00:00+00"))).toBe("el sáb 5 dic, a las\u00a016:00");
    expect(veladaWhenSentence(at(null, "2027-02-27"))).toBe("el sáb 27 feb");
    expect(veladaWhenSentence(at(null, null))).toBeNull();
  });
});
