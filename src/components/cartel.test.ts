import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Cartel } from "@/components/cartel";

const CUT = "https://a.espncdn.com/i/headshots/mma/players/full/4236504.png";
const html = (name: string, headshotUrl: string | null, corner: "red" | "blue" = "blue", division?: string) =>
  renderToStaticMarkup(createElement(Cartel, { name, headshotUrl, corner, division }));

describe("Cartel", () => {
  it("the bust on the field of its corner, hidden from screen readers (the name is in the text)", () => {
    const out = html("Manel Kape", CUT);
    expect(out).toMatch(/^<span class="cartel cartel--blue" aria-hidden="true">/);
    expect(out).toContain(encodeURIComponent(CUT));
    expect(out).toContain("object-contain object-bottom");
    expect(html("Yair Rodriguez", CUT, "red")).toContain('class="cartel cartel--red"');
  });

  it("no photo: the silhouette of the division's gender", () => {
    expect(html("Nadie Conocido", null)).toContain("silhouette-headshot-male.webp");
    expect(html("Nadie Conocida", null, "red", "Women's Flyweight")).toContain("silhouette-headshot-female.webp");
  });

  it("a photo with a backdrop fills the field instead of standing as a rectangle", () => {
    const out = html("Farman Hasanov", null);
    expect(out).toContain("cartel--full");
    expect(out).toContain("object-cover object-top");
  });

  it("nothing is drawn over the bust: the field is behind and there is no rule at its foot", () => {
    const css = readFileSync(fileURLToPath(new URL("../app/retransmision.css", import.meta.url)), "utf8");
    expect(css).toMatch(/\.cartel-caja\{[^}]*overflow:hidden[^}]*isolation:isolate/);
    expect(css).toMatch(/\.cartel\{[^}]*z-index:-1/);
    expect(css).not.toContain(".cartel::after");
  });
});
