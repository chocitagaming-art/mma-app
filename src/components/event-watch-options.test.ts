import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EventWatchOptions, WatchPanel } from "@/components/event-watch-options";
import { buildWatchOptions } from "@/lib/watch-options";

// r-8 (30-nov-2026): the «Ver el combate» button of an upcoming event was never
// migrated in s22. It kept the old shadcn classes (`border-primary
// text-primary`, a RED outline) and its panel painted «De pago» in red too
// (`bg-primary/10 text-primary`). The owner wants it as in
// final/v2/evento-proximo.html:988 and DESIGN.md §ficha de evento: «Dónde
// verlo», a line button (ink outline, white on the dark band, never red), and
// the panel `.watch` with `.plate` (Gratis) and `.plate plate--dim` (De pago).
// The panel is closed on the server, so it is exported and rendered alone.

describe("«Dónde verlo» on an upcoming event (r-8)", () => {
  it("the button is a line button that says «Dónde verlo», never red, and keeps its aria", () => {
    const html = renderToStaticMarkup(createElement(EventWatchOptions, { hasEarlyPrelims: false }));
    expect(html).toMatch(/<button[^>]*class="btn btn--line ev-watch"/);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"/);
    expect(html).toMatch(/<button[^>]*aria-controls="donde-verlo"/);
    expect(html).toContain("Dónde verlo");
    expect(html).not.toContain("Ver el combate");
    expect(html).not.toContain("border-primary");
    expect(html).not.toContain("text-primary");
    // The chevron that turns when it opens (evento.css, `.ev-watch .chev`).
    expect(html).toMatch(/class="[^"]*\bchev\b/);
    // Closed on the server: no panel yet.
    expect(html).not.toContain('id="donde-verlo"');
  });

  it("the panel is `.watch` with ink plates: «Gratis» `.plate`, «De pago» `.plate plate--dim`, nothing red", () => {
    const html = renderToStaticMarkup(
      createElement(WatchPanel, { options: buildWatchOptions({ hasEarlyPrelims: true }) }),
    );
    expect(html).toMatch(/<div id="donde-verlo" class="watch">/);
    expect(html).toContain("<h3>Dónde verlo en España</h3>");
    expect(html).toContain('<span class="plate">Gratis</span>');
    expect(html.match(/<span class="plate plate--dim">De pago<\/span>/g)).toHaveLength(3);
    expect(html).not.toContain("text-primary");
    expect(html).not.toContain("bg-primary");
    // Every option still opens its official site in a new tab.
    expect(html.match(/target="_blank" rel="noopener noreferrer"/g)).toHaveLength(4);
  });
});
