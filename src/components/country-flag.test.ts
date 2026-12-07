import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CountryFlag, Pais } from "@/components/country-flag";
import nacionalidades from "@/lib/__fixtures__/nacionalidades-fighters.json";

// [banderas] (7-dic): on /fighters the flags of Zhang Weili (China), Khamzat
// Chimaev (UAE) and Tom Aspinall (England) showed as an empty framed square.
// Not the country table: every nationality of the base resolves (see
// src/lib/flags.test.ts, «every nationality in the fighters table»), and
// flagcdn serves all those codes. It was `loading="lazy"`: a flag the browser
// has not fetched yet is just the 1 px ring of .pais__b, and the cards below
// the fold kept it (a full-page capture, a quick scroll, a slow phone). A flag
// is a few hundred bytes and repeats across the page, so it loads with the
// page.

const ROWS = nacionalidades.rows;

describe("Pais / CountryFlag: the flag is never left for later", () => {
  it.each(["China", "United Arab Emirates", "England"])("%s: flag img without loading=lazy", (nationality) => {
    const html = renderToStaticMarkup(createElement(Pais, { nationality }));
    expect(html).toMatch(/<img class="pais__b" src="https:\/\/flagcdn\.com\/[a-z-]+\.svg"/);
    expect(html).not.toMatch(/loading="lazy"/);
    // low priority: behind the photos, and React hoists no <link rel=preload> per flag
    expect(html).toMatch(/fetchPriority="low"/i);
    expect(html).not.toContain("preload");
  });

  it("CountryFlag (Hall of Fame) does not lazy-load its flag either", () => {
    const html = renderToStaticMarkup(createElement(CountryFlag, { nationality: "England" }));
    expect(html).toContain('src="https://flagcdn.com/gb-eng.svg"');
    expect(html).not.toMatch(/loading="lazy"/);
    expect(html).toMatch(/fetchPriority="low"/i);
    expect(html).not.toContain("preload");
  });

  it("every nationality in the base renders its flag and its Spanish name", () => {
    for (const row of ROWS) {
      const html = renderToStaticMarkup(createElement(Pais, { nationality: row.nationality }));
      expect(html, row.nationality).toContain(`src="https://flagcdn.com/${row.code}.svg"`);
      expect(html, row.nationality).toContain(`<span class="pais__n">${row.es}</span>`);
    }
    expect(ROWS.length).toBe(113);
  });
});
