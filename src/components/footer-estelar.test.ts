import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FooterEstelar, FooterEstelarHueco } from "@/components/footer-estelar";
import type { Estelar } from "@/lib/footer-estelar";

// h-9, a poster since 13-dic (option C): the two busts on their corner's field,
// «VS» between them («contra» for a screen reader), the captions under them, the
// odds and the way to the face-off. No face photo: the silhouette.

const estelar: Estelar = {
  eventId: 1105,
  fightId: 21245,
  division: "Peso Medio",
  asaltos: 5,
  roja: {
    id: 1, nombre: "Israel Adesanya", apellido: "Adesanya", pais: "Nigeria", bandera: "ng",
    record: "24-6-0", puesto: "n.º 9", foto: "https://example.com/adesanya.png",
  },
  azul: {
    id: 2, nombre: "Shara Magomedov", apellido: "Magomedov", pais: "Rusia", bandera: "ru",
    record: "17-1-0", puesto: "n.º 14", foto: null,
  },
  casas: { roja: 59, azul: 41 },
};

const html = (e: Estelar, modo: "semana" | "directo", aqui?: string) =>
  renderToStaticMarkup(createElement(FooterEstelar, { estelar: e, modo, aqui }));

describe("FooterEstelar · com-2: never a link to the page it is on", () => {
  it.each(["semana", "directo"] as const)("%s: «cara a cara» on every page but the fight's own", (modo) => {
    expect(html(estelar, modo, "/eventos/1105")).toContain('href="/fights/21245"');
    expect(html(estelar, modo, "/fights/2124")).toContain('href="/fights/21245"');
    expect(html(estelar, modo, "/fights/21245")).not.toContain("/fights/21245");
  });
});

describe("FooterEstelar · the week before", () => {
  const out = html(estelar, "semana");

  it("the «Estelar» plate with the division and the rounds", () => {
    expect(out).toContain('aria-label="Combate estelar de la próxima velada"');
    expect(out).toContain(">Estelar<");
    expect(out).toContain("Peso Medio · 5 asaltos");
    expect(out).not.toContain("En directo");
  });

  it("both corners: a link to each fighter, record, country, flag and place", () => {
    expect(out).toContain('href="/fighters/1"');
    expect(out).toContain('href="/fighters/2"');
    expect(out).toContain("p3e__row--r");
    expect(out).toContain("p3e__row--b");
    for (const t of ["Israel Adesanya", "24-6-0", "Nigeria", "n.º 9", "17-1-0", "Rusia", "n.º 14"]) {
      expect(out).toContain(t);
    }
    expect(out).toContain("https://flagcdn.com/ng.svg");
    expect(out).toContain("contra");
  });

  it("the flags are not lazy: an unfetched flag is an empty square ([banderas], 7-dic)", () => {
    const flags = out.match(/<img[^>]*flagcdn[^>]*>/g) ?? [];
    expect(flags.length).toBeGreaterThan(0);
    for (const flag of flags) {
      expect(flag).not.toContain('loading="lazy"');
      // low priority: React hoists no <link rel=preload> per flag
      expect(flag).toMatch(/fetchPriority="low"/i);
    }
    expect(out).not.toContain("preload");
  });

  it("the face is a small lazy picture with an empty alt (the name is next to it)", () => {
    expect(out).toMatch(/<img[^>]*src="https:\/\/example.com\/adesanya.png"[^>]*>/);
    const face = out.match(/<img[^>]*adesanya.png[^>]*>/)?.[0] ?? "";
    expect(face).toContain('loading="lazy"');
    expect(face).toContain('alt=""');
  });

  it("the corner without a photo: the silhouette, of the division's gender", () => {
    const azul = out.slice(out.indexOf('href="/fighters/2"'));
    expect(azul.slice(0, azul.indexOf("</a>"))).toContain("silhouette-headshot-male.webp");
    expect(azul).toContain(">Shara Magomedov<");
    expect(html({ ...estelar, division: "Peso Gallo (F)" }, "semana")).toContain("silhouette-headshot-female.webp");
  });

  it("a photo with its backdrop fills the field; a cut-out bust stands on it", () => {
    expect(out).not.toContain("p3e__pic--fondo");
    expect(html({ ...estelar, roja: { ...estelar.roja, fondo: true } }, "semana")).toContain("p3e__pic--fondo");
  });

  it("«Favorito de las casas» with both percentages and an accessible name", () => {
    expect(out).toContain("Favorito de las casas");
    expect(out).toContain('aria-label="Las casas de apuestas dan a Israel Adesanya un 59 % y a Shara Magomedov un 41 %"');
  });

  it("the way to the face-off: «Analizar el cara a cara» → /fights/21245", () => {
    expect(out).toContain('href="/fights/21245"');
    expect(out).toContain("Analizar el cara a cara");
  });
});

describe("FooterEstelar · on air", () => {
  it("the red «En directo» plate, «Cierra la noche» and «Ver el cara a cara»", () => {
    const out = html(estelar, "directo");
    expect(out).toContain('aria-label="Combate estelar de la velada en directo"');
    expect(out).toContain("plate--tally");
    expect(out).toContain("En directo");
    expect(out).toContain("Cierra la noche · Peso Medio · 5 asaltos");
    expect(out).toContain("Ver el cara a cara");
  });
});

describe("FooterEstelar · what is missing", () => {
  it("no odds: no bar at all (never a «0 %»)", () => {
    const out = html({ ...estelar, casas: null }, "semana");
    expect(out).not.toContain("Favorito de las casas");
    expect(out).not.toContain(" %");
  });

  it("no photo for either: two silhouettes, never an empty src", () => {
    const out = html({ ...estelar, roja: { ...estelar.roja, foto: null, bandera: null } }, "semana");
    expect(out.match(/silhouette-headshot-male/g)?.length).toBe(2);
    expect(out).not.toContain('src=""');
  });
});

describe("FooterEstelarHueco", () => {
  it("the reserved space while the caption comes: empty and hidden from screen readers", () => {
    const out = renderToStaticMarkup(createElement(FooterEstelarHueco));
    expect(out).toBe('<div class="p3e p3e--hueco" aria-hidden="true"></div>');
  });
});

const src = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

describe("light and lazy (h-9 safety)", () => {
  it("the caption uses plain <img>, no next/image (no new chunk, no image optimiser)", () => {
    expect(src("./footer-estelar.tsx")).not.toMatch(/from "next\/image"/);
  });

  it("the footer asks its own route, and /api/live/now carries no fighters", () => {
    expect(src("./footer-show.tsx")).toContain('"/api/live/estelar"');
    const now = src("../app/api/live/now/route.ts");
    expect(now).not.toContain("footer-estelar");
    expect(now).not.toContain("getNextEventHero");
    expect(now).not.toMatch(/headshot/i);
  });
});

describe("retransmision.css §18 · the caption (h-9)", () => {
  const css = src("../app/retransmision.css");
  const rules = (css.match(/\.p3e[^{]*\{[^}]*\}/g) ?? []).join("\n");

  it("two columns from 901 px, the headline smaller there, the veil darker on the right", () => {
    expect(css).toMatch(/@media \(min-width:901px\)\{[^@]*\.p3__show>\.wrap\{display:grid;grid-template-columns:minmax\(0,1\.2fr\) minmax\(0,1fr\)/);
    expect(css).toContain("rgba(8,8,10,.62))");
    expect(css).not.toContain("rgba(8,8,10,.45))");
  });

  it("the caption reserves its height, the waiting space too (nothing jumps)", () => {
    expect(rules).toMatch(/\.p3e\{[^}]*min-height:/);
  });

  it("never a negative side margin (it would widen the page at 320-390 px)", () => {
    // A negative number or «-1 *» in margin, margin-left/-right/-inline (var(--s4) is not one).
    expect(rules).not.toMatch(/margin(?:-left|-right|-inline)?:[^;}]*(?:(?<![\w-])-\d|-1\s*\*)/);
    // The check bites: the mock-up's «.vs» margin would be caught.
    expect("margin:-6px 0 -6px 2px").toMatch(/margin(?:-left|-right|-inline)?:[^;}]*(?:(?<![\w-])-\d|-1\s*\*)/);
    expect(rules).toMatch(/\.p3e__n\{[^}]*overflow-wrap:anywhere/);
  });

  it("the live dot only blinks for those who do not ask for reduced motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion:no-preference\)\{\.p3e__dot\{animation:tally/);
  });

  it("solid backgrounds behind its words (they sit on the cage photo: contrast)", () => {
    expect(rules).toMatch(/\.p3e:not\(\.p3e--hueco\)\{[^}]*background:var\(--air-bg\)/);
  });
});
