import type { HeadSeg } from "@/lib/headline-segs";
import type { TrendingItem } from "@/lib/trending";
import type { ChannelWithVideos } from "@/lib/youtube";

// What /tendencias says about its own feed (s22, tanda 4, final/tendencias.html):
// the headline written from the data for each tab («Ayer salieron 3 noticias y
// 1 vídeo»), the rótulo's meta line and the day each card shows. PURE: the
// clock comes in as `now`, the days are Madrid's (the readers are in Spain, and
// at 00:30 a story from 23:50 is «ayer», not «hoy» as in UTC).
// The YouTubeVideo/ChannelWithVideos imports are types only (youtube.ts is
// server-only at runtime).

/** A piece of a headline: plain text, or the figure that goes in <b> (lib/headline-segs.ts). */
export type { HeadSeg };
export type FeedHeadline = { segs: HeadSeg[]; lede: string };

const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const SHORT_DAY = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short" });
const SHORT_DAY_YEAR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  day: "numeric",
  month: "short",
  year: "numeric",
});

// Suscriptores compactos en español: 399000 → "399 mil", 1010000 → "1 M".
const SUBS_FMT = new Intl.NumberFormat("es-ES", { notation: "compact", maximumFractionDigits: 1 });

export function formatSubscribers(count: number): string {
  return SUBS_FMT.format(count);
}

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "2026-11-26": the Madrid calendar day of a timestamp, or null. */
export function madridDayKey(value: string | null | undefined): string | null {
  const date = parse(value);
  return date ? DAY_KEY.format(date) : null;
}

function dayDiff(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T12:00:00Z`) - Date.parse(`${fromKey}T12:00:00Z`)) / 86_400_000);
}

/** The day a card shows: «hoy», «ayer», «24 nov» or, another year, «24 nov 2025». */
export function feedDayLabel(value: string | null | undefined, now: Date): string | null {
  const date = parse(value);
  if (!date) return null;
  const key = DAY_KEY.format(date);
  const diff = dayDiff(key, DAY_KEY.format(now));
  if (diff === 0) return "hoy";
  if (diff === 1) return "ayer";
  return key.slice(0, 4) === DAY_KEY.format(now).slice(0, 4)
    ? SHORT_DAY.format(date).replace(".", "")
    : SHORT_DAY_YEAR.format(date).replace(".", "").replace(" de ", " ");
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function listEs(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

function newsSources(items: TrendingItem[]): string[] {
  const counts = new Map<string, number>();
  for (const it of items) {
    if (it.type !== "news") continue;
    const source = it.article.source?.trim() || "MMA STATUS";
    counts.set(source, (counts.get(source) ?? 0) + 1);
  }
  // The biggest source first (Marca, then UFC Español…), ties alphabetically.
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")).map(([s]) => s);
}

function videoChannels(items: TrendingItem[]): number {
  return new Set(items.flatMap((it) => (it.type === "video" ? [it.video.channelTitle] : []))).size;
}

/** The newest dated item's Madrid day, or null when nothing has a date. */
function latestDay(items: TrendingItem[]): { key: string; iso: string } | null {
  let best: { key: string; iso: string; t: number } | null = null;
  for (const it of items) {
    const date = parse(it.date);
    if (!date) continue;
    if (!best || date.getTime() > best.t) best = { key: DAY_KEY.format(date), iso: it.date as string, t: date.getTime() };
  }
  return best ? { key: best.key, iso: best.iso } : null;
}

/**
 * The rótulo's meta: «Lo último, de ayer (26 nov) · Marca, UFC Español y 3 canales de YouTube».
 * null with an empty feed.
 */
export function feedMeta(items: TrendingItem[], now: Date): string | null {
  if (items.length === 0) return null;
  const latest = latestDay(items);
  const parts: string[] = [];
  if (latest) {
    const label = feedDayLabel(latest.iso, now) as string;
    const exact = SHORT_DAY.format(new Date(latest.iso)).replace(".", "");
    parts.push(label === "hoy" || label === "ayer" ? `Lo último, de ${label} (${exact})` : `Lo último, del ${label}`);
  }
  const sources = newsSources(items);
  const channels = videoChannels(items);
  const who = [...sources, ...(channels ? [`${channels} ${plural(channels, "canal", "canales")} de YouTube`] : [])];
  if (who.length) parts.push(listEs(who));
  return parts.join(" · ") || null;
}

/**
 * The headline of «Todo», «Noticias» or «Vídeos», from the whole feed of the
 * tab (before «Cargar más» cuts it). `category`: the label of the active chip.
 * null with nothing to say (the page shows its empty state).
 */
export function feedHeadline(
  kind: "todo" | "noticias" | "videos",
  items: TrendingItem[],
  now: Date,
  category?: string | null,
): FeedHeadline | null {
  if (items.length === 0) return null;
  const news = items.filter((it) => it.type === "news").length;
  const videos = items.length - news;
  const of = category ? ` de «${category}»` : "";

  if (kind === "todo") {
    const latest = latestDay(items);
    const lede =
      "Noticias y vídeos de MMA en español, ordenados por fecha. Los vídeos se ven aquí mismo, de uno en uno.";
    if (!latest) {
      return { segs: [{ b: String(items.length) }, ` ${plural(items.length, "noticia o vídeo", "noticias y vídeos")} de MMA`], lede };
    }
    const sameDay = items.filter((it) => madridDayKey(it.date) === latest.key);
    const n = sameDay.filter((it) => it.type === "news").length;
    const v = sameDay.length - n;
    const label = feedDayLabel(latest.iso, now) as string;
    const total = sameDay.length;
    const verb =
      label === "hoy"
        ? `Hoy ${plural(total, "ha salido", "han salido")} `
        : label === "ayer"
          ? `Ayer ${plural(total, "salió", "salieron")} `
          : `El ${label} ${plural(total, "salió", "salieron")} `;
    const segs: HeadSeg[] = [verb];
    if (n) segs.push({ b: String(n) }, ` ${plural(n, "noticia", "noticias")}`);
    if (n && v) segs.push(" y ");
    if (v) segs.push({ b: String(v) }, ` ${plural(v, "vídeo", "vídeos")}`);
    return { segs, lede };
  }

  if (kind === "noticias") {
    const days = new Set(items.map((it) => madridDayKey(it.date)).filter(Boolean)).size;
    const sources = newsSources(items);
    const top = sources[0];
    const topCount = items.filter((it) => it.type === "news" && (it.article.source?.trim() || "MMA STATUS") === top).length;
    const segs: HeadSeg[] = [{ b: String(news) }, ` ${plural(news, "noticia", "noticias")}${of}`];
    if (days > 0) segs.push(` en ${days === 1 ? "un día" : `${days} días`}`);
    if (sources.length > 1) segs.push(", ", { b: String(topCount) }, ` de ${top}`);
    else if (top && news > 1) segs.push(`, todas de ${top}`);
    else if (top) segs.push(`, de ${top}`);
    return {
      segs,
      lede: `Los titulares de ${listEs(sources)}. Cada uno abre la noticia en su web.`,
    };
  }

  const channels = videoChannels(items);
  return {
    segs: [
      { b: String(videos) },
      ` ${plural(videos, "vídeo reciente", "vídeos recientes")}${of} de `,
      { b: String(channels) },
      ` ${plural(channels, "canal", "canales")}`,
    ],
    lede: "En español y sin cortos. Se ven aquí mismo, de uno en uno.",
  };
}

/** «12 canales de MMA en español, de 3,8 mil a 1 M de suscriptores». */
export function channelsHeadline(channels: ChannelWithVideos[]): FeedHeadline | null {
  if (channels.length === 0) return null;
  const subs = channels.map((c) => c.subscriberCount).filter((n): n is number => n != null && n > 0);
  const segs: HeadSeg[] = [
    { b: String(channels.length) },
    ` ${plural(channels.length, "canal", "canales")} de MMA en español`,
  ];
  if (subs.length >= 2) {
    const lo = Math.min(...subs);
    const hi = Math.max(...subs);
    if (lo !== hi) segs.push(`, de ${formatSubscribers(lo)} a ${formatSubscribers(hi)} de suscriptores`);
  }
  return {
    segs,
    lede: "Elige un canal y mira sus seis últimos vídeos sin salir de aquí.",
  };
}

/** The handle as it travels in ?canal= («@IQFight» → «iqfight»). */
export function channelSlug(handle: string): string {
  return handle.replace(/^@/, "").toLowerCase();
}
