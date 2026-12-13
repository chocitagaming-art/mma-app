import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PlateFace } from "@/components/plate-face";
import { hasBackdrop } from "@/lib/local-headshots";

const CUT = "https://a.espncdn.com/i/headshots/mma/players/full/3155420.png";
const html = (name: string, headshotUrl: string | null, corner: "red" | "blue" | "none" = "red") =>
  renderToStaticMarkup(createElement(PlateFace, { name, headshotUrl, corner, className: "x" }));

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
