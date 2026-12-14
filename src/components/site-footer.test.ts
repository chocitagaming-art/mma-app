import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SiteFooter } from "@/components/site-footer";

// u-c7 (1-dic): the footer logo is the new «Piloto y placa» inline SVG on EVERY
// page (it was the old /brand/wordmark.webp, an <img> that broke with no network
// because the service worker never caches it), and with no network (/offline)
// the footer drops the «Volvemos…» band: any date there could be stale.

describe("SiteFooter", () => {
  it("draws the new logo as an inline SVG, with no <img>, and keeps the band", () => {
    const html = renderToStaticMarkup(createElement(SiteFooter, {}));
    expect(html).not.toContain("<img");
    expect(html).not.toContain("wordmark.webp");
    expect(html).toMatch(/<svg[^>]*aria-label="MMA Status"/);
    expect(html).toContain("p3__show");
  });

  it("links «Cómo predecimos» in the index, once [p-5]", () => {
    const html = renderToStaticMarkup(createElement(SiteFooter, {}));
    expect(html.match(/href="\/como-predecimos"/g)).toHaveLength(1);
    expect(html).toContain(">Cómo predecimos</a>");
  });

  it("with no network drops the «Volvemos…» band but keeps the index and the legal links", () => {
    const html = renderToStaticMarkup(createElement(SiteFooter, { sinRed: true }));
    expect(html).not.toContain("p3__show");
    expect(html).not.toContain("<img");
    expect(html).toMatch(/<svg[^>]*aria-label="MMA Status"/);
    for (const href of ["/contacto", "/aviso-legal", "/privacidad"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });
});
