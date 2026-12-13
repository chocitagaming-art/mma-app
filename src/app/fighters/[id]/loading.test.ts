import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import FighterDetailLoading from "@/app/fighters/[id]/loading";

// The fighter page's skeleton (s22, tanda 4; final/carga.html?vista=ficha): it
// draws the presentation over the cage with the system's shapes, the same grid
// and the same photo box (.fh__frame), so nothing jumps when the page swaps in.
// It names no fighter (it does not know him yet), so it carries no h1: the
// page's one h1 is the fighter's name. The history rows are <div>s, so no spec
// that waits for the real list (#historial li) is answered by the skeleton.
describe("/fighters/[id]: el esqueleto de carga", () => {
  const html = renderToStaticMarkup(createElement(FighterDetailLoading));

  it("es la presentación de la ficha, con la caja de la foto reservada", () => {
    // The page's root class, plus `ficha--carga` (it fills the screen).
    expect(html).toMatch(/class="ficha[ "]/);
    expect(html).toContain("band jaula air encendida fh");
    expect(html).toContain('class="fh__frame sk"');
  });

  // Review of 29-nov: CLS 0,137 at 1024 and 1440. The skeleton is only the
  // hero, so the footer showed at y≈728, inside the first screen, and the real
  // content streaming in pushed it down. Now the skeleton fills the screen.
  it("ocupa al menos la pantalla entera, para que el pie no asome y luego salte", () => {
    expect(html).toMatch(/^<div class="ficha ficha--carga"/);
    const css = readFileSync(join(process.cwd(), "src/app/fighters/[id]/ficha.css"), "utf8");
    expect(css).toMatch(/\.ficha\.ficha--carga\s*\{[^}]*min-height:\s*100svh/);
  });

  // d-7 «A + C» (T1): the streak is a «banda foco» now (a flat plate with a
  // 5 px rule on the left, the XL figure and its words). The skeleton draws the
  // same band with the system's shapes, so the column does not jump when the
  // real one swaps in. Its CSS is the header's own sheet, which loading.tsx
  // imports (the page's sheets do not load with the skeleton).
  it("la racha es una banda foco: placa con filete, la cifra XL y sus palabras", () => {
    expect(html).toMatch(
      /<div class="fh__side"><div class="sk-foco"><span class="sk sk--xl"><\/span><span class="sk sk--words"><\/span><\/div>/,
    );
    const source = readFileSync(join(process.cwd(), "src/app/fighters/[id]/loading.tsx"), "utf8");
    expect(source).toContain('import "./ficha-ac-cabecera.css";');
    const css = readFileSync(join(process.cwd(), "src/app/fighters/[id]/ficha-ac-cabecera.css"), "utf8");
    expect(css).toMatch(/\.ficha \.sk-foco\s*\{[^}]*background:\s*var\(--air-plate\)/);
    expect(css).toMatch(/\.ficha \.sk-foco\s*\{[^}]*border-left:\s*5px solid/);
  });

  it("los cinco cuadros de la racha miden lo que los de verdad", () => {
    expect(html.match(/class="sk sk--res"/g)).toHaveLength(5);
    const read = (file: string) => readFileSync(join(process.cwd(), "src/app/fighters/[id]", file), "utf8");
    expect(read("ficha-ac-cabecera.css")).toMatch(/\.ficha \.sk--res\s*\{\s*width: 2\.5rem;\s*height: 2\.5rem;/);
    expect(read("ficha.css")).toMatch(/\.ficha \.fh \.racha \.res\s*\{\s*width: 2\.5rem;\s*height: 2\.5rem;/);
  });

  it("dice que carga, sin h1 y sin listas de verdad", () => {
    expect(html).toContain('role="status"');
    expect(html).not.toMatch(/<h1[\s>]/);
    expect(html).not.toMatch(/<(ol|ul|table)[\s>]/);
  });
});
