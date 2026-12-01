import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import EventosLoading from "@/app/eventos/loading";

// r-15 (1-dic-2026): every loading.tsx of the remodelled pages draws its grey
// blocks with the system's own .sk, not shadcn's <Skeleton>.
const OLD = /border-l-|corner-(red|blue)|rounded-(sm|md|lg|xl|2xl|3xl)\b|data-slot="(skeleton|card)"|animate-pulse|bg-muted/;

describe("/eventos: el esqueleto de carga, con el diseño nuevo", () => {
  const html = renderToStaticMarkup(createElement(EventosLoading));

  it("no lleva piezas de la plantilla vieja", () => {
    expect(html).not.toMatch(OLD);
  });

  it("está ocupado, lo dice y lleva el h1 de la página", () => {
    expect(html).toMatch(/^<div class="evts carga" aria-busy="true">/);
    expect(html).toContain("Cargando el calendario…");
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("pinta las filas del calendario en su rejilla (.evs) con bloques .sk", () => {
    expect(html).toContain('class="evs"');
    expect(html.match(/class="sk[ "]/g)?.length ?? 0).toBeGreaterThan(20);
  });
});
