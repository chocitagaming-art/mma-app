import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import SalonLoading from "@/app/salon-de-la-fama/loading";

// d-10 (1-dic-2026): the Salón had no loading.tsx of its own, so while it
// loaded the visitor saw the HOME's skeleton (src/app/loading.tsx, `pcarga`).
// Now its own: the list header of final/carga.html (§ LIST HEADER) over the
// cage, the newest class, the tabs and the wall of faces, in .sk blocks.
const OLD = /border-l-|corner-(red|blue)|rounded-(sm|md|lg|xl|2xl|3xl)\b|data-slot="(skeleton|card)"|animate-pulse|bg-muted/;

describe("/salon-de-la-fama: su propio esqueleto de carga", () => {
  const html = renderToStaticMarkup(createElement(SalonLoading));
  const texto = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  it("está ocupado y lo dice; no es el de la portada", () => {
    expect(html).toMatch(/^<div class="hof-load carga" aria-busy="true">/);
    expect(html).toContain('role="status"');
    expect(texto).toContain("Cargando el Salón de la Fama…");
    expect(html).not.toContain("pcarga");
  });

  // While the page streams in, the skeleton and the real page live together in
  // the same HTML for a moment: one h1 and one header band (the page's), so
  // the e2e that counts them on /salon-de-la-fama?wing= sees exactly one.
  it("pinta el nombre de la página sin ser un h1 ni la cabecera de verdad", () => {
    expect(html).not.toMatch(/<h1[\s>]/);
    expect(html).toMatch(/<p class="rotulo__t">Salón de la Fama<\/p>/);
    expect(html).toContain('class="band jaula air encendida lh hof-load__h"');
    expect(html).not.toMatch(/ lh hof"/);
  });

  it("trae las tres alas con su nombre, y el muro de caras en su rejilla", () => {
    for (const ala of ["Ala Moderna", "Ala Pionera", "Ala Contribuidora"]) expect(texto).toContain(ala);
    // No real tabs: nothing to press until the page is in.
    expect(html).not.toContain('role="tab"');
    expect(html).not.toMatch(/<button[\s>]/);
    const muro = html.slice(html.indexOf('class="muro'));
    expect(muro.match(/class="sk sk--ph aspect-square w-full"/g)?.length ?? 0).toBeGreaterThanOrEqual(12);
  });

  // The e2e specs wait for the real wall (`ol.muro > li`, data-hof-card): the
  // skeleton must not answer for them.
  it("sin listas de verdad ni tarjetas del Salón: solo formas del sistema", () => {
    expect(html).not.toMatch(/<(ol|ul|li)[\s>]/);
    expect(html).not.toContain("data-hof-");
    expect(html).not.toMatch(OLD);
    expect(html.match(/class="sk[ "]/g)?.length ?? 0).toBeGreaterThan(30);
  });
});
