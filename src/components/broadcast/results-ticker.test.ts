import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ResultsTicker } from "@/components/broadcast/results-ticker";

// The results ticker (cinta). Hover/focus pause and reduced motion are pure CSS
// (retransmision.css §8); the pause button is pinned by e2e in batch 2.
const items = [
  { name: "Stirling", text: "gana a Prochazka · KO/TKO · R2 4:58" },
  { name: "Vallejos", text: "gana a Sterling · Decisión unánime" },
];

describe("ResultsTicker", () => {
  it("renders the label, two copies of the items (the second hidden) and a pause button", () => {
    const out = renderToStaticMarkup(h(ResultsTicker, { label: "Resultados", detail: "UFC Doha · 21 nov", items }));
    expect(out).toContain('<div class="ticker" data-paused="false" data-live="false">');
    expect(out).toContain('<p class="ticker__lbl" id="tk">');
    expect(out).toContain('role="region" aria-labelledby="tk"');
    expect(out.match(/<ul class="ticker__set"/g)).toHaveLength(2);
    expect(out).toContain('<ul class="ticker__set" aria-hidden="true">');
    expect(out.match(/<b>Stirling<\/b>/g)).toHaveLength(2);
    expect(out).toContain('aria-label="Pausar titulares"');
    expect(out).toContain('aria-pressed="false"');
  });

  it("live mode lights the tally and says «En directo» (one word for the live, DESIGN rule 13)", () => {
    const out = renderToStaticMarkup(h(ResultsTicker, { label: "En directo", items, live: true }));
    expect(out).toContain('data-live="true"');
    expect(out).not.toMatch(/En vivo/i);
  });

  it("no items → nothing at all", () => {
    expect(renderToStaticMarkup(h(ResultsTicker, { label: "Resultados", items: [] }))).toBe("");
  });

  it("renders the slot after the track (the «Shorts» button comes from the page)", () => {
    const out = renderToStaticMarkup(
      h(ResultsTicker, { label: "Resultados", items, slot: h("button", { className: "ticker__sh" }, "Shorts") }),
    );
    expect(out.indexOf("ticker__track")).toBeLessThan(out.indexOf("ticker__sh"));
    expect(out.indexOf("ticker__sh")).toBeLessThan(out.indexOf("ticker__pause"));
  });
});
