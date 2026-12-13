import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// portada-res (decision 9 of 1-dic-2026): the main event winner's photo from
// 901 px. movil-3 (owner, 4-dic-2026, option B, it changes decision 9): on a
// phone (≤ 700 px) too, beside the headline, in a column of FIXED height; on
// the tablet (701-900) the figure is display:none, so the lazy <img> is never
// downloaded there. The real geometry and the network are
// e2e/portada-cartelera.spec.ts («portada-res», «movil-3»).

const css = readFileSync(fileURLToPath(new URL("./portada-resultados.css", import.meta.url)), "utf8");
const page = readFileSync(fileURLToPath(new URL("./(portada)/page.tsx", import.meta.url)), "utf8");

/** The text of the first `@media <query> {…}` block (balanced braces). */
function mediaBlock(query: string): string {
  const start = css.indexOf(`@media ${query} {`);
  if (start < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  return "";
}
const desktopBlock = () => mediaBlock("(min-width: 901px)");
const phoneBlock = () => mediaBlock("(max-width: 700px)");
const HOME = ".hres:not(.idle__recap)";

describe("portada-resultados.css", () => {
  it("the figure is hidden by default and shown only inside the ≥ 901 px block and the home's ≤ 700 px one", () => {
    const desktop = desktopBlock();
    const phone = phoneBlock();
    expect(desktop).not.toBe("");
    expect(phone).not.toBe("");
    const outside = css.replace(desktop, "").replace(phone, "");
    expect(outside).toMatch(/\.hres \.rh__win \{\s*display: none;\s*\}/);
    expect(outside).not.toMatch(/\.rh__win \{[^}]*display: (grid|block|flex)/);
    expect(desktop).toMatch(/\.hres \.rh__win \{[^}]*display: grid;/);
    expect(desktop).toContain("grid-template-columns: minmax(0, 1fr) 250px 340px");
    // movil-3: on a phone, only the home's section (/en-vivo's recap draws its own row)
    expect(phone).toMatch(/\.hres:not\(\.idle__recap\) \.rh__win \{[^}]*display: grid;/);
    const phoneSelectors = [...phone.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((sel) => !sel.startsWith("media"));
    expect(phoneSelectors.length).toBeGreaterThan(4);
    for (const sel of phoneSelectors) for (const part of sel.split(",")) expect(part.trim(), sel).toMatch(/^\.hres:not\(\.idle__recap\) /);
  });

  // movil-3 review (4-dic): with `height: 100%` the row followed the image, and a standing
  // photo (FighterFullBody's h-full w-auto) made the figure 764 px tall on a phone.
  it("movil-3: on a phone the photo has a FIXED height, never the image's own", () => {
    const phone = phoneBlock();
    const ph = phone.match(new RegExp(`${HOME.replace(/[.()]/g, "\\$&")} \\.rh__win \\.rh__ph \\{([^}]*)\\}`))?.[1] ?? "";
    expect(ph).toMatch(/height: clamp\(150px, 47vw, 200px\);/);
    expect(ph).not.toMatch(/height: 100%/);
    const fig = phone.match(/\.hres:not\(\.idle__recap\) \.rh__win \{([^}]*)\}/)?.[1] ?? "";
    expect(fig).not.toMatch(/min-height/);
    expect(fig).not.toMatch(/grid-template-rows: minmax\(0, 1fr\)/);
    // the headline keeps its size on a phone (h-11): no font-size in this block
    expect(phone).not.toMatch(/\.titular \{[^}]*font-size/);
  });

  // movil-3 review (4-dic): an «auto» track grew to the longest word of the name and pushed the
  // photo and the name out of the column (off a 320 px screen with «Magomedsharipov»), and the
  // headshot fallback's cap was on a square inside a wrapper that sized to it (cut 6 px a side).
  it("movil-3: the figure is the column's width, whatever the name, and so is the headshot", () => {
    const phone = phoneBlock().replace(/\/\*[\s\S]*?\*\//g, "");
    const rule = (sel: string) =>
      phone.match(new RegExp(`${(HOME + " " + sel).replace(/[.()[\]"=]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule(".rh__win")).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
    const b = rule(".rh__win figcaption b");
    expect(b).toMatch(/max-width: 100%;/);
    expect(b).toMatch(/overflow-wrap: anywhere;/);
    const shot = '.rh__win .rh__ph[data-photo-kind="headshot"] [data-testid="face-off-photo"]';
    expect(rule(shot)).toMatch(/max-width: 100%;/);
    expect(rule(`${shot} > div`)).toMatch(/max-width: 100%;/);
    expect(rule(`${shot} > div`)).toMatch(/max-height: min\(140px, clamp\(100px, 31vw, 150px\)\);/);
    // the cap is the photo column's own width
    expect(phone).toContain("grid-template-columns: minmax(0, 1fr) clamp(100px, 31vw, 150px);");
  });

  // h-11 (owner, 2-dic-2026, option 2): the headline stopped at 22ch and left a
  // gap before the winner's photo; now it grows into it, only on desktop.
  it("h-11: from 901 px the headline has no 22ch cap and grows to fill the gap before the photo", () => {
    const desktop = desktopBlock();
    expect(desktop).toMatch(/\.hres \.res-top\.res-top--win \.titular \{[^}]*max-width: none;[^}]*font-size: clamp\(2\.4rem, 3\.7vw, 3\.5rem\);/);
    expect(desktop).not.toContain("22ch");
    expect(css.replace(desktop, "")).not.toMatch(/\.titular \{[^}]*font-size/);
  });

  it("everything is scoped to the home's section (.hres): nothing leaks to /eventos/[id]", () => {
    const selectors = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((s) => s && !/^(from|to|@|\d)/.test(s) && !s.startsWith("media") && !s.startsWith("container") && !s.startsWith("layer") && !s.startsWith("keyframes"));
    expect(selectors.length).toBeGreaterThan(10);
    for (const sel of selectors) for (const part of sel.split(",")) expect(part.trim(), sel).toMatch(/^\.hres(:not\(\.idle__recap\))? /);
  });

  // [n-18] «Preliminares tempranas» is longer than «Preliminares iniciales» was: in a box of
  // 240-272 px (320-352 px phones, 904-1180 px desktops) its figure fell to a second row. There the
  // labels go at 100 % stretch and .03em (202 → 172 px, measured on the 1093).
  it("[n-18] in a narrow box the three-row split's labels are set narrower", () => {
    expect(css).toMatch(/\.hres \.acierto__split--rows \{[^}]*container: acierto-split \/ inline-size;/);
    expect(css).toMatch(
      /@container acierto-split \(max-width: 272px\) \{\s*\.hres \.acierto__split--rows dt \{\s*font-stretch: 100%;\s*letter-spacing: 0\.03em;/,
    );
  });

  it("the home imports it (page.tsx), not retransmision.css", () => {
    expect(page).toContain('import "../portada-resultados.css";');
  });

  // [d-20] (8-dic): /en-vivo's «La sala» no longer draws the home's .hres recap, so it does not
  // load this sheet either. The .hres scope above is what keeps /eventos/[id] untouched: only the
  // home's section may draw that class.
  it("only the home's «Resultados» draws .hres, and /en-vivo does not import the sheet", () => {
    const live = readFileSync(fileURLToPath(new URL("./en-vivo/page.tsx", import.meta.url)), "utf8");
    expect(live).not.toMatch(/^import "\.\.\/portada-resultados\.css";$/m);
    const root = fileURLToPath(new URL("..", import.meta.url));
    const drawers = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx$/.test(f) && !/\.test\./.test(f))
      .filter((f) => /className=\{?["`][^"`]*\bhres\b/.test(readFileSync(join(root, f), "utf8")))
      .map((f) => f.replace(/\\/g, "/"))
      .sort();
    expect(drawers).toEqual(["components/home/last-event-section.tsx"]);
  });
});
