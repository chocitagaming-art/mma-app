import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// h-10 (the owner, 2-dic, option 3 «Pestaña en la esquina»): no octagon on any
// ▶ of the web. The video monitors (.vm: /tendencias and the weigh-ins) and
// the Shorts' monitor of the ticker get a white «▶ Ver» tab in the
// bottom-left corner, with the plates' diagonal cut. Read from the sources:
// the shapes are CSS.

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule (selector list → body) of a sheet whose selector mentions `token`. */
function rules(css: string, token: string): { sel: string; body: string }[] {
  return [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ sel: m[1].trim(), body: m[2] }))
    .filter((r) => r.sel.includes(token));
}

const SHEETS = [
  { name: "tendencias.css", css: read("../app/tendencias/tendencias.css"), root: ".tnd" },
  { name: "pesaje.css", css: read("./pesaje.css"), root: ".wib" },
];

describe("the video monitor's ▶ (YouTubeFacade look=\"monitor\")", () => {
  it("the facade draws the tab, not the octagon", () => {
    const facade = read("./youtube-facade.tsx");
    expect(facade).not.toMatch(/className="oct"/);
    expect(facade).toMatch(/<span className="vm__play" aria-hidden="true">/);
    expect(facade).toContain("<span>Ver</span>");
  });

  for (const { name, css, root } of SHEETS) {
    it(`${name}: no .oct rule is left, and the tab is a corner tab with the diagonal cut`, () => {
      expect(rules(css, ".oct"), "an .oct rule is left").toEqual([]);
      const tab = rules(css, ".vm .vm__play").find((r) => r.sel === `${root} .vm .vm__play`);
      expect(tab, "no tab rule").toBeDefined();
      expect(tab!.body).toMatch(/left:\s*0/);
      expect(tab!.body).toMatch(/bottom:\s*0/);
      expect(tab!.body).toMatch(/clip-path:\s*polygon\(0 0, 100% 0, calc\(100% - \d+px\) 100%, 0 100%\)/);
      expect(tab!.body).not.toMatch(/cut-oct|tally|translate/);
    });
  }
});

describe("the Shorts' monitor (ticker-shorts.tsx, retransmision.css §8)", () => {
  const css = read("../app/retransmision.css");
  it("the .mon__play is the corner tab: no octagon cut", () => {
    const play = rules(css, ".mon__play");
    expect(play.length).toBeGreaterThan(0);
    for (const r of play) expect(r.body, r.sel).not.toMatch(/cut-oct/);
    const base = play.find((r) => r.sel === ".mon__play")!;
    expect(base.body).toMatch(/left:0;bottom:0/);
  });
  it("the face says «Ver» next to the ▶", () => {
    const face = read("./broadcast/ticker-shorts.tsx");
    expect(face).toMatch(/<span className="mon__play" aria-hidden="true">\s*<PlayIcon \/>\s*<span>Ver<\/span>/);
  });
});
