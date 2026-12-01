import { describe, expect, it } from "vitest";

import { p4pHeadline, type P4PHeadlineFighter } from "@/lib/p4p-headline";

// The headline of each pound-for-pound tab, written from the data
// (final/v2/portada.html §7, DESIGN.md §7): «Cinco de los seis primeros llevan
// cinturón» / «Harrison manda con 20-1-0».

const f = (name: string, isChampion: boolean, record = [20, 1, 0]): P4PHeadlineFighter => ({
  name,
  isChampion,
  wins: record[0],
  losses: record[1],
  draws: record[2],
});

const men = [
  f("Islam Makhachev", true, [29, 1, 0]),
  f("Alexander Volkanovski", true),
  f("Petr Yan", true),
  f("Justin Gaethje", true),
  f("Ilia Topuria", false),
  f("Joshua Van", true),
];

describe("p4pHeadline", () => {
  it("cinturones: with two or more champions it counts the belts, the count in gold", () => {
    expect(p4pHeadline(men, { female: false, source: "ranking" })).toEqual([
      { b: "Cinco", tone: "belt" },
      " de los seis primeros llevan cinturón",
    ]);
  });

  it("cinturones-femenino: the same sentence in the feminine", () => {
    const women = [f("Kayla Harrison", true), f("Zhang Weili", false), f("Valentina Shevchenko", true)];
    expect(p4pHeadline(women, { female: true, source: "ranking" })).toEqual([
      { b: "Dos", tone: "belt" },
      " de las tres primeras llevan cinturón",
    ]);
  });

  it("lider: with fewer than two champions, the number one and her record", () => {
    const women = [f("Kayla Harrison", false, [20, 1, 0]), f("Zhang Weili", true, [26, 4, 0])];
    expect(p4pHeadline(women, { female: true, source: "ranking" })).toEqual([
      "Harrison manda con ",
      { b: "20-1-0" },
    ]);
  });

  it("plan-b: the «most fights» fallback is no ranking, so it says nothing", () => {
    expect(p4pHeadline(men, { female: false, source: "most-fights" })).toBeNull();
  });

  it("sin-record: a leader without a record (0-0-0) gives no headline", () => {
    expect(p4pHeadline([f("Nadie Nuevo", false, [0, 0, 0])], { female: false, source: "ranking" })).toBeNull();
  });

  it("vacio: no fighters, no headline", () => {
    expect(p4pHeadline([], { female: false, source: "ranking" })).toBeNull();
  });

  it("mas-de-seis: past six the numbers go in figures", () => {
    const many = Array.from({ length: 8 }, (_, i) => f(`Uno Dos${i}`, true));
    expect(p4pHeadline(many, { female: false, source: "ranking" })).toEqual([
      { b: "8", tone: "belt" },
      " de los 8 primeros llevan cinturón",
    ]);
  });
});
