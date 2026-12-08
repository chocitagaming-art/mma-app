import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { slotPlacement } from "@/components/home/home-live-placement";

// d-1 (1-dic-2026): UFC TV went down to «Vídeos», after the news (v2 §6). The
// review caught that the same slot paints the CARD's live broadcast on fight
// night: that one must stay high, right under the hero, as before.
describe("slotPlacement", () => {
  it("the card's live broadcast goes to the top, under the hero", () => {
    expect(slotPlacement("evento")).toBe("top");
  });
  it("UFC TV (live fights or the loop) goes to «Vídeos»", () => {
    expect(slotPlacement("peleas")).toBe("videos");
    expect(slotPlacement("bucle")).toBe("videos");
  });
  it("nothing to paint stays in «Vídeos» (its hidden trace keeps its place)", () => {
    expect(slotPlacement("nada")).toBe("videos");
  });
});

describe("the home page renders the slot in both places", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/(portada)/page.tsx"), "utf8");
  it("top: before Resultados", () => {
    const top = page.indexOf('placement="top"');
    const results = page.indexOf('data-home-section="resultados"');
    expect(top).toBeGreaterThan(-1);
    expect(results).toBeGreaterThan(-1);
    expect(top).toBeLessThan(results);
  });
  it("videos: inside the news section", () => {
    const news = page.indexOf('data-home-section="noticias"');
    const videos = page.indexOf('placement="videos"');
    expect(videos).toBeGreaterThan(news);
  });
});
