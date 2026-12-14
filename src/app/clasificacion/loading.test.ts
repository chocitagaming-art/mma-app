import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import ClasificacionLoading from "@/app/clasificacion/loading";

// The /clasificacion skeleton (loading.tsx) streams in first and stays in
// <main> until the page swaps in. e2e specs wait for `main ol > li` to know
// the real lists have arrived (e2e/accesibilidad.spec.ts audits right after):
// a skeleton drawn with ol > li satisfied that wait by itself, so axe measured
// the real cards mid-rise (color-contrast 2.1 on a gold plate at ~34 %
// opacity, review of Tanda 3, 28-nov). Its rows are <div>s.
describe("/clasificacion: el esqueleto de carga", () => {
  it("pinta sus filas de muestra sin ol > li", () => {
    const html = renderToStaticMarkup(createElement(ClasificacionLoading));
    expect(html).not.toMatch(/<ol[\s>]/);
    expect(html).toContain('class="rks rks--p4p"');
  });

  it("🔴 la tira lleva los mismos rótulos de grupo que la barra (clas-3)", () => {
    const html = renderToStaticMarkup(createElement(ClasificacionLoading));
    expect([...html.matchAll(/<span class="jump__g">([^<]+)<\/span>/g)].map((m) => m[1])).toEqual([
      "Libra por libra",
      "Masculino",
      "Femenino",
    ]);
    expect(html.match(/data-group-start/g)).toHaveLength(2);
  });

  it("lleva el único h1 de la página y la línea de estado", () => {
    const html = renderToStaticMarkup(createElement(ClasificacionLoading));
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('role="status"');
  });
});

// Libra por libra con foto de medio cuerpo (28-nov): las filas de muestra
// miden lo mismo que las de verdad (.rk--mc), para que la página no salte al
// llegar.
describe("/clasificacion: el esqueleto del libra por libra", () => {
  it("sus filas llevan la medida de las de medio cuerpo", () => {
    const html = renderToStaticMarkup(createElement(ClasificacionLoading));
    expect(html.match(/class="rk rk--mc"/g)).toHaveLength(10);
  });
});
