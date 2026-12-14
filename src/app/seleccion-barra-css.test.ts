import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { blend, contrastRatio, extractBlock } from "@/lib/contrast";

// glob-8 (14-dic-2026): the selected text and the scrollbar wear the site's
// colours, in globals.css. Both must be readable / visible, and the rule must
// not change the bar's width (a thinner bar moves every page sideways).
const GLOBALS = readFileSync("src/app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = extractBlock(readFileSync("src/app/retransmision.css", "utf8"), ":root") ?? "";
const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]+)`, "i").exec(TOKENS)![1];

describe("the browser's own surfaces", () => {
  it("::selection: a wash that leaves every text readable on its own background (4.5:1)", () => {
    const rule = /::selection\s*{([^}]*)}/.exec(GLOBALS)![1];
    expect(rule).toMatch(/background:\s*var\(--sel\)/);
    // One text colour for everything would be unreadable on the light plates.
    expect(rule).not.toMatch(/(^|[;\s])color:/);
    const [r, g, b, alpha] = /--sel:rgba\((\d+),(\d+),(\d+),([\d.]+)\)/.exec(TOKENS)!.slice(1).map(Number);
    const wash = `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
    for (const [ink, under] of [
      ["--air-ink", "--air-bg"],
      ["--air-ink-2", "--air-bg"],
      ["--air-ink", "--air-plate"],
      ["--air-bg", "--air-ink"], // the light plates: the winner's name
    ]) {
      const selected = blend(wash, token(under), alpha)!;
      expect(contrastRatio(token(ink), selected), `${ink} sobre ${under}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the scrollbar: a thumb that is seen on its track (3:1), and only its colours", () => {
    const [, thumb, track] = /scrollbar-color:\s*var\((--[\w-]+)\)\s+var\((--[\w-]+)\);/.exec(GLOBALS)!;
    expect(contrastRatio(token(thumb), token(track))).toBeGreaterThanOrEqual(3);
    expect(GLOBALS).not.toMatch(/html\s*{[^}]*scrollbar-(width|gutter)/);
    // It inherits: without this, every element of the page would carry it.
    expect(GLOBALS).toMatch(/body\s*{\s*scrollbar-color:\s*auto;/);
  });
});
