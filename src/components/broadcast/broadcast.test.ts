import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { DetailHeader } from "@/components/broadcast/detail-header";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { ListHeader } from "@/components/broadcast/list-header";
import { Plate } from "@/components/broadcast/plate";
import { Racha, ResultMark } from "@/components/broadcast/result-mark";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Fig, HeadlineSegs, Titular } from "@/components/broadcast/titular";

// BackLink (r-2, 30-nov-2026) calls useRouter: outside the App Router it needs this stub.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: () => {}, push: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));


// The shared pieces of the «Retransmisión» system (s22). Their CSS lives in
// src/app/retransmision.css; these tests pin the markup that CSS expects
// (DESIGN.md §6 and §16) and the owner rules that markup carries.

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const text = (s: string) => s.replace(/<[^>]+>/g, "").trim();

describe("Plate", () => {
  it("renders the plate with its variant", () => {
    expect(html(h(Plate, { variant: "tally", children: "En directo" }))).toBe(
      '<span class="plate plate--tally">En directo</span>',
    );
  });

  it("the default plate has no variant class", () => {
    expect(html(h(Plate, { children: "Peso medio" }))).toBe('<span class="plate">Peso medio</span>');
  });
});

describe("ResultMark", () => {
  it.each([
    ["win", "res res--v", "V", "Victoria"],
    ["loss", "res res--d", "D", "Derrota"],
    ["draw", "res res--n", "E", "Empate"],
    ["nc", "res res--n", "NC", "Sin resultado"],
  ] as const)("%s → filled/hollow shape + letter, never colour alone", (result, cls, letter, label) => {
    const out = html(h(ResultMark, { result }));
    expect(out).toContain(`class="${cls}"`);
    expect(out).toContain(`aria-label="${label}"`);
    expect(text(out)).toBe(letter);
  });
});

describe("Racha", () => {
  it("V-V-D → three squares, newest first, the third one hollow with a D", () => {
    const out = html(h(Racha, { results: ["win", "win", "loss"], label: "Últimas 3 peleas" }));
    expect(out.startsWith('<ol class="racha" aria-label="Últimas 3 peleas">')).toBe(true);
    const marks = [...out.matchAll(/class="(res res--[vdn])"/g)].map((m) => m[1]);
    expect(marks).toEqual(["res res--v", "res res--v", "res res--d"]);
    expect(text(out)).toBe("VVD");
  });

  it("no fights → renders nothing (never an empty list)", () => {
    expect(html(h(Racha, { results: [], label: "x" }))).toBe("");
  });
});

describe("Rotulo", () => {
  it("minor heading: title inside its wrapper, meta line after", () => {
    const out = html(h(Rotulo, { title: "Resultados", meta: "UFC Doha · 21 nov" }));
    expect(out).toBe(
      '<header class="rotulo"><span class="rotulo__w"><h2 class="rotulo__t">Resultados</h2></span><p class="rotulo__m">UFC Doha · 21 nov</p></header>',
    );
  });

  it("major heading adds rotulo--major and can be the page h1", () => {
    const out = html(h(Rotulo, { title: "Próxima velada", major: true, as: "h1", id: "h1" }));
    expect(out).toContain('class="rotulo rotulo--major"');
    expect(out).toContain('<h1 class="rotulo__t" id="h1">Próxima velada</h1>');
    expect(out).not.toContain("rotulo__m");
  });
});

describe("Titular", () => {
  it("headline with its lede; the secondary step adds titular--b", () => {
    const out = html(h(Titular, { secondary: true, lede: "Desde 2023", children: "4 derrotas seguidas" }));
    expect(out).toBe('<p class="titular titular--b">4 derrotas seguidas<small>Desde 2023</small></p>');
  });

  // «Entonación» B (owner, 28-nov): the CSS paints every figure of a headline in
  // red; the tone is said in the markup, never guessed from the text.
  it("Fig: the key figure is a bare <b>; belts and champions get t-belt (gold), a framing figure t-plain", () => {
    expect(html(h(Fig, { children: "4" }))).toBe("<b>4</b>");
    expect(html(h(Fig, { tone: "key", children: "4" }))).toBe("<b>4</b>");
    expect(html(h(Fig, { tone: "belt", children: "5" }))).toBe('<b class="t-belt">5</b>');
    expect(html(h(Fig, { tone: "plain", children: "6" }))).toBe('<b class="t-plain">6</b>');
  });

  it("HeadlineSegs: text as is, each figure in its <b> with its tone", () => {
    const out = html(
      h(HeadlineSegs, { segs: [{ b: "5", tone: "belt" }, " de los ", { b: "6", tone: "plain" }, " primeros llevan cinturón"] }),
    );
    expect(out).toBe('<b class="t-belt">5</b> de los <b class="t-plain">6</b> primeros llevan cinturón');
    expect(html(h(HeadlineSegs, { segs: ["Sube ", { b: "4" }, " puestos"] }))).toBe("Sube <b>4</b> puestos");
  });
});

describe("BroadcastLink", () => {
  it("the red action button carries its arrow (owner rule: buttons with arrow)", () => {
    const out = html(h(BroadcastLink, { href: "/enfrentamiento", variant: "go", children: "Predecir una pelea" }));
    expect(out).toMatch(/^<a class="btn btn--go" href="\/enfrentamiento">/);
    expect(out).toContain('<svg class="ico" aria-hidden="true"');
    expect(text(out)).toBe("Predecir una pelea");
  });

  it("line variant and no arrow when asked", () => {
    const out = html(h(BroadcastLink, { href: "/fighters", variant: "line", arrow: false, children: "Explorar" }));
    expect(out).toContain('class="btn btn--line"');
    expect(out).not.toContain("<svg");
  });
});

describe("JaulaBand", () => {
  it("dark cage band with the photo layers hidden from screen readers, lit from the start", () => {
    const out = html(h(JaulaBand, { children: "contenido" }));
    expect(out).toContain('class="band jaula air encendida"');
    expect(out).toContain('<div class="jaula__fondo" aria-hidden="true"><div class="jaula__luz"></div><div class="jaula__cono"></div></div>');
    expect(out).toContain('<div class="wrap">contenido</div>');
  });

  it("the front view adds jaula--frente", () => {
    expect(html(h(JaulaBand, { frente: true, children: "x" }))).toContain('class="band jaula air encendida jaula--frente"');
  });
});

describe("ListHeader", () => {
  it("cage band + h1 inside the minor heading + headline from the data + controls", () => {
    const out = html(
      h(ListHeader, {
        title: "Luchadores",
        meta: "2.904 en la base",
        headline: "11 de 2.904 llevan cinturón",
        lede: "Busca por nombre",
        controls: h("div", null, "filtros"),
      }),
    );
    expect(out).toContain('<section class="band jaula air encendida lh" aria-labelledby="h1">');
    expect(out).toContain('<h1 class="rotulo__t" id="h1">Luchadores</h1>');
    expect(out).toContain('<p class="titular lh__t">11 de 2.904 llevan cinturón<small>Busca por nombre</small></p>');
    expect(out).toContain('<div class="lh__ctl"><div>filtros</div></div>');
  });
});

describe("DetailHeader", () => {
  it("back link · heading · h1 · subtitle, in that order", () => {
    const out = html(
      h(DetailHeader, {
        back: { href: "/eventos", label: "Eventos" },
        kicker: "UFC Fight Night",
        meta: "Sáb 5 dic · Riad",
        title: "Adesanya vs. Magomedov",
        sub: "Peso medio",
      }),
    );
    const order = ['class="back"', 'class="rotulo"', 'class="dh__h"', 'class="dh__sub"'].map((s) => out.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain('<h1 class="dh__h" id="h1">Adesanya vs. Magomedov</h1>');
  });

  it("without back, kicker or sub it renders only the h1", () => {
    const out = html(h(DetailHeader, { title: "¿Hay UFC hoy?" }));
    expect(out).toBe('<div class="wrap dh"><h1 class="dh__h" id="h1">¿Hay UFC hoy?</h1></div>');
  });
});
