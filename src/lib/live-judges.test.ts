import { describe, expect, it } from "vitest";

import { boutOutcome } from "@/lib/fight-result";
import { formatMethod } from "@/lib/format";
import { judgesOf, methodOf } from "@/lib/live-judges";
import type { JudgeCards } from "@/lib/live-stats";

// [n-20] The judges' cards on the night: the kind of decision comes from them.
const RED = 10;
const BLUE = 20;

function judge(red: JudgeCards, blue: JudgeCards, winnerId: number | null, method: string | null = "Decision") {
  const bout = { winnerId, method, red: { id: RED }, blue: { id: BLUE } };
  return judgesOf(
    bout,
    boutOutcome({ winnerId, method, redId: RED, blueId: BLUE }),
    { [RED]: red, [BLUE]: blue },
  );
}
const words = (j: ReturnType<typeof judge>) => (j?.method ? formatMethod(j.method) : null);

describe("judgesOf: the decision the three cards say", () => {
  it("3-0 → unanimous (UFC 335, 401936140: 29-27, 29-27, 30-27)", () => {
    const j = judge([29, 29, 30], [27, 27, 27], RED);
    expect(words(j)).toBe("Decisión unánime");
    expect(j?.votes).toBe(3);
    expect(j?.cards).toEqual([[29, 27], [29, 27], [30, 27]]);
  });

  it("2-1 → split, with the blue corner winning too", () => {
    const j = judge([29, 28, 28], [28, 29, 29], BLUE);
    expect(words(j)).toBe("Decisión dividida");
    expect(j?.votes).toBe(2);
  });

  it("2-0 and a tied card → majority", () => {
    expect(words(judge([29, 29, 28], [28, 28, 28], RED))).toBe("Decisión mayoritaria");
  });

  it("no winner and no side with two cards → the cards of a draw, with no kind of decision", () => {
    expect(judge([28, 28, 29], [28, 28, 28], null)).toEqual({ method: null, cards: [[28, 28], [28, 28], [29, 28]], votes: 0 });
    expect(judge([29, 28, 28], [28, 29, 28], null)?.method).toBeNull();
  });

  it("cards that contradict the stored winner, or the draw, are not shown", () => {
    expect(judge([29, 29, 29], [28, 28, 28], BLUE)).toBeNull();
    expect(judge([29, 28, 28], [28, 28, 28], RED)).toBeNull(); // one card and two ties is a draw
    expect(judge([29, 29, 28], [28, 28, 29], null)).toBeNull();
  });

  it("only with a decision: a KO, a no contest or no method yet never draw cards", () => {
    expect(judge([10, 10, 10], [9, 9, 9], RED, "KO/TKO")).toBeNull();
    expect(judge([10, 10, 10], [10, 10, 10], null, "NC")).toBeNull();
    expect(judge([29, 29, 29], [28, 28, 28], RED, null)).toBeNull();
  });

  it("the official kind rules: same one, the cards stay; another, they go", () => {
    expect(judge([29, 28, 28], [28, 29, 29], BLUE, "S-DEC")?.votes).toBe(2);
    expect(judge([29, 28, 28], [28, 29, 29], BLUE, "U-DEC")).toBeNull();
  });

  it("no cards, or one corner's only → null", () => {
    const bout = { winnerId: RED, method: "Decision", red: { id: RED }, blue: { id: BLUE } };
    expect(judgesOf(bout, "red", null)).toBeNull();
    expect(judgesOf(bout, "red", { [RED]: [29, 29, 29] })).toBeNull();
  });
});

describe("methodOf", () => {
  it("the cards' kind over the live «Decision»; without cards, the base's method as it is", () => {
    const judges = judge([29, 28, 28], [28, 29, 29], BLUE);
    expect(formatMethod(methodOf({ bout: { method: "Decision" }, judges }))).toBe("Decisión dividida");
    expect(methodOf({ bout: { method: "Decision" }, judges: null })).toBe("Decision");
    expect(methodOf({ bout: { method: "KO/TKO" } })).toBe("KO/TKO");
  });
});
