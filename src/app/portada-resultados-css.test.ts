import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// portada-res (decision 9 of 1-dic-2026): the main event winner's photo only
// from 901 px; on a phone and a tablet the figure is display:none, so the lazy
// <img> is never downloaded and the phone's page keeps its layout. The real
// geometry and the network are e2e/portada-cartelera.spec.ts («portada-res»).

const css = readFileSync(fileURLToPath(new URL("./portada-resultados.css", import.meta.url)), "utf8");
const page = readFileSync(fileURLToPath(new URL("./page.tsx", import.meta.url)), "utf8");

/** The text of the `@media (min-width: 901px) {…}` block (balanced braces). */
function desktopBlock(): string {
  const start = css.indexOf("@media (min-width: 901px) {");
  if (start < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  return "";
}

describe("portada-resultados.css", () => {
  it("the figure is hidden by default and shown only inside the ≥ 901 px block", () => {
    const desktop = desktopBlock();
    expect(desktop).not.toBe("");
    const outside = css.replace(desktop, "");
    expect(outside).toMatch(/\.hres \.rh__win \{\s*display: none;\s*\}/);
    expect(outside).not.toMatch(/\.rh__win \{[^}]*display: (grid|block|flex)/);
    expect(desktop).toMatch(/\.hres \.rh__win \{[^}]*display: grid;/);
    expect(desktop).toContain("grid-template-columns: minmax(0, 1fr) 250px 340px");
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
      .filter((s) => s && !/^(from|to|@|\d)/.test(s) && !s.startsWith("media") && !s.startsWith("layer") && !s.startsWith("keyframes"));
    expect(selectors.length).toBeGreaterThan(10);
    for (const sel of selectors) for (const part of sel.split(",")) expect(part.trim(), sel).toMatch(/^\.hres /);
  });

  it("the home imports it (page.tsx), not retransmision.css", () => {
    expect(page).toContain('import "./portada-resultados.css";');
  });

  // h-13 (2-dic): /en-vivo's «Así acabó la última» is a .hres section too and takes the winner
  // figure from this sheet. The .hres scope above is what keeps /eventos/[id] untouched, so only
  // the two .hres sections may draw that class.
  it("/en-vivo imports it too, and only the home's «Resultados» and /en-vivo's recap draw .hres", () => {
    const live = readFileSync(fileURLToPath(new URL("./en-vivo/page.tsx", import.meta.url)), "utf8");
    expect(live).toMatch(/^import "\.\.\/portada-resultados\.css";$/m);
    const root = fileURLToPath(new URL("..", import.meta.url));
    const drawers = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx$/.test(f) && !/\.test\./.test(f))
      .filter((f) => /className=\{?["`][^"`]*\bhres\b/.test(readFileSync(join(root, f), "utf8")))
      .map((f) => f.replace(/\\/g, "/"))
      .sort();
    expect(drawers).toEqual(["components/home/last-event-section.tsx", "components/live/live-idle.tsx"]);
  });
});
