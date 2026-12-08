import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FightKeyBand } from "@/components/fight/fight-key-band";
import type { FightKey } from "@/lib/fight-key";

// «La clave» (hueco 2): the band of mock-up A. What the markup must carry so
// the CSS of fight-key.css draws it as the mock-up.

const PAST: FightKey = {
  mode: "past",
  meta: "Lo que decidió el combate · acta oficial",
  headline: {
    parts: [{ text: "Topuria lo tumbó en " }, { text: "2:27", em: true, corner: "blue" }],
    sub: "4 de cada 5 golpes, a la cabeza",
  },
  lede: [{ text: "Topuria acertó " }, { text: "21 de sus 29 golpes", strong: true }, { text: "." }],
  figures: [
    { key: "time", corner: "blue", who: "Topuria", value: "2:27", label: "Lo que tardó en ganar." },
    { key: "zone", corner: "blue", who: "Topuria", value: "81", small: "%", label: "A la cabeza." },
    { key: "td", corner: "red", who: "Oliveira", value: "0", small: "de", tail: "2", label: "Derribos." },
  ],
  rematch: null,
};

const html = (k: FightKey | null) => renderToStaticMarkup(createElement(FightKeyBand, { fightKey: k }));

describe("FightKeyBand", () => {
  it("nothing to say: nothing drawn", () => {
    expect(html(null)).toBe("");
  });

  it("a cage band #clave, labelled by its «La clave» heading", () => {
    const out = html(PAST);
    expect(out).toMatch(/<section class="band jaula air encendida clave" id="clave" aria-labelledby="clave-t">/);
    expect(out).toContain('<h2 class="rotulo__t" id="clave-t">La clave</h2>');
    expect(out).toContain("Lo que decidió el combate · acta oficial");
  });

  it("the headline: the figure in the colour of its corner, and the second line", () => {
    const out = html(PAST);
    expect(out).toContain('<p class="clave__h">Topuria lo tumbó en <b class="t-blue">2:27</b><span class="sep">4 de cada 5 golpes, a la cabeza</span></p>');
  });

  it("the lede with its bold figures", () => {
    expect(html(PAST)).toContain('<p class="clave__lede">Topuria acertó <b>21 de sus 29 golpes</b>.</p>');
  });

  it("three plates, each of its corner, with the small unit inside the figure", () => {
    const out = html(PAST);
    expect(out.match(/class="kf kf--/g)).toHaveLength(3);
    expect(out).toContain('<div class="kf kf--b"><span class="kf__p"><span class="num">81<small>%</small></span></span><span class="kf__who">Topuria</span>');
    expect(out).toContain('<div class="kf kf--r"><span class="kf__p"><span class="num">0<small>de</small>2</span></span><span class="kf__who">Oliveira</span>');
  });

  it("a red emphasis is plain <b>; a neutral one is t-ink", () => {
    const k: FightKey = {
      ...PAST,
      headline: { parts: [{ text: "Los dos quieren el " }, { text: "suelo", em: true, corner: null }], sub: null },
    };
    expect(html(k)).toContain('<p class="clave__h">Los dos quieren el <b class="t-ink">suelo</b></p>');
    const r: FightKey = { ...PAST, headline: { parts: [{ text: "suelo", em: true, corner: "red" }], sub: null } };
    expect(html(r)).toContain('<p class="clave__h"><b>suelo</b></p>');
  });

  it("«Ya se vieron» with the big «Ver esa pelea» button to that fight", () => {
    const out = html({ ...PAST, mode: "matchup", rematch: { text: "Ya se vieron: Topuria por KO en UFC 317", fightId: 9 } });
    expect(out).toContain('<p class="clave__visto">Ya se vieron: Topuria por KO en UFC 317</p>');
    expect(out).toMatch(/<a class="btn btn--go clave__go" href="\/fights\/9">Ver esa pelea<svg/);
  });

  it("no rematch: no button", () => {
    expect(html(PAST)).not.toContain("Ver esa pelea");
  });

  it("imports its own stylesheet (never globals.css)", () => {
    const src = readFileSync("src/components/fight/fight-key-band.tsx", "utf8");
    expect(src).toMatch(/^import "\.\/fight-key\.css";$/m);
  });
});

describe("fight-key.css", () => {
  const css = readFileSync("src/components/fight/fight-key.css", "utf8");
  it("lives in the components layer and hangs every rule from .clave", () => {
    expect(css).toContain("@layer components");
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .map((r) => r.split("{")[0].trim())
      .filter((s) => s && !s.startsWith("@") && !/^(from|to|\d+%)/.test(s));
    for (const s of selectors) for (const one of s.split(",")) expect(one.trim()).toMatch(/^\.clave\b/);
  });
  it("on the phone the plates go one under another, at 4.2rem", () => {
    expect(css).toMatch(/@media \(max-width:\s*640px\)[\s\S]*\.clave \.kfigs\s*\{[^}]*grid-template-columns:\s*1fr/);
    expect(css).toMatch(/\.clave \.kf__p\s*\{[^}]*font-size:\s*4\.2rem/);
  });
  it("still under prefers-reduced-motion", () => {
    expect(css).toContain("prefers-reduced-motion");
  });
});

describe("/fights/[id] draws «La clave» right under the face-off (hueco 2)", () => {
  const page = readFileSync("src/app/fights/[id]/page.tsx", "utf8");
  it("after BOTH face-offs (with and without the model block)", () => {
    const faceOffThenKey =
      /<FightPageFaceOff [^>]*\/>\s*\{\/\*[^*]*\*\/\}\s*<Suspense fallback=\{null\}>\s*<FightKeySlot \{\.\.\.slotProps\} \/>/g;
    expect(page.match(faceOffThenKey) ?? []).toHaveLength(2);
  });
  it("a finished fight reads its record; an upcoming one, the careers; never getFightDetail's cache", () => {
    // Finding 2 (8-dic-2026): read inside the streamed slot, never awaited by the page.
    const slots = readFileSync("src/app/fights/[id]/fight-slots.tsx", "utf8");
    expect(slots).toMatch(/if \(!isUpcoming\) \{\s*const raw = await getMainFightFigures\(fightId\)/);
    expect(slots).toMatch(/const career = await getFightKeyCareer\(fight\.red\.id, fight\.blue\.id\)/);
    const q = readFileSync("src/lib/queries/fights.ts", "utf8");
    expect(q).not.toMatch(/revalidate:\s*(?!60\b)\d+/);
  });
});

describe("/enfrentamiento draws «La clave» right under the face-off (hueco 2)", () => {
  const client = readFileSync("src/components/matchup-client.tsx", "utf8");
  it("built from both careers in matchup mode, with the direct history for «Ya se vieron»", () => {
    expect(client).toMatch(/<FightKeyBand fightKey=\{fightKey\} \/>/);
    expect(client).toMatch(/buildCareerFightKey\(\{[\s\S]*?mode: "matchup"[\s\S]*?direct: detail\.directMatchups/);
    expect(client.indexOf("<FightKeyBand")).toBeGreaterThan(client.indexOf("<FaceOff"));
    expect(client.indexOf("<FightKeyBand")).toBeLessThan(client.indexOf('id="prediccion"'));
  });
});
