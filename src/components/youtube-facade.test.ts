import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { YouTubeFacade } from "@/components/youtube-facade";

// WCAG 2.5.3 «Label in Name» (Codex's review after the 3-dic deploy): the ▶'s
// accessible name must START with the words the visitor sees on it, so someone
// using voice control can say «pulsa Careo oficial» and hit it. It used to be
// «Reproducir: <title>», and «Reproducir» is written nowhere on the poster.

const paint = (props: Parameters<typeof YouTubeFacade>[0]) =>
  renderToStaticMarkup(createElement(YouTubeFacade, props));

const nameOf = (html: string) => /<button[^>]*aria-label="([^"]*)"/.exec(html)?.[1];

const BASE = {
  videoId: "yGh-BJc5FZU",
  thumbnail: "https://i.ytimg.com/vi/yGh-BJc5FZU/sddefault.jpg",
};

describe("YouTubeFacade: the ▶'s accessible name contains what it shows (WCAG 2.5.3)", () => {
  it("default look: the poster's label, then the video's title", () => {
    const html = paint({ ...BASE, title: "UFC Vegas 123: Fighter Face-offs", label: "Careo oficial" });
    expect(html).toContain(">Careo oficial</span>");
    expect(nameOf(html)).toBe("Careo oficial: UFC Vegas 123: Fighter Face-offs");
  });

  it("default look without a label: «Ver vídeo», the words painted on it", () => {
    const html = paint({ ...BASE, title: "Clip 1", lightbox: true });
    expect(html).toContain(">Ver vídeo</span>");
    expect(nameOf(html)).toBe("Ver vídeo: Clip 1");
  });

  it("a title that already starts with the label is not said twice", () => {
    const html = paint({ ...BASE, title: "Rueda de prensa · UFC 333", label: "Rueda de prensa" });
    expect(nameOf(html)).toBe("Rueda de prensa · UFC 333");
    // a whole word only: «Verónica» does not start with the tab's «Ver»
    const monitor = paint({ ...BASE, title: "Verónica Macedo, KO", look: "monitor" });
    expect(nameOf(monitor)).toBe("Ver: Verónica Macedo, KO");
    // any letter counts, also those past ÿ (Polish «ą»)
    const polish = paint({ ...BASE, title: "Verąx, KO", look: "monitor" });
    expect(nameOf(polish)).toBe("Ver: Verąx, KO");
  });

  it("monitor look: the «▶ Ver» tab, so the name starts with «Ver»", () => {
    const html = paint({ ...BASE, title: "Clip 2", lightbox: true, look: "monitor" });
    expect(html).toContain("<span>Ver</span>");
    expect(nameOf(html)).toBe("Ver: Clip 2");
  });

  it("no «Reproducir» anywhere: it is not written on the poster", () => {
    for (const look of ["default", "monitor"] as const) {
      const html = paint({ ...BASE, title: "Clip", label: "Pesaje oficial", look });
      expect(html).not.toContain("Reproducir");
    }
  });

  it("the tests' handle: data-facade-play on the ▶ (the e2e no longer find it by its name)", () => {
    for (const look of ["default", "monitor"] as const) {
      expect(paint({ ...BASE, title: "Clip", look })).toMatch(/<button[^>]*data-facade-play=""/);
    }
  });
});
