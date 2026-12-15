import { describe, expect, it } from "vitest";

import { ufcUpdatedDate } from "@/lib/ufc-updated-date";

// [dat-1] The Meta's date is ufc.com's own («Last updated: Saturday, Dec. 12»),
// not the day we collected it (snapshot_date, 15-dic). The year is the
// snapshot's, or the one before when that day would fall after the snapshot.

describe("ufcUpdatedDate", () => {
  it("«Last updated: Saturday, Dec. 12» recogido el 15-dic: 12 de diciembre de ese año", () => {
    expect(ufcUpdatedDate("Last updated: Saturday, Dec. 12", "2026-12-15")).toBe("2026-12-12");
  });

  it("el mismo día que se recoge: ese día", () => {
    expect(ufcUpdatedDate("Last updated: Saturday, Dec. 12", "2026-12-12")).toBe("2026-12-12");
  });

  it("sin punto, con el mes entero, en minúsculas o con «Sept.»", () => {
    expect(ufcUpdatedDate("Last updated: Tuesday, Dec 9", "2026-12-15")).toBe("2026-12-09");
    expect(ufcUpdatedDate("Last updated: Monday, December 1", "2026-12-15")).toBe("2026-12-01");
    expect(ufcUpdatedDate("last updated: tuesday, nov. 3", "2026-12-15")).toBe("2026-11-03");
    expect(ufcUpdatedDate("Last updated: Saturday, Sept. 5", "2026-12-15")).toBe("2026-09-05");
    expect(ufcUpdatedDate("Last updated: Saturday, Sep. 5", "2026-12-15")).toBe("2026-09-05");
    expect(ufcUpdatedDate("Last updated: Wednesday, June 3", "2026-12-15")).toBe("2026-06-03");
    expect(ufcUpdatedDate("Last updated: Wednesday, July 1", "2026-12-15")).toBe("2026-07-01");
  });

  it("cambio de año: «Dec. 30» recogido el 2 de enero es del año anterior", () => {
    expect(ufcUpdatedDate("Last updated: Wednesday, Dec. 30", "2027-01-02")).toBe("2026-12-30");
    expect(ufcUpdatedDate("Last updated: Thursday, Jan. 1", "2027-01-02")).toBe("2027-01-01");
  });

  it("29 de febrero: el del año que lo tiene", () => {
    expect(ufcUpdatedDate("Last updated: Thursday, Feb. 29", "2028-03-02")).toBe("2028-02-29");
  });

  it("si no se puede leer, la fecha en que se recogió", () => {
    expect(ufcUpdatedDate(null, "2026-12-15")).toBe("2026-12-15");
    expect(ufcUpdatedDate(undefined, "2026-12-15")).toBe("2026-12-15");
    expect(ufcUpdatedDate("", "2026-12-15")).toBe("2026-12-15");
    expect(ufcUpdatedDate("Last updated: recently", "2026-12-15")).toBe("2026-12-15");
    expect(ufcUpdatedDate("Last updated: Saturday, Foo. 12", "2026-12-15")).toBe("2026-12-15");
    // A day that does not exist.
    expect(ufcUpdatedDate("Last updated: Monday, Feb. 30", "2026-12-15")).toBe("2026-12-15");
    expect(ufcUpdatedDate("Last updated: Monday, Dec. 0", "2026-12-15")).toBe("2026-12-15");
    // «Mayday» is no May.
    expect(ufcUpdatedDate("Last updated: Mayday 3", "2026-12-15")).toBe("2026-12-15");
  });
});
