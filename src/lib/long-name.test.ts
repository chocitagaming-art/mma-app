import { describe, expect, it } from "vitest";

import { LONG_WORD, longestWordLength } from "@/lib/long-name";

// banderas, apellidos largos (the owner chose option 3 of banderas.html §4): the
// fighter page's h1 narrows its letters when the longest word has 11 letters or
// more. Counted on fighter.name, never on the h1's text (a homonym's h1 carries
// «· Peso Medio»).
describe("longestWordLength", () => {
  it("counts the letters of the longest word", () => {
    expect(longestWordLength("Anvarbek Daniyalbekov")).toBe(12);
    expect(longestWordLength("Zabit Magomedsharipov")).toBe(15);
    expect(longestWordLength("Mehemmedeli Osmanli")).toBe(11);
    expect(longestWordLength("Jon Jones")).toBe(5);
  });

  it("splits on hyphens and ignores punctuation", () => {
    expect(longestWordLength("Jean-Baptiste Saint-Denis")).toBe(8);
    expect(longestWordLength("Tre'ston Vines")).toBe(7);
    expect(longestWordLength("  ")).toBe(0);
  });

  it("the threshold is 11 letters", () => {
    expect(LONG_WORD).toBe(11);
  });
});
