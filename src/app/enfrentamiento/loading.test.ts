import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import EnfrentamientoLoading from "@/app/enfrentamiento/loading";

// r-15 (1-dic-2026): the skeleton of /enfrentamiento was the old builder card
// (shadcn Card + <Skeleton>). It now draws the page's own picker (.pick, the
// detail header with the page's h1 and the two corners) and the empty state
// (.enf-void, two .slot; since enf-3 the h1 is there), with the system's grey blocks (.sk).
const OLD = /border-l-|corner-(red|blue)|rounded-(sm|md|lg|xl|2xl|3xl)\b|data-slot="(skeleton|card)"|animate-pulse|bg-muted/;

describe("/enfrentamiento: el esqueleto de carga, con el diseño nuevo", () => {
  const html = renderToStaticMarkup(createElement(EnfrentamientoLoading));

  it("no lleva piezas de la plantilla vieja", () => {
    expect(html).not.toMatch(OLD);
  });

  it("está ocupado y lo dice a un lector de pantalla", () => {
    expect(html).toMatch(/^<div class="enf carga" aria-busy="true">/);
    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando el enfrentamiento…");
  });

  it("lleva el único h1 de la página, el mismo que tendrá", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("Pon a dos luchadores frente a frente");
  });

  it("dibuja las dos esquinas del selector y el estado vacío, sin nada que se pueda pulsar", () => {
    expect(html.match(/class="pick__c"/g)).toHaveLength(2);
    expect(html).toContain("Esquina roja");
    expect(html).toContain("Esquina azul");
    expect(html).toContain('class="cara air enf-void"');
    expect(html.match(/class="slot( slot--b)?"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<(input|button|a)[\s>]/);
    expect(html.match(/class="sk[ "]/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
