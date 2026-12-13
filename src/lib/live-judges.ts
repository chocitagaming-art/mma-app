import type { BoutOutcome } from "@/lib/fight-result";
import { formatMethod, isDecisionMethod } from "@/lib/format";
import type { LiveFightStats } from "@/lib/live-stats";

// [n-20] The judges' cards ESPN gives on the night itself, and the kind of
// decision they say. Until UFCStats brings its own, the base only has the bare
// «Decision» of the live loop.

export type JudgesDecision = {
  /** The kind as a UFCStats code (formatMethod says it); null for a draw. */
  method: "U-DEC" | "S-DEC" | "M-DEC" | null;
  /** One [red, blue] per judge, in ESPN's order. */
  cards: [number, number][];
  /** How many judges gave it to the winner; 0 in a draw. */
  votes: number;
};

type Bout = {
  winnerId: number | null;
  method: string | null;
  red: { id: number | null };
  blue: { id: number | null };
};

/** The cards of a decided bout; null when there are none or they say something else than the result stored. */
export function judgesOf(
  bout: Bout,
  outcome: BoutOutcome | null,
  judges: LiveFightStats["judges"] | null,
): JudgesDecision | null {
  if (!judges || !isDecisionMethod(bout.method) || outcome == null || outcome === "nc") return null;
  const red = judges[String(bout.red.id)];
  const blue = judges[String(bout.blue.id)];
  if (!red || !blue) return null;

  const cards = red.map((n, i): [number, number] => [n, blue[i]]);
  const forRed = cards.filter(([r, b]) => r > b).length;
  const forBlue = cards.filter(([r, b]) => b > r).length;
  const said = forRed >= 2 ? "red" : forBlue >= 2 ? "blue" : "draw";
  if (said !== outcome) return null;
  if (said === "draw") return { method: null, cards, votes: 0 };

  const votes = Math.max(forRed, forBlue);
  const method = votes === 3 ? "U-DEC" : forRed && forBlue ? "S-DEC" : "M-DEC";
  // The official kind rules: cards that say another one are not shown.
  const stored = formatMethod(bout.method);
  if (stored !== formatMethod("Decision") && stored !== formatMethod(method)) return null;
  return { method, cards, votes };
}

/** The method to say: the cards' kind when there are cards, else the base's. */
export function methodOf(row: { bout: { method: string | null }; judges?: JudgesDecision | null }): string | null {
  return row.judges?.method ?? row.bout.method;
}
