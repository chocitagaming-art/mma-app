// d-7 «A + C» (T4): «Cómo gana» on the fighter page. ONE method in red, the
// one he wins by most over his CAREER (D4, crítica A8): computed once, from the
// same figures as finishHeadline (lib/ficha-view.ts), and applied to both bars
// (career and UFC only) and to the legend, so the red never names two methods.

export type WinMethod = "ko" | "sub" | "dec";

/** Career victories by method (decisions = wins − KO − submissions). */
export type WinCounts = { ko: number; sub: number; dec: number };

/** Ties break KO, then submission, then decision: the order of finishHeadline. */
const ORDER: WinMethod[] = ["ko", "sub", "dec"];

/** The method he wins by most, or null with no victory at all (nothing in red). */
export function dominantMethod(counts: WinCounts): WinMethod | null {
  let top: WinMethod | null = null;
  for (const method of ORDER) {
    if (counts[method] > 0 && (top === null || counts[method] > counts[top])) top = method;
  }
  return top;
}
