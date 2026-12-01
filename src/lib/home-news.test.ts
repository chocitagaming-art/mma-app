import { describe, expect, it } from "vitest";

import { HOME_NEWS_STORIES, homeNewsMeta, pickHomeNews } from "@/lib/home-news";
import type { NewsArticle } from "@/lib/types";

// portada-news (1-dic-2026, final/v2/portada.html §6): the home's «Noticias» is
// one big story (.lead) and a column of five (.story), three with a picture
// and two as text only (.story--txt). No videos: they live in Tendencias and
// in «Vídeos» (the owner's decision 10 of 1-dic, it undoes R10).

const HOUR = 60 * 60 * 1000;
// 1-dic-2026 12:00 in Madrid (11:00 UTC).
const NOW = new Date("2026-12-01T11:00:00Z");
const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * HOUR).toISOString();

function article(
  id: number,
  hoursAgo: number,
  { imageUrl = `https://img.example/${id}.jpg`, source = "Marca" }: { imageUrl?: string | null; source?: string | null } = {},
): NewsArticle {
  return {
    id,
    headline: `Noticia ${id}`,
    summary: null,
    source,
    url: `https://example.com/n/${id}`,
    publishedAt: at(hoursAgo),
    fighterId: null,
    fighterName: null,
    category: null,
    relevance: null,
    imageUrl,
  };
}

// Twelve news with a photo, one every 6 h, newest first (getRecentNews(12)).
const twelve = () => Array.from({ length: 12 }, (_, i) => article(i + 1, 2 + i * 6));

describe("pickHomeNews", () => {
  it("12 news with a photo: the lead is the newest; then 3 stories with a photo and 2 as text, by date", () => {
    // Shuffled on purpose: the order is the date's, not the input's.
    const input = twelve();
    const picked = pickHomeNews([input[3], input[0], input[5], input[1], input[2], input[4], ...input.slice(6)]);
    expect(picked).not.toBeNull();
    expect(picked!.lead.article.id).toBe(1);
    expect(picked!.stories.map((s) => s.item.article.id)).toEqual([2, 3, 4, 5, 6]);
    expect(picked!.stories.map((s) => s.textOnly)).toEqual([false, false, false, true, true]);
    expect(HOME_NEWS_STORIES).toBe(5);
  });

  it("if the newest has no photo, the lead is the first that has one and the other goes to the column", () => {
    const input = twelve();
    input[0] = article(1, 2, { imageUrl: null });
    const picked = pickHomeNews(input)!;
    expect(picked.lead.article.id).toBe(2);
    expect(picked.stories.map((s) => s.item.article.id)).toEqual([1, 3, 4, 5, 6]);
    // Without a photo it can only be text, wherever it falls.
    expect(picked.stories[0].textOnly).toBe(true);
  });

  it("a story without a photo among the first three is text; the rule of the last two still holds", () => {
    const input = twelve();
    input[2] = article(3, 14, { imageUrl: "" });
    const picked = pickHomeNews(input)!;
    expect(picked.stories.map((s) => [s.item.article.id, s.textOnly])).toEqual([
      [2, false],
      [3, true],
      [4, false],
      [5, true],
      [6, true],
    ]);
  });

  it("with 3 news: the lead and 2 stories, no gaps; with 0, nothing", () => {
    const picked = pickHomeNews(twelve().slice(0, 3))!;
    expect(picked.lead.article.id).toBe(1);
    expect(picked.stories.map((s) => s.item.article.id)).toEqual([2, 3]);
    expect(picked.stories.map((s) => s.textOnly)).toEqual([false, false]);
    expect(pickHomeNews([])).toBeNull();
  });

  it("without a single photo there is no lead, so nothing (the lead is a picture)", () => {
    expect(pickHomeNews([article(1, 1, { imageUrl: null }), article(2, 2, { imageUrl: null })])).toBeNull();
  });

  it("a news story repeated (same id) shows once", () => {
    const input = twelve();
    const picked = pickHomeNews([input[0], input[0], input[1], ...input.slice(2)])!;
    const ids = [picked.lead.article.id, ...picked.stories.map((s) => s.item.article.id)];
    expect(ids).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("the same input gives the same order on every call (the ISR page never reshuffles)", () => {
    const a = pickHomeNews(twelve())!;
    const b = pickHomeNews(twelve())!;
    expect(b.stories.map((s) => s.item.article.id)).toEqual(a.stories.map((s) => s.item.article.id));
  });
});

describe("homeNewsMeta", () => {
  it("the sources without repeating, in order of appearance: «UFC Español y Marca»", () => {
    const input = [
      article(1, 20, { source: "UFC Español" }),
      article(2, 22),
      article(3, 24, { source: "UFC Español" }),
      article(4, 26),
    ];
    const picked = pickHomeNews(input)!;
    expect(homeNewsMeta(picked, NOW)).toBe("Actualizado ayer, 30 nov · UFC Español y Marca");
  });

  it("with one source, no «y»; three, with commas", () => {
    expect(homeNewsMeta(pickHomeNews([article(1, 2), article(2, 3)])!, NOW)).toBe("Actualizado hoy, 1 dic · Marca");
    const three = pickHomeNews([
      article(1, 2, { source: "Marca" }),
      article(2, 3, { source: "UFC Español" }),
      article(3, 4, { source: "AS" }),
    ])!;
    expect(homeNewsMeta(three, NOW)).toBe("Actualizado hoy, 1 dic · Marca, UFC Español y AS");
  });

  it("«hoy» / «ayer» from the newest story, in Madrid time (00:30 in Madrid is already «hoy»)", () => {
    // 23:30 UTC on 30-nov = 00:30 on 1-dic in Madrid.
    const justAfterMidnight = article(1, 11.5);
    expect(homeNewsMeta(pickHomeNews([justAfterMidnight])!, NOW)).toBe("Actualizado hoy, 1 dic · Marca");
    // 22:30 UTC on 30-nov = 23:30 on 30-nov in Madrid.
    const lateYesterday = article(1, 12.5);
    expect(homeNewsMeta(pickHomeNews([lateYesterday])!, NOW)).toBe("Actualizado ayer, 30 nov · Marca");
  });

  it("older than yesterday: «Actualizado el 26 nov»; a source missing is «MMA STATUS»", () => {
    const old = pickHomeNews([article(1, 24 * 5, { source: null })])!;
    expect(homeNewsMeta(old, NOW)).toBe("Actualizado el 26 nov · MMA STATUS");
  });

  it("the newest of the shown stories counts even if it went to the column (no photo)", () => {
    const input = [article(1, 2, { imageUrl: null }), article(2, 30)];
    const picked = pickHomeNews(input)!;
    expect(picked.lead.article.id).toBe(2);
    expect(homeNewsMeta(picked, NOW)).toMatch(/^Actualizado hoy, 1 dic/);
  });

  it("no dates at all: only the sources", () => {
    const a = { ...article(1, 1), publishedAt: null };
    expect(homeNewsMeta(pickHomeNews([a])!, NOW)).toBe("Marca");
  });
});
