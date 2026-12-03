import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HomeNewsSection } from "@/components/home/home-news-section";
import { LeadStory, SideStory } from "@/components/tendencias/feed";
import type { NewsArticle } from "@/lib/types";

// portada-news (1-dic-2026, final/v2/portada.html §6): «Noticias» is the lead
// story and a column of five, without YouTube; one button, «Más noticias en
// Tendencias»; and «Vídeos» (the slot the page hands over) closes the section.

const NOW = new Date("2026-12-01T11:00:00Z");

function article(id: number, hoursAgo: number, source = "Marca"): NewsArticle {
  return {
    id,
    headline: `Noticia ${id}`,
    summary: null,
    source,
    url: `https://example.com/n/${id}`,
    publishedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(),
    fighterId: null,
    fighterName: null,
    category: "entrevista",
    relevance: null,
    imageUrl: `https://img.example/${id}.jpg`,
  };
}

const twelve = () => Array.from({ length: 12 }, (_, i) => article(i + 1, 2 + i * 6, i % 2 ? "UFC Español" : "Marca"));

const render = (articles: NewsArticle[]) =>
  renderToStaticMarkup(
    createElement(HomeNewsSection, {
      articles,
      now: NOW,
      videoSlot: createElement("div", { "data-slot-marker": "" }, "SLOT"),
    }),
  );

const count = (html: string, re: RegExp) => html.match(re)?.length ?? 0;

/** The opening tag of every element whose class list has `cls`. */
function tagsWithClass(html: string, cls: string): string[] {
  return [...html.matchAll(/<[a-z]+\b[^>]*class="([^"]*)"[^>]*>/g)]
    .filter((m) => m[1].split(/\s+/).includes(cls))
    .map((m) => m[0]);
}

describe("HomeNewsSection", () => {
  it("is the band with the «Noticias» rótulo, its meta and the data-home-feed mark", () => {
    const html = render(twelve());
    expect(html).toMatch(/^<section[^>]*data-home-feed=""/);
    expect(html).toMatch(/<section[^>]*class="band band--2 hnews"/);
    expect(html).toContain('<h2 class="rotulo__t" id="news-t">Noticias</h2>');
    expect(html).toContain('<p class="rotulo__m">Actualizado hoy, 1 dic · Marca y UFC Español</p>');
    // The old heading of R10 is gone.
    expect(html).not.toContain("Noticias y vídeos");
  });

  it("paints a.lead with an h3 and 5 .story, 2 of them .story--txt without a picture", () => {
    const html = render(twelve());
    const leads = tagsWithClass(html, "lead");
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatch(/^<a /);
    const lead = html.slice(html.indexOf(leads[0]), html.indexOf("</a>", html.indexOf(leads[0])));
    expect(lead).toContain("<h3>Noticia 1</h3>");
    expect(lead).not.toContain("<h2");
    // Far down the home: the lead's picture is lazy here (eager on /tendencias).
    expect(lead).toContain('loading="lazy"');

    const stories = tagsWithClass(html, "story");
    expect(stories).toHaveLength(5);
    const text = stories.filter((tag) => tag.includes("story--txt"));
    expect(text).toHaveLength(2);
    for (const tag of text) {
      const start = html.indexOf(tag);
      const body = html.slice(start, html.indexOf("</a>", start));
      expect(body, "a text story carries no picture").not.toContain("<img");
      expect(body).not.toContain("story__img");
    }
    // The three with a picture keep it.
    expect(count(html, /class="[^"]*story__img/g)).toBe(3);
  });

  it("every piece opens the source in another tab and is marked as news; no video at all", () => {
    const html = render(twelve());
    const pieces = [...html.matchAll(/<a [^>]*data-feed-item="[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(pieces).toHaveLength(6);
    for (const tag of pieces) {
      expect(tag).toContain('target="_blank"');
      expect(tag).toContain('rel="noreferrer"');
      expect(tag).toContain('data-feed-item="news"');
    }
    expect(html).not.toContain('data-feed-item="video"');
    expect(html).not.toContain("data-facade-play");
  });

  it("one button only, «Más noticias en Tendencias», a btn--line with its arrow", () => {
    const html = render(twelve());
    expect(html).toMatch(/<a class="btn btn--line" href="\/tendencias">Más noticias en Tendencias<svg class="ico"/);
    expect(html).not.toContain("Próximas carteleras");
    expect(html).not.toContain("Más noticias y vídeos");
  });

  it("the column is .hnews__side, never the bare .side: retransmision.css styles that class site-wide", () => {
    // retransmision.css gives .side its /contacto look («Antes de escribir»):
    // a 2 px black rule on top, 68ch wide under 1000 px, .side p at 0.95rem in
    // --ink-2 and .side a underlined with 8 px of padding. Same layer as
    // portada-feed.css and more specific than .btn or .meta, so it won: the
    // «Más noticias en Tendencias» button came out underlined.
    const css = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
    expect(css("../../app/retransmision.css"), "the reason for this test went away").toMatch(/^\.side\{/m);

    const html = render(twelve());
    expect(tagsWithClass(html, "side"), "the column still carries .side").toHaveLength(0);
    const column = tagsWithClass(html, "hnews__side");
    expect(column).toHaveLength(1);
    // The five stories and the button live in it.
    const start = html.indexOf(column[0]);
    const inside = html.slice(start, html.indexOf("data-slot-marker"));
    expect(tagsWithClass(inside, "story")).toHaveLength(5);
    expect(inside).toContain("Más noticias en Tendencias");
    // And the home's CSS no longer selects .side anywhere (comments aside).
    const rules = css("../../app/portada-feed.css").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(rules).not.toMatch(/\.side(?![\w-])/);
  });

  it("«Vídeos» (the slot) closes the section, after the news and the button", () => {
    const html = render(twelve());
    const slot = html.indexOf("data-slot-marker");
    expect(slot).toBeGreaterThan(html.lastIndexOf('data-feed-item="news"'));
    expect(slot).toBeGreaterThan(html.indexOf("Más noticias en Tendencias"));
  });

  it("without news: no «Noticias», no button, but the slot is still there", () => {
    const html = render([]);
    expect(html).toContain("data-home-feed");
    expect(html).not.toContain("Noticias");
    expect(html).not.toContain("Más noticias en Tendencias");
    expect(html).toContain("SLOT");
  });

  it("with 3 news: the lead and 2 stories, no gaps", () => {
    const html = render(twelve().slice(0, 3));
    expect(tagsWithClass(html, "lead")).toHaveLength(1);
    expect(tagsWithClass(html, "story")).toHaveLength(2);
    expect(tagsWithClass(html, "story--txt")).toHaveLength(0);
  });
});

describe("the /tendencias pieces keep their defaults", () => {
  const item = { type: "news" as const, date: NOW.toISOString(), article: article(1, 0) };
  it("LeadStory: h2 and an eager picture", () => {
    const html = renderToStaticMarkup(createElement(LeadStory, { item, now: NOW }));
    expect(html).toContain("<h2>Noticia 1</h2>");
    expect(html).toContain('loading="eager"');
  });
  it("SideStory: with its picture, not .story--txt", () => {
    const html = renderToStaticMarkup(createElement(SideStory, { item, now: NOW }));
    expect(html).toMatch(/^<a class="story"/);
    expect(html).toContain("story__img");
  });
});
