import { describe, expect, it } from "vitest";

import { shouldSearchFighter } from "@/lib/fighter-search";

// s22 (tanda 4): /enfrentamiento's corners searched for the fighter already
// chosen from ?red=&blue=, and 300 ms later both lists opened on their own.
describe("shouldSearchFighter", () => {
  it("does not search an empty or blank box", () => {
    expect(shouldSearchFighter("", "")).toBe(false);
    expect(shouldSearchFighter("   ", "Charles Oliveira")).toBe(false);
  });

  it("does not search the name already chosen, spaces aside", () => {
    expect(shouldSearchFighter("Charles Oliveira", "Charles Oliveira")).toBe(false);
    expect(shouldSearchFighter(" Charles Oliveira ", "Charles Oliveira")).toBe(false);
  });

  it("searches what the visitor typed", () => {
    expect(shouldSearchFighter("oliv", "")).toBe(true);
    expect(shouldSearchFighter("Charles Oliveir", "Charles Oliveira")).toBe(true);
    expect(shouldSearchFighter("charles oliveira", "Charles Oliveira")).toBe(true);
  });
});
