import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FighterFullBody } from "./fighter-full-body";

// luch-1: a legend with no full-body photo had his face in a 224 px rounded,
// bordered square floating on the stage. Now it is big, with no frame, and
// melts into the background (ficha.css .fh__face).
const stage = (headshotUrl: string | null, fullBodyUrl: string | null = null) =>
  renderToStaticMarkup(
    createElement(FighterFullBody, {
      name: "Chuck Liddell",
      headshotUrl,
      fullBodyUrl,
      division: "Light Heavyweight",
      variant: "stage",
    } as Parameters<typeof FighterFullBody>[0]),
  );

const ESPN = "https://a.espncdn.com/i/headshots/mma/players/full/2335484.png";

describe("the figure of the fighter page without a full-body photo", () => {
  it("🔴 a cut-out face: big, no frame and no rounded corners", () => {
    const html = stage(ESPN);
    expect(html).toContain('class="fh__frame fh__frame--face"');
    expect(html).toContain('class="fh__face"');
    expect(html).not.toMatch(/rounded|border|\bring-/);
  });

  it("🔴 a photo with its own background fades on its four sides", () => {
    expect(stage("https://mmastatus.app/fighters/dan-severn.jpg")).toContain('class="fh__face fh__face--full"');
  });

  it("the fade is in the sheet: two masks intersected, and no corner radius", () => {
    const css = readFileSync("src/app/fighters/[id]/ficha.css", "utf8");
    const rule = css.match(/\.ficha \.fh__face\s*\{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("mask-composite: intersect");
    expect(rule).not.toContain("radius");
  });
});
