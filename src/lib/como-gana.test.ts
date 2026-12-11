import { describe, expect, it } from "vitest";

import { dominantMethod, type WinMethod } from "@/lib/como-gana";
import { finishHeadline } from "@/lib/ficha-view";

// d-7 «A + C» (T4, D4 + crítica A8): «Cómo gana» paints in red the way he wins
// MOST, computed ONCE from the CAREER figures (the ones finishHeadline uses),
// and that one method is red in both bars and in the legend.

describe("dominantMethod", () => {
  it("(10, 22, 5) → sub: Oliveira's submissions", () => {
    expect(dominantMethod({ ko: 10, sub: 22, dec: 5 })).toBe("sub");
  });

  it("(2, 1, 9) → dec: a decision fighter gets his decisions in red (D4)", () => {
    expect(dominantMethod({ ko: 2, sub: 1, dec: 9 })).toBe("dec");
  });

  it("(11, 0, 2) → ko", () => {
    expect(dominantMethod({ ko: 11, sub: 0, dec: 2 })).toBe("ko");
  });

  it("ties break KO, then submission, then decision", () => {
    expect(dominantMethod({ ko: 3, sub: 3, dec: 1 })).toBe("ko");
    expect(dominantMethod({ ko: 1, sub: 4, dec: 4 })).toBe("sub");
    expect(dominantMethod({ ko: 4, sub: 0, dec: 4 })).toBe("ko");
    expect(dominantMethod({ ko: 2, sub: 2, dec: 2 })).toBe("ko");
  });

  it("no victories → null: nothing in red", () => {
    expect(dominantMethod({ ko: 0, sub: 0, dec: 0 })).toBeNull();
  });

  it("agrees with finishHeadline on every career breakdown (one way of winning, one red)", () => {
    const how: Record<WinMethod, string> = { ko: "por KO", sub: "por sumisión", dec: "a los puntos" };
    let checked = 0;
    for (let wins = 1; wins <= 14; wins += 1) {
      for (let ko = 0; ko <= wins; ko += 1) {
        for (let sub = 0; ko + sub <= wins; sub += 1) {
          const headline = finishHeadline({ winsByKo: ko, winsBySubmission: sub, firstRoundFinishes: null }, wins);
          const dominant = dominantMethod({ ko, sub, dec: wins - ko - sub });
          expect(headline, `${ko}/${sub}/${wins}`).not.toBeNull();
          expect(dominant, `${ko}/${sub}/${wins}`).not.toBeNull();
          expect(headline!.text, `${ko}/${sub}/${wins}`).toMatch(new RegExp(`, ${how[dominant!]}$`));
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
  });
});
