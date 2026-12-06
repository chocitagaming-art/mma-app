import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Revisión [portada] (6-dic-2026): --cabecera-h is the chrome above a page's hero,
// the strip (48) + the nav (65) + the ticker (45) = 158, and the home's stage is
// «the viewport minus this». Since [portada] the home fuses the header (no strip),
// so above its hero there are 110 px, not 158: the stage came out 48 px short
// (1366×768: photos of 610 px where 658 fit). The value follows the header: a
// fused header (.c1--fused) gives the page after it 110 px. The skeleton of
// loading.tsx (.pcarga__cx) reads the same variable, so the swap does not jump.
// Pages with the strip (/en-vivo's idle face-off) keep 158.
const css = readFileSync(join(__dirname, "retransmision.css"), "utf8");

describe("--cabecera-h follows the header: 158 with the strip, 110 when fused", () => {
  it("the token stays at 158 for the pages that draw the strip", () => {
    expect(css).toMatch(/--cabecera-h:158px;/);
  });

  it("a fused header gives the page under it 110 px (nav 65 + ticker 45)", () => {
    const rule = css.match(/\.c1--fused~main\{([^}]*)\}/);
    expect(rule, "the rule .c1--fused~main{…}").not.toBeNull();
    expect(rule![1]).toMatch(/(^|;)--cabecera-h:110px(;|$)/);
  });
});
