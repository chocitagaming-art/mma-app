import { feedDayLabel } from "@/lib/tendencias-view";
import { mergeTrendingItems, type TrendingItem } from "@/lib/trending";
import type { NewsArticle } from "@/lib/types";

// The home's «Noticias» (portada-news, 1-dic-2026, final/v2/portada.html §6):
// one big story (.lead, always with a picture) and a column of five (.story),
// three with a picture and the last two as text only (.story--txt). No videos:
// they went to Tendencias and to «Vídeos» (the owner's decision 10 of 1-dic,
// which undoes R10 of 18-oct). The pieces are the ones /tendencias already
// draws (components/tendencias/feed.tsx: LeadStory, SideStory).
//
// Pure (no Next, no database), so the order, the cut and the meta line are
// unit-tested. The same input gives the same order on every call: the order is
// mergeTrendingItems' (newest first, stable on equal dates), so the ISR page
// never reshuffles between revalidations.

export type HomeNewsItem = Extract<TrendingItem, { type: "news" }>;
export type HomeNewsStory = { item: HomeNewsItem; textOnly: boolean };
export type HomeNews = { lead: HomeNewsItem; stories: HomeNewsStory[] };

/** Stories in the column beside the lead. */
export const HOME_NEWS_STORIES = 5;
/** Of those, how many may carry a picture (the rest are text, as in the mock-up). */
export const HOME_NEWS_WITH_PHOTO = 3;

const SHORT_DAY = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short" });

const hasPhoto = (article: NewsArticle) => Boolean(article.imageUrl?.trim());

/**
 * The lead and the column. null when there is no news with a picture: the
 * lead is a picture with its headline over it, and without one there is no
 * «Noticias» to draw.
 *
 *   · The lead is the newest story WITH a picture. A newer one without a
 *     picture does not get lost: it goes to the column, as text.
 *   · The column is the next five by date. The first three keep their
 *     picture; the last two are text. A story without a picture is text
 *     wherever it falls.
 *   · A story repeated (same id) shows once.
 */
export function pickHomeNews(articles: NewsArticle[]): HomeNews | null {
  const seen = new Set<number>();
  const unique = articles.filter((article) => {
    if (seen.has(article.id)) return false;
    seen.add(article.id);
    return true;
  });
  const items = mergeTrendingItems(unique, []).filter((item): item is HomeNewsItem => item.type === "news");
  const leadIndex = items.findIndex((item) => hasPhoto(item.article));
  if (leadIndex < 0) return null;

  const lead = items[leadIndex];
  const stories = items
    .filter((_, i) => i !== leadIndex)
    .slice(0, HOME_NEWS_STORIES)
    .map((item, i) => ({ item, textOnly: i >= HOME_NEWS_WITH_PHOTO || !hasPhoto(item.article) }));
  return { lead, stories };
}

function listEs(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

function timeOf(item: HomeNewsItem): number {
  const t = item.date ? new Date(item.date).getTime() : Number.NaN;
  return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
}

/**
 * The rótulo's meta: «Actualizado ayer, 30 nov · UFC Español y Marca». The day
 * is the newest SHOWN story's, in Madrid time («hoy», «ayer» with the date,
 * or «el 26 nov»); the sources are the shown ones, without repeating, in the
 * order they appear (the lead first). A story without a source is «MMA STATUS».
 */
export function homeNewsMeta(news: HomeNews, now: Date): string {
  const shown = [news.lead, ...news.stories.map((story) => story.item)];
  const parts: string[] = [];

  const newest = shown.reduce<HomeNewsItem | null>(
    (best, item) => (timeOf(item) > (best ? timeOf(best) : Number.NEGATIVE_INFINITY) ? item : best),
    null,
  );
  const label = newest ? feedDayLabel(newest.date, now) : null;
  if (newest?.date && label) {
    const exact = SHORT_DAY.format(new Date(newest.date)).replace(".", "");
    parts.push(label === "hoy" || label === "ayer" ? `Actualizado ${label}, ${exact}` : `Actualizado el ${label}`);
  }

  const sources = [...new Set(shown.map((item) => item.article.source?.trim() || "MMA STATUS"))];
  parts.push(listEs(sources));
  return parts.join(" · ");
}
