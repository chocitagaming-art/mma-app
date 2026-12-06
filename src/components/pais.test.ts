import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Pais } from "@/components/country-flag";

// banderas (the owner's choice, option 1 of banderas.html, 6-dic): ONE piece,
// the flag and the country in Spanish, on every fighter. Null without data.
const html = (props: Parameters<typeof Pais>[0]) => renderToStaticMarkup(createElement(Pais, props));

describe("Pais: bandera + país en español", () => {
  it("draws the flag and the Spanish name, in that order", () => {
    const out = html({ nationality: "Russia" });
    expect(out).toMatch(/<span class="pais"[^>]*><img[^>]*src="https:\/\/flagcdn\.com\/ru\.svg"[^>]*\/?><span class="pais__n">Rusia<\/span><\/span>/);
    expect(out).toContain('width="20"');
    expect(out).toContain('height="14"');
    // the flag is decoration: the name says the country
    expect(out).toContain('alt=""');
  });

  it("is smaller inside a plate (size s, 16×11)", () => {
    const out = html({ nationality: "Poland", size: "s" });
    expect(out).toContain('class="pais pais--s"');
    expect(out).toContain('width="16"');
    expect(out).toContain('height="11"');
    expect(out).toContain(">Polonia<");
  });

  it("names each UK home nation with its own flag", () => {
    const out = html({ nationality: "England" });
    expect(out).toContain("flagcdn.com/gb-eng.svg");
    expect(out).toContain(">Inglaterra<");
  });

  it("keeps a country it cannot resolve as text, without a flag", () => {
    const out = html({ nationality: "Atlantis" });
    expect(out).not.toContain("<img");
    expect(out).toContain(">Atlantis<");
  });

  it("draws nothing without data, or the fallback text when asked", () => {
    expect(html({ nationality: null })).toBe("");
    expect(html({ nationality: "Unknown" })).toBe("");
    expect(html({ nationality: null, fallback: "Nacionalidad no disponible" })).toBe(
      '<span class="pais"><span class="pais__n">Nacionalidad no disponible</span></span>',
    );
  });
});
