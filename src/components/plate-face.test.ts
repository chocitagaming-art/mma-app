import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PlateFace } from "@/components/plate-face";
import { hasBackdrop } from "@/lib/local-headshots";

const CUT = "https://a.espncdn.com/i/headshots/mma/players/full/3155420.png";
const UFC =
  "https://www.ufc.com/images/styles/event_results_athlete_headshot/s3/2026-05/LOPES_DIEGO_05-09.png?itok=abc";
const html = (
  name: string,
  headshotUrl: string | null,
  corner: "red" | "blue" | "none" = "red",
  extra: Partial<ComponentProps<typeof PlateFace>> = {},
) => renderToStaticMarkup(createElement(PlateFace, { name, headshotUrl, corner, className: "x", ...extra }));

describe("PlateFace [n-21]", () => {
  it("the bust on the plate of its corner, hidden from screen readers (the name is beside it)", () => {
    const out = html("Yair Rodriguez", CUT, "blue");
    expect(out).toMatch(/^<span class="pf pf--blue x" aria-hidden="true"><span class="pf__cut">/);
    expect(out).toContain("object-contain object-bottom");
    expect(html("Brandon Moreno", CUT, "none")).toContain('class="pf pf--none x"');
  });

  it("no photo: the silhouette, cut out too", () => {
    const out = html("Nadie Conocido", null);
    expect(out).toContain("silhouette-headshot-male.webp");
    expect(out).not.toContain("pf--full");
  });

  it("a photo with a backdrop fills the whole plate", () => {
    const out = html("Farman Hasanov", null);
    expect(out).toContain("farman-hasanov.jpg");
    expect(out).toContain('class="pf pf--red pf--full x"');
    expect(out).toContain("object-cover object-top");
    expect(out).not.toContain("object-contain");
  });

  it("dim: the loser, or the one not picked", () => {
    expect(html("Yair Rodriguez", CUT, "red", { dim: true })).toContain('class="pf pf--red pf--dim x"');
    expect(html("Yair Rodriguez", CUT)).not.toContain("pf--dim");
  });

  it("the stored copy by default; «hd» offers the original too, for the width the caller paints", () => {
    const base = html("Diego Lopes", UFC);
    expect(base).toContain("event_results_athlete_headshot");
    expect(base).not.toContain(" 500w");
    const hd = html("Diego Lopes", UFC, "blue", { quality: "hd", sizes: "167px" });
    expect(hd).toMatch(/srcset="[^"]* 256w, https:\/\/www\.ufc\.com\/images\/2026-05\/[^"]* 500w"/i);
    expect(hd).toContain('sizes="167px"');
    // 112 px is the tallest box: 1.6 × 112
    expect(html("Diego Lopes", UFC, "blue", { quality: "hd" })).toContain('sizes="180px"');
  });

  // The owner, 13-dic: «cuidado con las líneas que parece que le corta el cuello».
  it("nothing is drawn in front of the bust: no frame, no rule, only the plate behind it", () => {
    const css = readFileSync(fileURLToPath(new URL("../app/retransmision.css", import.meta.url)), "utf8");
    const rules = [...css.matchAll(/(\.pf(?:--\w+|__cut)?(?:[ :][^{}]*)?)\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThanOrEqual(8);
    for (const [, selector, body] of rules) {
      expect(selector).not.toContain("::after");
      expect(body, selector).not.toMatch(/(?<!drop-shadow[^;]*)\b(?:border|box-shadow|outline|z-index)\b/);
    }
  });

  // The owner's iPhone, 2-ene-2027: the losers' faces went missing, or were painted in
  // another fighter's plate. iOS loses the photo when a filter on .pf__cut wraps the
  // filter of its <img>. Playwright's WebKit on Windows does not: this guards the cause.
  it("one filter per face, on the photo itself: never one wrapping another", () => {
    const css = readFileSync(fileURLToPath(new URL("../app/retransmision.css", import.meta.url)), "utf8");
    const filtered = [...css.matchAll(/([^{}]*\.pf(?![a-z])[^{}]*)\{([^}]*)\}/g)]
      .filter(([, , body]) => /(?:^|;)\s*(?:-webkit-)?(?:backdrop-)?filter\s*:(?!\s*none)/i.test(body))
      .flatMap(([, selectors]) => selectors.replace(/\/\*[\s\S]*?\*\//g, "").split(","))
      .map((selector) => selector.trim());
    expect(filtered).toContain(".pf--dim .pf__cut img");
    for (const selector of filtered) expect(selector).toMatch(/(?:[ >]img|::?before)$/);
  });
});

describe("hasBackdrop", () => {
  it.each([
    ["Yair Rodriguez", CUT, false],
    ["Yair Rodriguez", "https://ufc.com/images/photo_galleries/188125115.jpg?VersionId=1J", true],
    ["Josh Hokit", null, false],
    ["Pat Miletich", null, true],
    ["Nadie Conocido", null, false],
  ])("%s, %s: %s", (name, url, want) => {
    expect(hasBackdrop(name, url)).toBe(want);
  });
});
