import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import FightDetailLoading from "@/app/fights/[id]/loading";

// r-15 (1-dic-2026): tapping a fight flashed the OLD skeleton (shadcn
// <Skeleton>, rounded card, red/blue side stripes) before the remodelled page.
// The skeleton now draws the page's own face-off (.cara cara--res, the result
// of a finished fight) with the system's grey blocks (.sk), so nothing jumps.
const OLD = /border-l-|corner-(red|blue)|rounded-(sm|md|lg|xl|2xl|3xl)\b|data-slot="(skeleton|card)"|animate-pulse|bg-muted/;

describe("/fights/[id]: el esqueleto de carga, con el diseño nuevo", () => {
  const html = renderToStaticMarkup(createElement(FightDetailLoading));

  it("no lleva piezas de la plantilla vieja", () => {
    expect(html).not.toMatch(OLD);
  });

  it("está ocupado y lo dice a un lector de pantalla", () => {
    expect(html).toMatch(/^<div class="carga" aria-busy="true">/);
    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando la pelea…");
  });

  it("dibuja el cara a cara del resultado: dos fotos, el panel, la cinta y las acciones", () => {
    expect(html).toContain('class="cara cara--res air"');
    expect(html.match(/class="cara__ph"/g)).toHaveLength(2);
    expect(html).toContain('class="panel"');
    expect(html).toContain('class="ctape ctape--fit"');
    expect(html).toContain('class="cara__acts"');
    expect(html.match(/class="sk[ "]/g)?.length ?? 0).toBeGreaterThan(10);
  });

  it("no tiene h1 (aún no sabe quién pelea: el h1 de la página son los nombres)", () => {
    expect(html).not.toMatch(/<h1[\s>]/);
    expect(html).toContain('class="dh__h"');
  });
});
