import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// luch-13 / tend-4: no letter under 12 px (DESIGN.md). These two said 11.2 px:
// the corner's plate on a phone («Esquina roja · #8») and the «Ver» tab of the
// small thumbnails.
const LETTERS: [string, string, RegExp][] = [
  // The size lives in --cara-plate-fs since 19-dic: the plate and pel-6's spacer share it.
  ["the corner's plate on a phone", "src/app/retransmision.css", /\.cara__c \.l3\{--cara-plate-fs:([\d.]+)rem\}/],
  [
    "«Ver» on the small thumbnails",
    "src/app/tendencias/tendencias.css",
    /\.tnd \.story__img \.vm \.vm__play \{[^}]*font-size: ([\d.]+)rem/,
  ],
];

describe("letters of 12 px at least", () => {
  it.each(LETTERS)("🔴 %s", (_name, file, rule) => {
    const size = rule.exec(readFileSync(file, "utf8"))?.[1];
    expect(size).toBeDefined();
    expect(Number(size) * 16).toBeGreaterThanOrEqual(12);
  });

  // pel-6 (19-dic): the plate went to 12 px and the loser's spacer stayed at
  // .7rem, so the two names ended 1.4 px apart. Both must read the one variable.
  it("the corner's plate and pel-6's spacer read the same size", () => {
    const css = readFileSync("src/app/retransmision.css", "utf8");
    expect(css).toMatch(/\.cara__c \.l3 \.plate\{font-size:var\(--cara-plate-fs\)\}/);
    expect(css).toMatch(/\.cara--res \.l3--lose::before\{[^}]*font-size:var\(--cara-plate-fs\)\}/);
  });
});
