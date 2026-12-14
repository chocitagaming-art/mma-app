import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// luch-13 / tend-4: no letter under 12 px (DESIGN.md). These two said 11.2 px:
// the corner's plate on a phone («Esquina roja · #8») and the «Ver» tab of the
// small thumbnails.
const LETTERS: [string, string, RegExp][] = [
  ["the corner's plate on a phone", "src/app/retransmision.css", /\.cara__c \.l3 \.plate\{font-size:([\d.]+)rem\}/],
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
});
