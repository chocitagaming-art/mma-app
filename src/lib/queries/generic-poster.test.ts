import { describe, expect, it, vi } from "vitest";

// [ev-10] Until 14-dic-2026 three cards with no poster yet (1108, 1109, 1110)
// drew ufc.com's grey hexagons half a screen wide, with «Póster oficial de la
// UFC para esta velada» under them.

vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: never[]) => unknown) => fn }));

import { absolutePoster } from "@/lib/queries/events";

const SM = "https://ufc.com/images/styles/background_image_sm/s3";

describe("absolutePoster", () => {
  it("ufc.com's generic background is no poster", () => {
    expect(absolutePoster(`${SM}/image/2023-11/BACKGROUND%204.jpg?h=d1cb525d&itok=j-hXAWRP`)).toBeNull();
    expect(absolutePoster("/s3/files/image/2023-11/BACKGROUND 2.png")).toBeNull();
  });

  it("every real poster stays: they all hang from a folder called background_image_sm", () => {
    for (const url of [
      `${SM}/2026-06/062726-ufc-fight-night-fiziev-vs-torres-EVENT-ART.jpg?h=d1cb525d&itok=ulI1zANn`,
      `${SM}/2018-10/GettyImages-122327385.jpg?itok=S0P5U3hK`,
      `${SM}/image/2020-08/UFC-Vegas-6-Hero.jpg?h=d1cb525d&itok=UNDb1IYh`,
    ]) {
      expect(absolutePoster(url)).toBe(url);
    }
    expect(absolutePoster("/s3/files/2026-01/x.jpg")).toBe("https://www.ufc.com/s3/files/2026-01/x.jpg");
    expect(absolutePoster(null)).toBeNull();
  });
});
