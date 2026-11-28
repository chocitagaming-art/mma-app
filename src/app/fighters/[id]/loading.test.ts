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
    expect(html).toContain('class="ficha"');
    expect(html).toContain("band jaula air encendida fh");
    expect(html).toContain('class="fh__frame sk"');
  });

  it("dice que carga, sin h1 y sin listas de verdad", () => {
    expect(html).toContain('role="status"');
    expect(html).not.toMatch(/<h1[\s>]/);
    expect(html).not.toMatch(/<(ol|ul|table)[\s>]/);
  });
});
