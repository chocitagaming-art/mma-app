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
