import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// d-9 «todo negro» (owner, 8-dic-2026): the site is dark only. <html> is
// rendered with class="dark" by the server (layout.tsx), next-themes is gone,
// and the light theme's CSS was removed afterwards [d-9]. Anything that only
// paints when the page is NOT dark is dead code: it can never match, and it
// misleads whoever reads it into thinking there is a light theme to keep in
// step. This test reads every hand-written stylesheet under src/ and fails if a
// light-only rule comes back.
//
// The before/after proof of that removal (same harness DOM, compiled CSS of
// HEAD vs the branch, every computed value and a pixel screenshot in Chromium
// and WebKit at 1440 and 390) is described in the commit message.

const SRC = fileURLToPath(new URL("..", import.meta.url));

function sheets(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sheets(full));
    else if (entry.name.endsWith(".css")) out.push(full);
  }
  return out;
}

/** The sheet without its comments: a comment may still talk about the old theme. */
function code(file: string): string {
  return readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
}

const FILES = sheets(SRC);

// Each pattern is a selector or query that only applies to a light page.
const LIGHT_ONLY: Array<[string, RegExp]> = [
  ["a `:not(.dark)` selector", /:not\(\s*\.dark\s*\)/],
  ["a `prefers-color-scheme: light` query", /prefers-color-scheme\s*:\s*light/],
  ["a `[data-theme=light]` selector", /\[data-theme\s*=\s*["']?light/],
  ["a `.light` theme class", /(^|[\s,>+~(])\.light(?![\w-])/m],
  ["`color-scheme: light`", /color-scheme\s*:\s*light/],
];

describe("d-9 · no light-theme CSS left (the site is dark only)", () => {
  it("finds the stylesheets", () => {
    expect(FILES.length).toBeGreaterThan(20);
    expect(FILES.some((f) => f.endsWith(`app${path.sep}globals.css`))).toBe(true);
  });

  for (const [what, pattern] of LIGHT_ONLY) {
    it(`no sheet has ${what}`, () => {
      const hits = FILES.filter((f) => pattern.test(code(f))).map((f) => path.relative(SRC, f));
      expect(hits).toEqual([]);
    });
  }

  // `.dark x { … }` overriding a plain `x { … }` was the other half of the
  // light theme: with <html class="dark"> always on, the plain rule was dead.
  // The two were folded into one. Only globals.css had them.
  it("globals.css has no `.dark <descendant>` override left", () => {
    const globals = code(path.join(SRC, "app", "globals.css"));
    expect(globals).not.toMatch(/(^|[\s,}])\.dark\s+[^\s{,][^{]*\{/m);
  });

  it("the palette is declared on :root (and on .dark, which a few sections carry)", () => {
    const globals = code(path.join(SRC, "app", "globals.css"));
    expect(globals).toMatch(/:root,\s*\.dark\s*\{[^}]*--background:\s*#0b0b0d;/);
  });
});
