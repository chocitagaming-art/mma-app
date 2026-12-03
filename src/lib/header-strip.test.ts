import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { headerHasStrip, isLivePage } from "./header-strip";

// [h-11] 3-dic: on /en-vivo the header's strip («Próxima 2d 02h», «Ir al
// directo») linked to the very page the visitor was on, and the page already
// carries its own ticker. The browser side (no .c1__nx on /en-vivo, still there
// on the rest) is e2e/ficha-retransmision.spec.ts's pattern; here, the rule and
// its wiring.

describe("headerHasStrip", () => {
  it("/en-vivo has no strip (it carries its ticker)", () => {
    expect(headerHasStrip("/en-vivo")).toBe(false);
    expect(headerHasStrip("/en-vivo/")).toBe(false);
  });

  it("the fighter page keeps going without it", () => {
    expect(headerHasStrip("/fighters/123")).toBe(false);
  });

  it("everywhere else the strip stays", () => {
    for (const path of ["/", "/eventos", "/eventos/42", "/fighters", "/clasificacion", "/tendencias", "/enfrentamiento"]) {
      expect(headerHasStrip(path), path).toBe(true);
    }
  });

  it("a route that only starts with the same letters is not the live page", () => {
    expect(headerHasStrip("/en-vivo-archivo")).toBe(true);
    expect(isLivePage("/en-vivo-archivo")).toBe(false);
    expect(isLivePage("/en-vivo")).toBe(true);
  });
});

describe("site-header wiring", () => {
  const src = readFileSync(new URL("../components/site-header.tsx", import.meta.url), "utf8");

  it("decides the strip with headerHasStrip(pathname), not with its own list", () => {
    expect(src).toMatch(/const fused = !headerHasStrip\(pathname\);/);
    expect(src).not.toMatch(/TICKER_ROUTES\s*[:=]/);
  });

  it("the mobile menu leaves the state line out on /en-vivo too", () => {
    expect(src).toMatch(/const onLivePage = isLivePage\(pathname\);/);
    expect(src).toMatch(/\{!onLivePage && \(live \|\| soon \|\| hasCard\) \? <div className="m1__foot">/);
  });
});
