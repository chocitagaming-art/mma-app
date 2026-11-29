import { describe, expect, it } from "vitest";

import {
  channelSlug,
  channelsHeadline,
  feedDayLabel,
  feedHeadline,
  feedMeta,
  madridDayKey,
  type HeadSeg,
} from "@/lib/tendencias-view";
import type { TrendingItem } from "@/lib/trending";
import type { ChannelWithVideos } from "@/lib/youtube";

// s22, tanda 4 (final/tendencias.html): the headline of each tab is written
// from the feed («Ayer salieron 3 noticias y 1 vídeo»), with Madrid's days.

const NOW = new Date("2026-11-27T10:00:00+01:00");

function news(id: number, date: string | null, source = "Marca"): TrendingItem {
  return {
    type: "news",
    date,
    article: { id, headline: `N${id}`, url: "https://x", imageUrl: null, source, category: "general", publishedAt: date } as never,
  };
}
function video(id: string, date: string | null, channel = "IQFight"): TrendingItem {
  return {
    type: "video",
    date,
    video: { videoId: id, title: id, thumbnail: "", publishedAt: date, url: "", channelTitle: channel, category: "historias" },
  };
}
// Intl puts a no-break space in «3,8 mil» (it must not break there): compared as a space.
const text = (segs: HeadSeg[]) =>
  segs.map((s) => (typeof s === "string" ? s : `[${s.b}]`)).join("").replace(/ /g, " ");

describe("days in Madrid", () => {
  it("23:30 UTC of the 26th is already the 27th in Madrid", () => {
    expect(madridDayKey("2026-11-26T23:30:00Z")).toBe("2026-11-27");
    expect(madridDayKey(null)).toBeNull();
    expect(madridDayKey("roto")).toBeNull();
  });
  it("hoy, ayer, «24 nov» and another year with its year", () => {
    expect(feedDayLabel("2026-11-27T08:00:00+01:00", NOW)).toBe("hoy");
    expect(feedDayLabel("2026-11-26T22:00:00+01:00", NOW)).toBe("ayer");
    expect(feedDayLabel("2026-11-24T12:00:00+01:00", NOW)).toBe("24 nov");
    expect(feedDayLabel("2025-11-24T12:00:00+01:00", NOW)).toBe("24 nov 2025");
  });
});

describe("feedHeadline", () => {
  const feed = [
    news(1, "2026-11-26T20:00:00+01:00"),
    news(2, "2026-11-26T18:00:00+01:00", "UFC Español"),
    video("v1", "2026-11-26T12:00:00+01:00"),
    news(3, "2026-11-26T10:00:00+01:00"),
    news(4, "2026-11-25T10:00:00+01:00"),
    video("v2", "2026-11-24T10:00:00+01:00", "Next MMA"),
  ];
  it("Todo: what came out on the newest day", () => {
    expect(text(feedHeadline("todo", feed, NOW)!.segs)).toBe("Ayer salieron [3] noticias y [1] vídeo");
    expect(text(feedHeadline("todo", [video("v", "2026-11-27T09:00:00+01:00")], NOW)!.segs)).toBe("Hoy ha salido [1] vídeo");
    expect(text(feedHeadline("todo", [news(9, "2026-11-20T09:00:00+01:00")], NOW)!.segs)).toBe("El 20 nov salió [1] noticia");
  });
  it("Todo without dates says how many there are, never a made-up day", () => {
    expect(text(feedHeadline("todo", [news(1, null), news(2, null)], NOW)!.segs)).toBe("[2] noticias y vídeos de MMA");
  });
  it("Noticias: how many, in how many days, and the biggest source", () => {
    const items = feed.filter((i) => i.type === "news");
    const h = feedHeadline("noticias", items, NOW)!;
    expect(text(h.segs)).toBe("[4] noticias en 2 días, [3] de Marca");
    expect(h.lede).toBe("Los titulares de Marca y UFC Español. Cada uno abre la noticia en su web.");
    expect(text(feedHeadline("noticias", [news(1, "2026-11-26T10:00:00Z"), news(2, "2026-11-26T11:00:00Z")], NOW, "Entrevista")!.segs)).toBe(
      "[2] noticias de «Entrevista» en un día, todas de Marca",
    );
  });
  it("Vídeos: how many and from how many channels", () => {
    const items = feed.filter((i) => i.type === "video");
    expect(text(feedHeadline("videos", items, NOW)!.segs)).toBe("[2] vídeos recientes de [2] canales");
  });
  it("an empty tab has no headline (the page shows its empty state)", () => {
    expect(feedHeadline("todo", [], NOW)).toBeNull();
  });
  it("no more than two figures in bold (entonación B)", () => {
    for (const kind of ["todo", "noticias", "videos"] as const) {
      const segs = feedHeadline(kind, feed, NOW)!.segs;
      expect(segs.filter((s) => typeof s !== "string").length).toBeLessThanOrEqual(2);
    }
  });
});

describe("feedMeta and the channels", () => {
  it("the newest day and who writes it", () => {
    expect(feedMeta([news(1, "2026-11-26T20:00:00+01:00"), news(2, null, "UFC Español"), video("v", null)], NOW)).toBe(
      "Lo último, de ayer (26 nov) · Marca, UFC Español y 1 canal de YouTube",
    );
    expect(feedMeta([], NOW)).toBeNull();
  });
  it("«12 canales…, de 3,8 mil a 1 M de suscriptores»", () => {
    const ch = (n: number | null) => ({ subscriberCount: n }) as ChannelWithVideos;
    expect(text(channelsHeadline([ch(3800), ch(1_000_000), ch(null)])!.segs)).toBe(
      "[3] canales de MMA en español, de 3,8 mil a 1 M de suscriptores",
    );
    expect(text(channelsHeadline([ch(null)])!.segs)).toBe("[1] canal de MMA en español");
    expect(channelsHeadline([])).toBeNull();
    expect(channelSlug("@IQFight")).toBe("iqfight");
  });
});
