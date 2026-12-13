import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FocoBand } from "@/components/fighter/foco-band";
import { StrikeSilhouetteAir, StrikeSilhouetteHeadline } from "@/components/fighter/strike-silhouette-air";
import type { FighterStrikeBreakdown, FighterStrikeProfile, StrikeZoneStat } from "@/lib/types";

// d-13 · the fighter page's «Silueta de golpes» in the Retransmisión design
// (final/ficha.html §5). The page is a server component: what is tested here
// is the HTML it sends, identical on the client.

const z = (landed: number, attempted = landed): StrikeZoneStat => ({ landed, attempted });
const side = (head: number, body: number, leg: number, pos = [z(0), z(0), z(0)]): FighterStrikeBreakdown => ({
  head: z(head),
  body: z(body),
  leg: z(leg),
  distance: pos[0],
  clinch: pos[1],
  ground: pos[2],
  totalLanded: head + body + leg,
});
const EMPTY = side(0, 0, 0);
const PROFILE: FighterStrikeProfile = {
  offense: side(645, 274, 394, [z(1212, 2580), z(64, 83), z(37, 51)]),
  defense: side(609, 224, 216, [z(914, 2191), z(88, 121), z(47, 60)]),
};

const render = (profile: FighterStrikeProfile) =>
  renderToStaticMarkup(createElement(StrikeSilhouetteAir, { profile }));

describe("StrikeSilhouetteAir", () => {
  const html = render(PROFILE);

  // d-7 «A + C» (D7): the corner code of the duels. «Lanza» carries the red
  // swatch (his corner), «Recibe» the blue hatched one (the rivals').
  it("two columns, «Lanza» with the red swatch and «Recibe» with the blue one, with the figure and the positions", () => {
    expect(html).toContain('class="sil"');
    expect(html).toContain('class="sil__col sil__col--o"');
    expect(html).toContain('class="sil__col sil__col--d"');
    expect(html).toMatch(/<h3 class="sub"><span class="sw sw--r" aria-hidden="true"><\/span>Lanza<\/h3>/);
    expect(html).toMatch(/<h3 class="sub"><span class="sw sw--b" aria-hidden="true"><\/span>Recibe<\/h3>/);
    expect(html.match(/class="body" role="img"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Golpes que lanza: cabeza 49 %, cuerpo 21 %, pierna 30 %"');
    expect(html).toContain('aria-label="Golpes que recibe: cabeza 58 %, cuerpo 21 %, pierna 21 %"');
  });

  it("the real counts: totals with Spanish thousands, landed of attempted per position", () => {
    expect(html).toContain('<span class="num num-l">1.313</span>');
    expect(html).toContain('<span class="num num-l">1.049</span>');
    expect(html).toContain("conecta 1.212 de 2.580");
    expect(html).toContain("le conectan 914 de 2.191");
    expect(html).toContain("645 golpes");
    expect(html).toContain("--w:47%");
  });

  it("no old card component: no tile, no rounded corners, no mono letters, no red", () => {
    expect(html).not.toMatch(/rounded|bg-card|bg-muted|font-mono|primary|border-border/);
  });

  it("never a <div> inside a <p> (hydration)", () => {
    expect(html).not.toMatch(/<p[ >](?:(?!<\/p>)[\s\S])*<div/);
  });

  it("a side without data says so, the other one is still drawn", () => {
    const one = render({ offense: PROFILE.offense, defense: EMPTY });
    expect(one).toContain("Sin datos de los golpes que recibe.");
    expect(one.match(/class="body" role="img"/g)).toHaveLength(1);
  });

  it("a position never tried shows «sin intentos», not 0 %", () => {
    const one = render({ offense: side(10, 0, 0, [z(10, 20), z(0, 0), z(0, 0)]), defense: EMPTY });
    expect(one).toContain("sin intentos");
    expect(one).toContain('<li><b>Clinch</b><span class="tr" aria-hidden="true"><i style="--w:0%"></i></span><span class="num"></span><small>sin intentos</small></li>');
  });

  // d-7 (D7): the zone the headline speaks of is painted in its side's colour
  // on its figure: blue in «Recibe» when the figure is what he receives, red in
  // «Lanza» when it is what he lands. Only that zone, only on that figure.
  it("the headline's zone is hot on the headline's side only (here: the head he receives)", () => {
    const [offense, defense] = html.split('class="sil__col sil__col--d"');
    expect(offense).not.toContain("--hot");
    expect(defense.match(/class="body__z body__z--h body__z--hot"/g)).toHaveLength(1);
    expect(defense.match(/body__z--hot/g)).toHaveLength(1);
    expect(defense.match(/class="body__lab body__lab--hot"/g)).toHaveLength(1);
  });

  it("when what he lands stands out, the hot zone is on «Lanza»", () => {
    const lands = render({ offense: side(80, 10, 10), defense: side(50, 25, 25) });
    const [offense, defense] = lands.split('class="sil__col sil__col--d"');
    expect(offense.match(/class="body__z body__z--h body__z--hot"/g)).toHaveLength(1);
    expect(defense).not.toContain("--hot");
  });

  it("no strike at all: one empty state, no figure and no zeros", () => {
    const none = render({ offense: EMPTY, defense: EMPTY });
    expect(none).toContain('data-testid="sil-empty"');
    expect(none).not.toContain('class="sil"');
  });
});

describe("StrikeSilhouetteHeadline", () => {
  const NBSP = " ";

  // d-7 «A + C»: the section's one protagonist figure, on its banda foco
  // (FocoCifra). Blue when it is what he receives, red when it is what he
  // lands; in the lede, his figure red and the rivals' blue.
  it("a banda foco written from the data: the figure he receives in blue, the lede's figures in his and their colour", () => {
    const html = renderToStaticMarkup(createElement(StrikeSilhouetteHeadline, { profile: PROFILE }));
    expect(html).toBe(
      `<div data-testid="sil-headline"><div class="foco-cifra foco-cifra--blue"><p class="titular foco-cifra__t"><b class="num num-foco t-blue">58${NBSP}%</b><span class="foco-cifra__txt">de lo que le conectan va a la cabeza<small>Reparte más a las piernas: <b>30${NBSP}%</b> de lo que conecta, frente al <b class="t-blue">21${NBSP}%</b> de lo que recibe.</small></span></p></div></div>`,
    );
  });

  it("what he lands stands out: the band and its figure in red (key)", () => {
    const html = renderToStaticMarkup(
      createElement(StrikeSilhouetteHeadline, { profile: { offense: side(80, 10, 10), defense: side(50, 25, 25) } }),
    );
    expect(html).toMatch(
      new RegExp(`^<div data-testid="sil-headline"><div class="foco-cifra foco-cifra--key"><p class="titular foco-cifra__t"><b class="num num-foco">80${NBSP}%</b>`),
    );
  });

  it("nothing to say → nothing drawn", () => {
    const html = renderToStaticMarkup(createElement(StrikeSilhouetteHeadline, { profile: { offense: EMPTY, defense: EMPTY } }));
    expect(html).toBe("");
  });
});

describe("FocoBand", () => {
  it("renders the cage band LIT on the server (content never waits for the light)", () => {
    const html = renderToStaticMarkup(createElement(FocoBand, { labelledBy: "sl-t" } as Parameters<typeof FocoBand>[0], "x"));
    expect(html).toMatch(/^<section class="band jaula air encendida" data-foco="" aria-labelledby="sl-t">/);
    expect(html).toContain('<div class="jaula__fondo" aria-hidden="true"><div class="jaula__luz"></div><div class="jaula__cono"></div></div>');
    expect(html).not.toContain("data-luz");
  });
});

describe("ficha-silueta.css", () => {
  const css = readFileSync(join(process.cwd(), "src/app/ficha-silueta.css"), "utf8");

  it("every rule hangs from .ficha and the keyframes are sil-*", () => {
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .match(/[^{}]+(?=\{)/g)!
      .map((s) => s.trim())
      .filter((s) => !s.startsWith("@") && !/^(from|to|\d+%)$/.test(s));
    for (const selector of selectors) {
      for (const part of selector.split(",")) expect(part.trim(), selector).toMatch(/^\.ficha /);
    }
    for (const name of css.match(/@keyframes\s+([\w-]+)/g) ?? []) expect(name).toMatch(/@keyframes sil-/);
  });

  it("motion only without reduced motion, and only transform/opacity", () => {
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(motion).toContain("sil-show");
    expect(css.split("animation:").length - 1).toBe(2);
    expect(css).not.toMatch(/@keyframes[^}]*\{[^}]*\b(width|height|top|left)\s*:/);
  });

  // d-13 «sobras» (c): the cage's lit top rail ran behind the band's subtitle
  // (1.27:1 at 1440). The pixels are measured by e2e/jaula-contraste.spec.ts,
  // which needs the database; this guards the veil in the CI.
  it("the band's subtitle has a dark static veil behind it, only in the silhouette band", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const veil = /\.ficha \.jaula\[aria-labelledby="sl-t"\] \.rotulo__m::before\s*\{([^}]*)\}/.exec(rules)?.[1] ?? "";
    expect(veil).toMatch(/z-index:\s*-1/);
    expect(veil).toMatch(/background:\s*rgba\(8,\s*8,\s*10,\s*0\.9\)/);
    expect(veil).toMatch(/filter:\s*blur\(/);
    expect(veil).not.toMatch(/animation|transition/);
    expect(rules).toMatch(/\.ficha \.jaula\[aria-labelledby="sl-t"\] \.rotulo__m\s*\{[^}]*position:\s*relative/);
    // never every subtitle of every cage band of the page
    expect(rules).not.toMatch(/\.ficha \.jaula \.rotulo__m/);
  });

  // d-7 «A + C» (D7): the rule «no red» became the corner code of the duels:
  // what he lands red (--tally-*), what he receives blue (--blue-hot). Still
  // never the accent nor the old theme's colours.
  it("never the accent: red only as his corner (--tally-*), blue as the rivals' (--blue-hot)", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).not.toMatch(/var\(--(acc|red|primary|corner)/);
    expect(rules).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(rules).toMatch(/\.ficha \.sil \.sil__col--o \.body__z--hot\s*\{[^}]*background:\s*var\(--tally-fill\)/);
    expect(rules).toMatch(/\.ficha \.sil \.sil__col--d \.body__z--hot\s*\{[^}]*background:\s*var\(--blue-hot\)/);
  });

  it("both figures are grey (ink-3): only the hot zone takes a colour", () => {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).toMatch(/\.ficha \.sil \.body__z:not\(\.body__z--base\)\s*\{[^}]*background:\s*var\(--ink-3\)/);
    expect(rules).not.toMatch(/\.sil__col--o \.body__z:not\(\.body__z--base\)/);
  });
});
