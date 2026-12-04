import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The iPhone's «sticky hover» (owner, 4-dic-2026): Safari gives a tapped element :hover and
// keeps it until the next tap elsewhere, so a tapped fight row stayed grey with the winner's
// name underlined. Tailwind's `hover:` already sits inside `@media (hover: hover)`; the
// hand-written sheets did not. The rows of results (.fr), the P4P list (.p4r) and the home's
// news and videos (.hnews, .hvids) now paint their hover only with a pointer that hovers.
// Resets (`background: none` on the skeletons, `transform: none` under reduced motion) paint
// nothing and may stay bare. retransmision.css writes `(hover:hover)`, the others
// `(hover: hover)`: both count.

/**
 * Where the braces of a sheet stop balancing (comments and strings out), or null if they do.
 * A lost «}» after `@media (hover:hover){…` would pull everything after it into the hover-only
 * query (gone from the phone) and the rules() reading would still be green (review of [hover]).
 */
function unbalanced(css: string): string | null {
  const text = css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}" && --depth < 0) return `a «}» with nothing to close, at ${i}`;
  }
  return depth === 0 ? null : `${depth} block(s) never closed`;
}

/** Every plain rule of a sheet with the at-rule preludes around it (comments out). */
function rules(css: string): { selector: string; body: string; at: string[] }[] {
  const broken = unbalanced(css);
  if (broken) throw new Error(`unbalanced braces: ${broken}`);
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: { selector: string; body: string; at: string[] }[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "{") {
      const prelude = text.slice(start, i).trim();
      if (prelude.startsWith("@")) {
        stack.push(prelude);
        start = i + 1;
      } else {
        const end = text.indexOf("}", i);
        out.push({ selector: prelude.replace(/\s+/g, " "), body: text.slice(i + 1, end).trim(), at: [...stack] });
        i = end;
        start = i + 1;
      }
    } else if (c === "}") {
      stack.pop();
      start = i + 1;
    } else if (c === ";" && text.slice(start, i).trim().startsWith("@")) {
      start = i + 1; // @import, @charset…
    }
  }
  return out;
}

const HOVER_MEDIA = /^@media\s*\(\s*hover\s*:\s*hover\s*\)$/;
/** Only resets: nothing painted, so a sticky :hover shows nothing. */
const isReset = (body: string) =>
  body
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .every((d) => /^(background|transform)\s*:\s*none$/.test(d));

/** The rules of `sheet` whose selector hovers one of `targets` and paints outside (hover: hover). */
function bareHovers(css: string, targets: RegExp): string[] {
  return rules(css)
    .filter(({ selector }) => targets.test(selector))
    .filter(({ body, at }) => !isReset(body) && !at.some((a) => HOVER_MEDIA.test(a)))
    .map(({ selector }) => selector);
}

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

const SHEETS: [string, RegExp][] = [
  ["./retransmision.css", /\.(fr|p4r):hover/],
  ["./eventos/[id]/evento.css", /\.fr:hover/],
  ["./portada-feed.css", /\.(lead|story|tv--canal):hover/],
  ["./en-vivo/directo-fila.css", /\.fr:hover/],
];

describe("the analyser (synthetic sheets first, so the guard cannot be green by construction)", () => {
  it("catches a bare hover rule and accepts both spellings of the media query", () => {
    expect(bareHovers(".fr:hover{background:red}", /\.fr:hover/)).toEqual([".fr:hover"]);
    expect(bareHovers("@media (hover:hover){.fr:hover{background:red}}", /\.fr:hover/)).toEqual([]);
    expect(bareHovers("@layer x {\n  @media (hover: hover) {\n    .fr:hover { color: red; }\n  }\n}", /\.fr:hover/)).toEqual([]);
    // another media query is not a hover guard
    expect(bareHovers("@media (max-width:900px){.fr:hover{color:red}}", /\.fr:hover/)).toEqual([".fr:hover"]);
    // a nested block after the guard closed is bare again
    expect(bareHovers("@media (hover:hover){.a{color:red}}\n.fr:hover{color:red}", /\.fr:hover/)).toEqual([".fr:hover"]);
  });

  it("refuses a sheet whose braces do not balance (a lost «}» would hide the rest from a phone)", () => {
    const missing = "@media (hover:hover){.fr:hover{background:red}\n.p4r{color:red}";
    expect(unbalanced(missing)).toBe("1 block(s) never closed");
    expect(() => bareHovers(missing, /\.fr:hover/)).toThrow(/unbalanced/);
    expect(unbalanced(".a{color:red}}")).toMatch(/nothing to close/);
    expect(unbalanced('.a::before{content:"{"} /* { */')).toBeNull();
  });

  it("lets the resets stay bare (they paint nothing)", () => {
    expect(bareHovers(".sk .fr:hover { background: none }", /\.fr:hover/)).toEqual([]);
    expect(bareHovers("@media (prefers-reduced-motion: reduce) { .a:hover img { transform: none; } }", /\.a:hover/)).toEqual([]);
    expect(bareHovers(".fr:hover { background: none; color: red }", /\.fr:hover/)).toEqual([".fr:hover"]);
  });
});

describe("no sticky hover on a phone: the rows, the P4P list and the home's news", () => {
  for (const [sheet, targets] of SHEETS) {
    it(`${sheet}: every hover that paints is inside (hover: hover)`, () => {
      const css = read(sheet);
      expect(unbalanced(css), sheet).toBeNull();
      // the sheet does have such rules: the guard reads something
      expect(rules(css).filter(({ selector }) => targets.test(selector)).length, sheet).toBeGreaterThan(0);
      expect(bareHovers(css, targets)).toEqual([]);
    });
  }

  it("the hovers that paint are still there for a mouse (nothing was deleted)", () => {
    const guarded = (sheet: string, selector: string) =>
      rules(read(sheet)).some((r) => r.selector === selector && r.at.some((a) => HOVER_MEDIA.test(a)) && !isReset(r.body));
    expect(guarded("./retransmision.css", ".fr:hover")).toBe(true);
    expect(guarded("./retransmision.css", ".hres .board .fr:hover .fr__f.win .fr__nm")).toBe(true);
    expect(guarded("./retransmision.css", ".p4r:hover .p4r__n")).toBe(true);
    expect(guarded("./retransmision.css", ".p4r:hover .p4r__name")).toBe(true);
    expect(guarded("./eventos/[id]/evento.css", ".evd .board .fr:hover .fr__f.win .fr__nm")).toBe(true);
    for (const sel of [
      ".hnews .lead:hover .lead__img img",
      ".hnews .lead:hover h3",
      ".hnews .story:hover .story__img img",
      ".hnews .story:hover h3",
      ".hvids .tv--canal:hover .tv__go .ico",
    ])
      expect(guarded("./portada-feed.css", sel), sel).toBe(true);
  });
});
