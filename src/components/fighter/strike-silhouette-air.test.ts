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

  it("two columns, «Lanza» in ink and «Recibe» in ink-3, with the figure and the positions", () => {
    expect(html).toContain('class="sil"');
    expect(html).toContain('class="sil__col sil__col--o"');
    expect(html).toContain('class="sil__col sil__col--d"');
    expect(html).toMatch(/<h3 class="sub">Lanza<\/h3>/);
    expect(html).toMatch(/<h3 class="sub">Recibe<\/h3>/);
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

  it("no strike at all: one empty state, no figure and no zeros", () => {
    const none = render({ offense: EMPTY, defense: EMPTY });
    expect(none).toContain('data-testid="sil-empty"');
    expect(none).not.toContain('class="sil"');
  });
});

describe("StrikeSilhouetteHeadline", () => {
  it("a .titular--b written from the data, its lede in <small>", () => {
    const html = renderToStaticMarkup(createElement(StrikeSilhouetteHeadline, { profile: PROFILE }));
    expect(html).toBe(
      '<p class="titular titular--b" data-testid="sil-headline"><b>58 %</b> de lo que le conectan va a la cabeza<small>Reparte más a las piernas: 30 % de lo que conecta, frente al 21 % de lo que recibe.</small></p>',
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

  it("no red: the silhouette is ink, not the accent", () => {
    expect(css).not.toMatch(/var\(--(acc|red|primary)/);
  });
});
