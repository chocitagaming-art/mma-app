import { describe, expect, it } from "vitest";

import { pilotOnAir } from "@/lib/pilot-on-air";

// t6-9: the logo's pilot blinks like a camera's «● REC» only while a card is on air.
describe("pilotOnAir", () => {
  it("lights the REC while the card is live", () => {
    expect(pilotOnAir("live")).toBe(true);
  });

  it("keeps the pilot still in the 24 h before the card", () => {
    expect(pilotOnAir("pre")).toBe(false);
  });

  it("keeps the pilot still with no card", () => {
    expect(pilotOnAir("none")).toBe(false);
  });

  it("keeps the pilot still before /api/live/now answers", () => {
    expect(pilotOnAir(undefined)).toBe(false);
  });
});
