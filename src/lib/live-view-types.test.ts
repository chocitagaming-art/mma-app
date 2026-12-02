import { describe, expect, expectTypeOf, it } from "vitest";

import { SEALING_MAX_MS } from "@/lib/live-event";
import {
  RESULT_MAX_MS,
  type LivePageState,
  type LiveRow,
  type LiveView,
} from "@/lib/live-view-types";

// The shared contract of /en-vivo (tanda 6b, wave 0). The types are checked by
// tsc (npx tsc --noEmit runs over the tests too); the constant, here.

describe("live-view-types: the contract", () => {
  it("D9: «resultado» lasts 15 minutes at most from endedAt", () => {
    expect(RESULT_MAX_MS).toBe(15 * 60_000);
  });

  it("«resultado» outlasts «sellando» (D8), or the winner would never be shown", () => {
    expect(RESULT_MAX_MS).toBeGreaterThan(SEALING_MAX_MS);
  });

  it("the seven page states, and a row says whether ESPN confirmed it (amendment 2)", () => {
    expectTypeOf<LivePageState>().toEqualTypeOf<
      "sin" | "previa" | "combate" | "sellando" | "resultado" | "entre" | "terminado"
    >();
    expectTypeOf<LiveRow["confirmed"]>().toEqualTypeOf<boolean>();
    expectTypeOf<LiveView["refreshSeconds"]>().toEqualTypeOf<20 | 90 | null>();
  });
});
