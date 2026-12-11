import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// d-7 «A + C» (T0, cimientos): the page is cut into sections and each section
// of the new design gets its own stylesheet, so T1-T8 can be built in parallel
// without touching a shared file. All of them inside @layer components (an
// unlayered rule would beat every Tailwind utility, whatever the order) and
// imported AFTER ficha.css (same layer: the later file wins).

const dir = join(process.cwd(), "src/app/fighters/[id]");
const read = (file: string) => readFileSync(join(dir, file), "utf8");
const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const SECTIONS = ["cabecera", "proximo", "rendimiento", "como-gana", "silueta", "ranking", "historial", "noticias"];

describe("ficha-ac-<sección>.css", () => {
  // Born empty in T0; each task (T1-T8) fills its own. What holds for all of
  // them: one @layer components block, every rule under .ficha, no new hex
  // (#fff is the system's letter on a red/blue fill, as in .plate--tally:
  // the critique's «color:#fff» for the V of the history and the dominant
  // method, ≈5.5:1 on --tally-fill).
  it.each(SECTIONS)("ficha-ac-%s.css exists, all inside one @layer components, every rule under .ficha", (section) => {
    const file = join(dir, `ficha-ac-${section}.css`);
    expect(existsSync(file), file).toBe(true);
    const css = noComments(readFileSync(file, "utf8"));
    expect(css.trim()).toMatch(/^@layer components \{[\s\S]*\}$/);
    expect(css.match(/@layer/g)).toHaveLength(1);
    const selectors = (css.match(/[^{}]+(?=\{)/g) ?? []).map((s) => s.trim()).filter((s) => !s.startsWith("@"));
    for (const selector of selectors) {
      for (const part of selector.split(",")) expect(part.trim(), selector).toMatch(/^\.ficha( |$)/);
    }
    expect(css.replace(/#fff\b/gi, "")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe("ficha.css after the integration (T9)", () => {
  // The rules of ficha.css that the section sheets replaced, or whose markup is
  // gone, are deleted, not left to be overridden: a dead rule is a trap for the
  // next one who reads the file.
  const css = noComments(read("ficha.css"));

  it.each([
    [".ficha .note--top", "no element carries it"],
    [".ficha .dbar {", "ficha-ac-rendimiento.css draws the bar (.rend .dbar, flex)"],
    [".ficha .dbar .a", "ficha-ac-rendimiento.css paints both halves"],
    [".ficha .dbar .b", "ficha-ac-rendimiento.css paints both halves"],
    [".ficha .pctl__list .meter__track", "the percentiles use .pctl__track"],
    [".ficha .seg--dec", "ficha-ac-como-gana.css: decision hollow"],
    [".ficha .seg--oth", "ficha-ac-como-gana.css: others dashed"],
    [".ficha .wbar__legend .d", "ficha-ac-como-gana.css"],
    [".ficha .wbar__legend .o", "ficha-ac-como-gana.css"],
    [".ficha .news", "the news use .nw-* (ficha-ac-noticias.css)"],
  ])("has no %s rule (%s)", (selector) => {
    expect(css).not.toContain(selector);
  });

  it("keeps the phone's one-column minis out (the mock-up keeps two: ficha-ac-rendimiento.css)", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 480px)"));
    expect(phone).not.toMatch(/\.ficha \.minis\s*\{/);
  });
});

describe("ficha-foco.css", () => {
  const css = existsSync(join(dir, "ficha-foco.css")) ? noComments(read("ficha-foco.css")) : "";

  it("is all inside one @layer components block", () => {
    expect(css.trim()).toMatch(/^@layer components \{[\s\S]*\}$/);
    expect(css.match(/@layer/g)).toHaveLength(1);
  });

  it("every rule hangs from .ficha", () => {
    const selectors = (css.match(/[^{}]+(?=\{)/g) ?? []).map((s) => s.trim()).filter((s) => !s.startsWith("@"));
    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      for (const part of selector.split(",")) expect(part.trim(), selector).toMatch(/^\.ficha( |$)/);
    }
  });

  it("holds the common pieces: the band, its tones, the foco figure, the blue hatch and the swatches", () => {
    for (const piece of [
      ".ficha .foco-cifra",
      ".foco-cifra--key",
      ".foco-cifra--blue",
      ".foco-cifra--belt",
      ".foco-cifra--plain",
      ".foco-cifra--duel",
      ".foco-cifra--bare",
      ".ficha .num-foco",
      ".ficha .hb",
      ".ficha .sw--r",
      ".ficha .sw--b",
      ".ficha .titular b.t-blue",
    ]) {
      expect(css, piece).toContain(piece);
    }
  });

  it("the --n-foco token lives only on .ficha (the three figure sizes of the system stay three elsewhere)", () => {
    expect(css).toMatch(/\.ficha\s*\{[^}]*--n-foco:\s*clamp\(84px,\s*9vw,\s*128px\)/);
    // a flat plate, never a gradient (axe cannot measure contrast on one: D5)
    expect(css).not.toMatch(/linear-gradient\(90deg/);
    // only the system's tokens: no new hex
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe("page.tsx: data and order only", () => {
  const page = read("page.tsx");

  it("imports ficha-foco.css and the eight section sheets after ficha.css, in that order", () => {
    const at = (file: string) => page.indexOf(`import "./${file}";`);
    expect(at("ficha.css")).toBeGreaterThan(-1);
    const order = ["ficha.css", "ficha-foco.css", ...SECTIONS.map((s) => `ficha-ac-${s}.css`)].map(at);
    for (const position of order) expect(position).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("each section lives in secciones/, and the page draws none of their rows", () => {
    for (const file of [...SECTIONS, "conoce"]) {
      expect(existsSync(join(dir, "secciones", `${file}.tsx`)), file).toBe(true);
    }
    expect(page).not.toMatch(/renderHistoryRow|function Meter|function WinBar|className="fh__/);
  });
});
