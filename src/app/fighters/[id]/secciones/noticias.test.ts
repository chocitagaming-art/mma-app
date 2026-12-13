import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { NewsArticle } from "@/lib/types";

import { NoticiasSection } from "./noticias";

// d-7 «A + C» · T8 · Noticias (Op-AC-foco-y-esquinas, section 9): one big story
// (the plate with the white rule) and four cards, each with its 16:9 photo.
// D9: a story without a photo is a text card, never a broken image; the first
// story WITH a photo is the big one. From the sixth on, folded text rows (the
// query has no LIMIT: Topuria has 43). All of it inside ONE
// [data-testid=fighter-news] (ficha-retransmision.spec.ts:114).

let nextId = 1;
function article(extra: Partial<NewsArticle> = {}): NewsArticle {
  const id = nextId++;
  return {
    id,
    headline: `Titular ${id}`,
    summary: `Resumen ${id}`,
    source: "Marca",
    url: `https://www.marca.com/ufc/${id}.html`,
    publishedAt: "2026-10-08T10:00:00Z",
    fighterId: 6493,
    fighterName: "Charles Oliveira",
    category: "fight_announcement",
    relevance: null,
    imageUrl: `https://objetos.estaticos-marca.com/${id}.jpg`,
    ...extra,
  };
}

const render = (news: NewsArticle[]) =>
  renderToStaticMarkup(createElement(NoticiasSection, { fighterName: "Charles Oliveira", news }));

const count = (html: string, re: RegExp) => html.match(re)?.length ?? 0;
/** The markup of the <li> whose class list holds `cls`, in order. */
const items = (html: string, cls: string) =>
  [...html.matchAll(/<li class="([^"]*)"[^>]*>([\s\S]*?)<\/li>/g)]
    .filter((m) => m[1].split(" ").includes(cls))
    .map((m) => m[0]);

describe("NoticiasSection: the big story and the cards (A + C)", () => {
  it("5 stories with a photo: 1 big + 4 cards, 5 <img>, all inside one fighter-news", () => {
    const html = render([article(), article(), article(), article(), article()]);
    expect(count(html, /data-testid="fighter-news"/g)).toBe(1);
    expect(items(html, "nw--lead")).toHaveLength(1);
    expect(items(html, "nw--card")).toHaveLength(4);
    expect(count(html, /<img /g)).toBe(5);
    // every photo in its 16:9 frame, and the lead is the first story
    expect(count(html, /class="nw__m"/g)).toBe(5);
    expect(items(html, "nw--lead")[0]).toContain("Titular");
    const fighterNews = html.slice(html.indexOf('data-testid="fighter-news"'));
    expect(fighterNews).toContain("<img ");
  });

  it("the lead is the newest story when it has a photo", () => {
    const first = article({ headline: "La más reciente" });
    const html = render([first, article(), article()]);
    expect(items(html, "nw--lead")[0]).toContain("La más reciente");
    expect(items(html, "nw--card")).toHaveLength(2);
  });

  it("the kicker reads «Categoría · Fuente · fecha», like the mock-up", () => {
    const html = render([article({ category: "fight_announcement", source: "ESPN Deportes" })]);
    expect(html).toMatch(/class="nw__k"[^>]*>[^<]+ · ESPN Deportes · [^<]+</);
    expect(html).toContain("· 8\u00a0oct\u00a02026<"); // the date in one piece
  });

  it("NewsImage's Tailwind classes are steered by its className (bg-transparent), never by layered CSS", () => {
    const html = render([article()]);
    expect(html).toContain("bg-transparent");
    expect(html).not.toContain("bg-muted");
  });
});

describe("NoticiasSection: D9, a story without a photo", () => {
  it("a card whose imageUrl is null is a text card: no <img>, no frame, class nw--txt", () => {
    const html = render([article(), article({ imageUrl: null, headline: "Sin foto" }), article()]);
    const cards = items(html, "nw--card");
    expect(cards).toHaveLength(2);
    const noPhoto = cards.find((c) => c.includes("Sin foto"))!;
    expect(noPhoto).toBeDefined();
    expect(noPhoto.match(/^<li class="([^"]*)"/)![1].split(" ")).toContain("nw--txt");
    expect(noPhoto).not.toContain("<img");
    expect(noPhoto).not.toContain("nw__m");
    expect(count(html, /<img /g)).toBe(2);
  });

  it("the first story WITH a photo becomes the big one; the one without stays a text card, in order", () => {
    const html = render([
      article({ imageUrl: null, headline: "Primera sin foto" }),
      article({ headline: "Segunda con foto" }),
      article({ headline: "Tercera" }),
    ]);
    expect(items(html, "nw--lead")[0]).toContain("Segunda con foto");
    const cards = items(html, "nw--card");
    expect(cards.map((c) => (c.match(/Titular \d+|Primera sin foto|Tercera/) ?? [""])[0])).toEqual([
      "Primera sin foto",
      "Tercera",
    ]);
    expect(cards[0].match(/^<li class="([^"]*)"/)![1].split(" ")).toContain("nw--txt");
  });

  it("ESPN's share-image generator is not a photo (it is a 404 once the event is over: Adesanya's news)", () => {
    for (const host of ["s.espncdn.com", "s.secure.espncdn.com"]) {
      const html = render([
        article({
          headline: "Foto caída",
          imageUrl: `https://${host}/stitcher/sports/mma/ufc/events/600062700.png?templateId=espn.com.share.1`,
        }),
        article({ headline: "Con foto", imageUrl: "https://a.espncdn.com/photo/2026/1203/r1.jpg" }),
      ]);
      expect(items(html, "nw--lead")[0]).toContain("Con foto");
      const card = items(html, "nw--card")[0];
      expect(card).toContain("Foto caída");
      expect(card).not.toContain("<img");
      expect(html).not.toContain("stitcher");
    }
  });

  it("the subtitle promises the date order only when it is kept", () => {
    expect(render([article(), article()])).toContain(
      "<b>Artículos que mencionan a Charles Oliveira</b>, del más reciente al más antiguo",
    );
    const moved = render([article({ imageUrl: null }), article()]);
    expect(moved).not.toContain("del más reciente al más antiguo");
    expect(moved).toContain(
      "<b>Artículos que mencionan a Charles Oliveira</b>: primero, el más reciente con foto; después, el resto por fecha",
    );
    // without any photo the lead is the newest: the order is kept
    expect(render([article({ imageUrl: null }), article({ imageUrl: null })])).toContain("del más reciente al más antiguo");
  });

  it("no story has a photo: the newest is still the big one, as text, and no <img> at all", () => {
    const html = render([article({ imageUrl: null, headline: "Grande sin foto" }), article({ imageUrl: null })]);
    const lead = items(html, "nw--lead")[0];
    expect(lead).toContain("Grande sin foto");
    expect(lead.match(/^<li class="([^"]*)"/)![1].split(" ")).toContain("nw--txt");
    expect(count(html, /<img /g)).toBe(0);
  });
});

describe("NoticiasSection: more than five stories", () => {
  it("8 stories: 5 in the grid, the other 3 folded as text rows, still inside the one fighter-news", () => {
    const news = Array.from({ length: 8 }, () => article());
    const html = render(news);
    expect(count(html, /data-testid="fighter-news"/g)).toBe(1);
    expect(items(html, "nw--lead")).toHaveLength(1);
    expect(items(html, "nw--card")).toHaveLength(4);
    expect(items(html, "nw-row")).toHaveLength(3);
    expect(count(html, /<img /g)).toBe(5);
    expect(html).toMatch(/<details class="nw-more"><summary[^>]*>Ver 3 noticias más/);
    // the folded rows sit inside the container, after the grid
    const box = html.slice(html.indexOf('data-testid="fighter-news"'));
    expect(box.indexOf("nw-more")).toBeGreaterThan(box.indexOf("nw--card"));
    // the last story of the eight is in the page (folded), none is lost
    expect(html).toContain(news[7].headline);
  });

  it("one extra story: «Ver 1 noticia más», singular", () => {
    const html = render(Array.from({ length: 6 }, () => article()));
    expect(html).toMatch(/Ver 1 noticia más</);
  });

  it("a folded row keeps its summary (180 characters at most); without one, nothing", () => {
    const five = Array.from({ length: 5 }, () => article());
    const rows = items(
      render([...five, article({ summary: "El sexto. ".repeat(30) }), article({ summary: null })]),
      "nw-row",
    );
    expect(rows[0]).toMatch(/<p class="nw__s">(El sexto\. )+[^<]{0,12}…<\/p>/);
    expect(rows[0].match(/<p class="nw__s">([^<]*)</)![1].length).toBeLessThanOrEqual(181);
    expect(rows[1]).not.toContain("nw__s");
  });

  it("5 or fewer: no fold", () => {
    expect(render(Array.from({ length: 5 }, () => article()))).not.toContain("nw-more");
  });
});

describe("NoticiasSection: links and the empty state", () => {
  it("a non-http url never reaches an href (safeExternalUrl)", () => {
    const html = render([article({ url: "javascript:alert(1)" })]);
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="#"');
  });

  it("no news: news-empty, and no fighter-news", () => {
    const html = render([]);
    expect(html).toContain('data-testid="news-empty"');
    expect(html).not.toContain("fighter-news");
  });
});

describe("ficha-ac-noticias.css", () => {
  const css = readFileSync(join(process.cwd(), "src/app/fighters/[id]/ficha-ac-noticias.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );

  it("styles the cards (it is not the empty sheet T0 left)", () => {
    for (const piece of [".ficha .nw--lead", ".ficha .nw--card", ".ficha .nw__m", ".ficha .nw-row"]) {
      expect(css, piece).toContain(piece);
    }
  });

  it("the big story is a flat plate with a white rule (D5: no gradient), the frame is 16:9", () => {
    expect(css).toMatch(/\.ficha \.nw--lead\s*\{[^}]*background:\s*var\(--air-plate\)/);
    expect(css).toMatch(/\.ficha \.nw--lead\s*\{[^}]*border-left:\s*5px solid var\(--air-ink\)/);
    expect(css).not.toMatch(/linear-gradient/);
    expect(css).toMatch(/\.ficha \.nw__m\s*\{[^}]*aspect-ratio:\s*16 \/ 9/);
  });

  it("a photo the CDN blocks (NewsImage's grey logo, aria-hidden) hides its frame: the card turns into text", () => {
    expect(css).toMatch(/\.ficha \.nw__m:has\(\[aria-hidden\]\)\s*\{[^}]*display:\s*none/);
  });

  it("never fights NewsImage's Tailwind classes from a layer, and adds no hex", () => {
    expect(css).not.toMatch(/\.(bg-muted|bg-card|bg-primary|octagon)\b/);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});
