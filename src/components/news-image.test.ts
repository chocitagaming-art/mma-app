import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NewsImage } from "@/components/news-image";

// n-24 (13-dic-2026, the owner's option A): a news story without a photo shows
// our logo in grey, not the octagon. The photo that FAILS to load is checked in
// the browser (e2e/noticias-sin-foto.spec.ts).

const html = (src: string | null) => renderToStaticMarkup(createElement(NewsImage, { src, alt: "", className: "card__m" }));

describe("NewsImage", () => {
  it("without a photo: the logo, hidden from assistive technology, and no <img>", () => {
    const out = html(null);
    expect(out).toMatch(/<span aria-hidden="true" class="news-nophoto"><svg class="news-nophoto__logo"/);
    expect(out).not.toContain("<img");
    expect(out).not.toContain("octagon");
  });

  it("with a photo: the photo alone, without the referrer", () => {
    const out = html("https://img.example/1.jpg");
    expect(out).toContain('src="https://img.example/1.jpg"');
    expect(out).toContain('referrerPolicy="no-referrer"');
    expect(out).not.toContain("news-nophoto");
  });

  it("globals.css: the logo's rules are there and the octagon is gone", () => {
    const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");
    expect(css).toMatch(/\.news-nophoto__logo\s*\{/);
    expect(css).not.toMatch(/\.octagon\b/);
  });
});
