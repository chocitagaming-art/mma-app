import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// d-8 (7-dic-2026): el campeón de /clasificacion sin el cuadro gris, opción A
// de la maqueta (https://claude.ai/artifact/J9syh3TWWrZWtHP367CMwr). Lo que se
// ve lo miden e2e/clasificacion.spec.ts y la comparación con la maqueta.
const css = readFileSync(fileURLToPath(new URL("./clasificacion.css", import.meta.url)), "utf8");

function regla(selector: string, desde = 0): string {
  const i = css.indexOf(`${selector} {`, desde);
  if (i < 0) return "";
  return css.slice(i, css.indexOf("}", i));
}

describe("clasificacion.css: el campeón sin cuadro (d-8)", () => {
  it("ya no hay regla de cuadro", () => {
    expect(css).not.toMatch(/\.ch__frame/);
  });

  it("la raya dorada es el borde de abajo del bloque, de lado a lado de la columna", () => {
    expect(regla(".clasif .ch")).toMatch(/border-bottom:\s*2px solid var\(--gold-ink\)/);
  });

  it("la foto, más grande que antes: 190 px en el ordenador (antes 150)", () => {
    expect(regla(".clasif .ch")).toMatch(/grid-template-columns:\s*190px minmax\(0, 1fr\)/);
  });
});

// Codex sobre d-8 (7-dic-2026): con 190 px fijos, a 320 px al texto del
// campeón le quedaban 82 px. En el móvil la foto encoge con la pantalla y al
// texto le quedan siempre 152 px (a 390 la foto mide 190, como la maqueta). Con
// 48vw, la prueba de 320 px del navegador cazó «Campeona» saliéndose 1 px.
describe("clasificacion.css: la foto del campeón encoge en pantallas estrechas", () => {
  it("en el móvil, una columna que sigue al ancho de la pantalla con tope de 190 px", () => {
    // La segunda regla «.clasif .ch {» es la del bloque @media (max-width: 700px).
    const segunda = css.indexOf(".clasif .ch {", css.indexOf(".clasif .ch {") + 1);
    expect(segunda).toBeGreaterThan(css.lastIndexOf("@media (max-width: 700px)", segunda));
    expect(css.lastIndexOf("@media (max-width: 700px)", segunda)).toBeGreaterThan(0);
    expect(regla(".clasif .ch", segunda)).toMatch(
      /grid-template-columns:\s*clamp\(120px, calc\(100vw - 200px\), 190px\) minmax\(0, 1fr\)/,
    );
  });
});
