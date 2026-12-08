import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightSilhouetteBand } from "@/components/fight/fight-silhouette";
import { buildFightSilhouette, type FightSilInput } from "@/lib/fight-silhouette-view";
import type { FighterStrikeBreakdown, StrikeZoneStat } from "@/lib/types";

// «Dónde pegó» · hueco 6 (d-11): the HTML the server sends (identical on the
// client), the CSS scope and the wiring of the two pages that draw it.

const z = (landed: number, attempted = landed): StrikeZoneStat => ({ landed, attempted });
const bd = (h: StrikeZoneStat, b: StrikeZoneStat, l: StrikeZoneStat, pos = [z(0), z(0), z(0)]): FighterStrikeBreakdown => ({
  head: h,
  body: b,
  leg: l,
  distance: pos[0],
  clinch: pos[1],
  ground: pos[2],
  totalLanded: h.landed + b.landed + l.landed,
});

const PAST: FightSilInput = {
  mode: "fight",
  red: { name: "Charles Oliveira", strikes: bd(z(3, 8), z(2, 4), z(4, 4), [z(8, 14), z(1, 2), z(0, 0)]) },
  blue: { name: "Ilia Topuria", strikes: bd(z(17, 23), z(3, 3), z(1, 3), [z(18, 24), z(0, 0), z(3, 5)]) },
};
const CAREER: FightSilInput = {
  mode: "career",
  red: { name: "Charles Oliveira", fights: 37, strikes: bd(z(565), z(246), z(143), [z(560, 1199), z(173, 231), z(221, 285)]) },
  blue: { name: "Diego Lopes", fights: 10, strikes: bd(z(334), z(56), z(72), [z(320, 777), z(34, 48), z(108, 157)]) },
  metBefore: false,
};

const render = (input: FightSilInput) =>
  renderToStaticMarkup(createElement(FightSilhouetteBand, { view: buildFightSilhouette(input)! }));

const root = process.cwd();
const read = (path: string) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");

describe("FightSilhouetteBand", () => {
  const html = render(PAST);

  it("a cage band with its anchor, its heading and «esta pelea»", () => {
    expect(html).toMatch(/^<section class="band jaula air encendida pcsil-band" id="silueta" data-foco="" aria-labelledby="silueta-t">/);
    expect(html).toContain('<h2 class="rotulo__t" id="silueta-t">Dónde pegó</h2>');
    expect(html).toContain("Golpes que entraron, por zona · <b>esta pelea</b>");
  });

  it("the headline with the figure in the leader's colour and the small line with its bold count", () => {
    expect(html).toContain(
      '<p class="titular titular--b" data-testid="pcsil-headline">Topuria fue a la cabeza: <b class="t-blue">17</b> de sus 21 golpes<small>Oliveira buscó las piernas: <b>4 de sus 9</b> golpes fueron abajo.</small></p>',
    );
  });

  it("two figures face to face, spots in the rival's colour, counts pinned", () => {
    expect(html).toContain('class="pcsil__fig pcsil__fig--r" aria-hidden="true"');
    expect(html).toContain('class="pcsil__fig pcsil__fig--b" aria-hidden="true"');
    expect(html.match(/pcsil__hot pcsil__hot--b/g)).toHaveLength(3);
    expect(html.match(/pcsil__hot pcsil__hot--r/g)).toHaveLength(3);
    expect(html).toContain('<span class="pcsil__pin pcsil__pin--b" style="--y:7.5%">17</span>');
    expect(html).toContain('style="--y:7.5%;--s:108%;animation-delay:0ms"');
  });

  it("the ring is one image with a spoken summary; columns, legend and plates are there", () => {
    expect(html).toContain(
      'class="pcsil__ring" role="img" aria-label="Topuria conectó 17 golpes a la cabeza, 3 al cuerpo y 1 a las piernas; Oliveira, 3 a la cabeza, 2 al cuerpo y 4 a las piernas"',
    );
    expect(html).toContain("<span>golpes de Oliveira que entraron</span>");
    expect(html).toContain('<i style="--w:81%"></i>');
    expect(html).toContain("Puntos azules: golpes de Topuria sobre Oliveira");
    expect(html).toContain('<span class="lbl">Agarrados (clinch)</span>');
    expect(html).toContain("sin intentos");
  });

  it("career: neutral bodies, «Así pega», «toda su carrera en la UFC»", () => {
    const c = render(CAREER);
    expect(c).toContain("Dónde pega cada uno");
    expect(c).toContain("toda su carrera en la UFC");
    expect(c).toContain('class="pcsil__fig pcsil__fig--r pcsil__fig--n"');
    expect(c).toContain("Así pega Lopes");
    expect(c).toContain('<span class="lbl">A distancia · acierto</span>');
  });

  it("never a <div> inside a <p> (hydration), no old tile classes", () => {
    expect(html).not.toMatch(/<p[ >](?:(?!<\/p>)[\s\S])*<div/);
    expect(html).not.toMatch(/rounded|bg-card|bg-muted|font-mono|border-border/);
  });
});

describe("pelea-silueta.css", () => {
  const css = read("src/app/pelea-silueta.css");

  it("every rule hangs from .pcsil or the band (route CSS stays loaded after a navigation)", () => {
    // Comments out, and at-rule preludes (@layer, @media, @keyframes) are not selectors.
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@[^{;]+\{/g, "{");
    const selectors = [...body.matchAll(/([^{}@;]+)\{/g)]
      .map((m) => m[1].trim())
      .filter((s) => s && !s.startsWith("@") && !/^(from|to|\d+%)/.test(s));
    expect(selectors.length).toBeGreaterThan(20);
    for (const selector of selectors) {
      for (const part of selector.split(",")) expect(part.trim()).toMatch(/^\.pcsil/);
    }
  });

  it("keyframes are named pcsil-*, motion only without reduced motion", () => {
    for (const m of css.matchAll(/@keyframes\s+([\w-]+)/g)) expect(m[1]).toMatch(/^pcsil-/);
    expect(css).toContain("prefers-reduced-motion: no-preference");
  });

  it("the fighter page's silhouette is untouched: ficha-silueta.css still scoped to .ficha", () => {
    expect(read("src/app/ficha-silueta.css")).toContain(".ficha .sil {");
  });
});

describe("wiring (d-11)", () => {
  const fightPage = read("src/app/fights/[id]/page.tsx");
  const matchup = read("src/components/matchup-client.tsx");

  it("/fights/[id] draws it from its own queries, not from getFightDetail", () => {
    expect(fightPage).toContain('import "@/app/pelea-silueta.css";');
    // Finding 2 (8-dic-2026): its queries live in the streamed slot.
    const slots = read("src/app/fights/[id]/fight-slots.tsx");
    expect(slots).toContain("getFightStrikeZones(fightId)");
    expect(slots).toContain("getCareerStrikeZones(");
    expect(slots).toContain("<FightSilhouetteBand");
    expect(fightPage).toMatch(/<Suspense fallback=\{null\}>\s*<FightSilhouetteSlot/);
  });

  it("/enfrentamiento: the new piece in, the old StrikeSilhouette gone (and its file)", () => {
    expect(read("src/app/enfrentamiento/page.tsx")).toContain('import "@/app/pelea-silueta.css";');
    expect(matchup).toContain("<FightSilhouetteBand");
    expect(matchup).not.toContain("components/fighter/strike-silhouette\"");
    expect(existsSync(join(root, "src/components/fighter/strike-silhouette.tsx"))).toBe(false);
  });

  // Integration: slot 9's meetings (pc-orden) already reach the page, so the
  // upcoming fight can say «Aún no se han enfrentado» exactly, at no extra query.
  // metBefore (lib/fight-frame.ts): null when the read failed, «no se sabe».
  it("/fights/[id] upcoming: metBefore comes from the other meetings of the pair", () => {
    expect(read("src/app/fights/[id]/fight-slots.tsx")).toMatch(
      /mode: "career",[\s\S]{0,500}metBefore: metBefore\(meetings, fightId\)/,
    );
  });

  it("the 60 s of getFightDetail stay as they are", () => {
    expect(read("src/lib/queries/fights.ts")).not.toMatch(/getFightDetail[\s\S]{0,400}revalidate:\s*(?!60\b)\d+/);
    expect(read("src/lib/queries/fights.ts")).toMatch(/getFightDetailCached = unstable_cache\([\s\S]{0,200}revalidate: 60,/);
  });
});
