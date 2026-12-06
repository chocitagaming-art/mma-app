import { describe, expect, expectTypeOf, it } from "vitest";

import { SEALING_MAX_MS } from "@/lib/live-event";
import {
  RESULT_MAX_MS,
  RESULT_MIN_AFTER_WINNER_MS,
  type LivePageState,
  type LiveRow,
  type LiveView,
} from "@/lib/live-view-types";

// The shared contract of /en-vivo (tanda 6b, wave 0). The types are checked by
// tsc (npx tsc --noEmit runs over the tests too); the constant, here.

describe("live-view-types: the contract", () => {
  it("D9b (the owner, 6-dic): «resultado» lasts 5 minutes from the end, with a floor of 3 after the winner", () => {
    expect(RESULT_MAX_MS).toBe(5 * 60_000);
    expect(RESULT_MIN_AFTER_WINNER_MS).toBe(3 * 60_000);
  });

  it("the floor is shorter than the 5 min: a fast winner keeps the owner's 5", () => {
    expect(RESULT_MIN_AFTER_WINNER_MS).toBeLessThan(RESULT_MAX_MS);
    // Not «outlasts sealing» any more (D9 had 15 > 10): a winner that lands
    // late is covered by the floor, counted from the first 'post'.
    expect(SEALING_MAX_MS).toBe(10 * 60_000);
  });

  it("the seven page states, and a row says whether ESPN confirmed it (amendment 2)", () => {
    expectTypeOf<LivePageState>().toEqualTypeOf<
      "sin" | "previa" | "combate" | "sellando" | "resultado" | "entre" | "terminado"
    >();
    expectTypeOf<LiveRow["confirmed"]>().toEqualTypeOf<boolean>();
    expectTypeOf<LiveView["refreshSeconds"]>().toEqualTypeOf<20 | 90 | null>();
    // D9b: the fight after the result, for «A continuación» (only in «resultado»).
    expectTypeOf<LiveView["upNext"]>().toEqualTypeOf<LiveRow | null | undefined>();
  });
});
