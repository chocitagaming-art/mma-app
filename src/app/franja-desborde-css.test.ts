import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 4-dic: on a phone the header strip's hidden «Ir al directo» (.c1__got) became a 1 px absolute box
// with no left/top, so it stayed at its static x (≈542 px) outside .c1__strip's clip and the whole
// page measured 543 px wide at 390 whenever the strip was on («Mañana hay velada», «En directo»).
const css = readFileSync(join(__dirname, "retransmision.css"), "utf8");

describe("header strip on a phone: the visually hidden texts do not widen the page", () => {
  it("≤ 640 px, .c1__venue and .c1__got are pinned with left:0 and top:0", () => {
    const rule = css.match(/@media \(max-width:640px\)\{\.c1__venue,\.c1__got\{([^}]*)\}\}/);
    expect(rule, "the ≤ 640 px rule that hides the venue and «Ir al directo»").not.toBeNull();
    expect(rule![1]).toMatch(/position:absolute/);
    expect(rule![1]).toMatch(/(^|;)left:0(;|$)/);
    expect(rule![1]).toMatch(/(^|;)top:0(;|$)/);
  });
});
