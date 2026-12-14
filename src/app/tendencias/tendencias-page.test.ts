import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NewsArticle } from "@/lib/types";
import type { ChannelWithVideos, YouTubeVideo } from "@/lib/youtube";

// /tendencias in the Retransmisión design (s22, tanda 4, final/tendencias.html).
//
// BEFORE (29-nov, part «eventos»): the Canales tab (the old /videos) drew one
// card per channel, ALL of them open at once with their six videos
// ([data-channel-card] per channel, 19.000 px of thumbnails on a phone), the
// tabs said «Todo Noticias Vídeos Canales» and the feed was a grid with a
// big card every seven.
// NOW: one cage band with the h1, the headline from the data and the tabs
// («Canales» with its count); «Todo»/«Noticias» open with the lead story and
// three at its side, then the river; «Canales» is an index of channels (real
// links, ?canal=) and ONE shelf with the chosen channel's videos. Nothing of
// funciones.md §10-§11 is lost: the categories with «Todas», «Cargar más»,
// «Ver canal», the six videos playable here and the three empty states
// (11.4: «No hay vídeos disponibles», «No hay canales disponibles»; 10.7).

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/tendencias",
}));

const calls = { news: 0, videos: 0, channels: 0 };
const data: {
  channels: ChannelWithVideos[];
  news: NewsArticle[];
  videos: YouTubeVideo[];
  categories: string[];
} = { channels: [], news: [], videos: [], categories: [] };

vi.mock("@/lib/queries/news", () => ({
  getTrendingNews: async (_n: number, category: string) => {
    calls.news++;
    return category ? data.news.filter((n) => n.category === category) : data.news;
  },
  getNewsCategories: async () => data.categories,
}));
vi.mock("@/lib/youtube", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/youtube")>()),
  getUfcVideos: async ({ category }: { category?: string }) => {
    calls.videos++;
    return category ? data.videos.filter((v) => v.category === category) : data.videos;
  },
  getChannelDirectory: async () => {
    calls.channels++;
    return data.channels;
  },
}));

const { default: TendenciasPage } = await import("@/app/tendencias/page");

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

async function render(params: Record<string, string>) {
  return renderToStaticMarkup(await TendenciasPage({ searchParams: Promise.resolve(params) }));
}

function channel(id: string, title: string, videos: number, avatar: string | null = "https://yt3.ggpht.com/a.jpg"): ChannelWithVideos {
  return {
    handle: `@${id}`,
    channelId: id,
    title,
    avatar,
    subscriberCount: 399000,
    channelUrl: `https://www.youtube.com/@${id}`,
    englishTitles: false,
    videos: Array.from({ length: videos }, (_, i) => ({
      videoId: `${id}-v${i}`,
      title: `Vídeo ${i} de ${title}`,
      thumbnail: `https://i.ytimg.com/vi/${id}-v${i}/hqdefault.jpg`,
      publishedAt: null,
      url: `https://www.youtube.com/watch?v=${id}-v${i}`,
      channelTitle: title,
      category: "analisis" as const,
    })),
  };
}

function article(i: number, category = "entrevista"): NewsArticle {
  return {
    id: i,
    headline: `Noticia ${i}`,
    summary: null,
    source: i % 2 ? "Marca" : "UFC Español",
    url: `https://www.marca.com/${i}`,
    publishedAt: new Date(Date.UTC(2026, 10, 26, 20 - i)).toISOString(),
    fighterId: null,
    fighterName: null,
    category,
    relevance: null,
    imageUrl: `https://img/${i}.jpg`,
  };
}

function clip(i: number): YouTubeVideo {
  return {
    videoId: `yt${i}`,
    title: `Clip ${i}`,
    thumbnail: `https://i.ytimg.com/vi/yt${i}/hqdefault.jpg`,
    // Early on the 27th: behind the first news (their 12 h of bonus, lib/trending.ts), ahead of the rest.
    publishedAt: new Date(Date.UTC(2026, 10, 27, 6 - i)).toISOString(),
    url: `https://www.youtube.com/watch?v=yt${i}`,
    channelTitle: i % 2 ? "IQFight" : "Next MMA",
    category: "historias",
  };
}

beforeEach(() => {
  calls.news = calls.videos = calls.channels = 0;
  data.news = [];
  data.videos = [];
  data.categories = [];
});

describe("/tendencias · la cabecera", () => {
  it("one h1 in the cage band, the four tabs as real links and the headline from the data", async () => {
    data.news = Array.from({ length: 3 }, (_, i) => article(i + 1));
    const html = await render({});
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<section class="band jaula air encendida lh th"[^>]*aria-labelledby="h1"/);
    const nav = /<nav[^>]*aria-label="Tipo de contenido"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    expect(texto(nav)).toBe("Todo Noticias Vídeos Canales 12");
    const actual = nav.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(actual).toHaveLength(1);
    expect(actual[0]).toContain('href="/tendencias"');
    // The headline counts the newest day of the feed (the 26th, in Madrid).
    expect(texto(html)).toMatch(/salieron 3 noticias/);
    expect(html).toContain("<b>3</b>");
  });
});

describe("/tendencias · Todo y Noticias", () => {
  it("the lead story, three at its side and the river; «Cargar más» with how many you see", async () => {
    data.news = Array.from({ length: 16 }, (_, i) => article(i + 1));
    data.videos = Array.from({ length: 4 }, (_, i) => clip(i + 1));
    const html = await render({});
    expect(html.match(/data-lead/g)).toHaveLength(1);
    expect(html.match(/data-story/g)).toHaveLength(3);
    // 12 shown: 1 lead + 3 stories + 8 in the river.
    expect(html.match(/<li[^>]*data-river-item/g)).toHaveLength(8);
    expect(html).toMatch(/<a[^>]*href="\/tendencias\?mostrar=24"[^>]*>Cargar más/);
    expect(texto(html)).toContain("Ves 12 de 20");
    // A news card opens its story in another tab; a video plays here.
    expect(html).toContain('href="https://www.marca.com/1"');
    expect(html).toMatch(/aria-label="Ver: Clip \d"/);
  });

  it("Noticias: the category chips with «Todas», the active one marked", async () => {
    data.news = [article(1, "entrevista"), article(2, "anuncio")];
    data.categories = ["entrevista", "anuncio"];
    const html = await render({ tipo: "noticias", categoria: "anuncio" });
    const chips = /<nav[^>]*aria-label="Categoría"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    expect(texto(chips)).toMatch(/^Todas /);
    expect(chips.match(/aria-current="true"/g)).toHaveLength(1);
    expect(chips).toMatch(/<a [^>]*href="\/tendencias\?tipo=noticias"[^>]*>Todas/);
    expect(texto(html)).toContain("Noticia 2");
    expect(texto(html)).not.toContain("Noticia 1");
  });

  it("🔴 Vídeos: the chips show one word on a phone and say the whole name (tend-1)", async () => {
    data.videos = [clip(0)];
    const html = await render({ tipo: "videos" });
    const chips = /<nav[^>]*aria-label="Categoría"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    expect(chips).toContain('<span>Historias<span class="chip__rest"> de luchadores</span></span>');
    expect(chips.replace(/<\/a>/g, "|").replace(/<[^>]+>/g, "")).toBe(
      "Todas|Historias de luchadores|Resúmenes de eventos|Análisis y predicciones|Entrevistas y previas|",
    );
    // Out of sight, never display:none: the screen reader would lose it.
    const css = readFileSync("src/app/tendencias/tendencias.css", "utf8");
    const rule = css.match(/\.tnd \.chip__rest \{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toContain("clip-path");
    expect(rule).not.toContain("display");
  });

  it("nothing at all: «No hay contenido disponible ahora mismo»", async () => {
    const t = texto(await render({}));
    expect(t).toContain("No hay contenido disponible ahora mismo. Vuelve en un rato.");
  });

  it("an empty category says which and links back to the whole tab", async () => {
    data.videos = [clip(1)];
    const html = await render({ tipo: "videos", categoria: "entrevistas" });
    expect(texto(html)).toContain("Nada en «Entrevistas y previas» ahora mismo");
    expect(html).toMatch(/<a [^>]*href="\/tendencias\?tipo=videos"[^>]*>Ver todos los vídeos/);
  });
});

describe("/tendencias · pestaña Canales (la antigua /videos)", () => {
  it("an index of the channels and ONE shelf, the first by default, without asking for the feed", async () => {
    data.channels = [channel("iqfight", "IQFight", 6), channel("nextmma", "NextMMA", 0), channel("roto", "Roto", 0, null)];
    const html = await render({ tipo: "canales" });
    const t = texto(html);
    const nav = /<nav[^>]*aria-label="Tipo de contenido"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    expect(texto(nav)).toBe("Todo Noticias Vídeos Canales 2");
    expect(nav.match(/<a [^>]*aria-current="page"[^>]*>/g)?.[0]).toContain('href="/tendencias?tipo=canales"');
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    // A channel with videos or at least its avatar shows; one without either does not.
    expect(html.match(/data-channel="/g)).toHaveLength(2);
    expect(t).not.toContain("Roto");
    expect(html).toMatch(/<a [^>]*href="\/tendencias\?tipo=canales&amp;canal=nextmma"/);
    expect(html.match(/<a [^>]*data-channel="iqfight"[^>]*aria-current="true"/g)).toHaveLength(1);
    // The shelf: one, with the chosen channel.
    const shelf = /<section[^>]*data-channel-shelf[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
    expect(html.match(/data-channel-shelf/g)).toHaveLength(1);
    expect(texto(shelf)).toContain("IQFight");
    expect(texto(shelf)).toContain("399 mil suscriptores");
    expect(shelf).toContain('href="https://www.youtube.com/@iqfight"');
    expect(texto(shelf)).toContain("Ver canal");
    expect(shelf.match(/aria-label="Ver: /g)).toHaveLength(6);
    expect(texto(html)).toContain("2 canales de MMA en español");
    // The avatars without our Referer: yt3.ggpht.com answers 429 with it.
    const avatars = html.match(/<span class="av"[^>]*><img [^>]*>/g) ?? [];
    expect(avatars.length).toBeGreaterThan(0);
    for (const img of avatars) expect(img).toContain('referrerPolicy="no-referrer"');
    expect(calls).toEqual({ news: 0, videos: 0, channels: 1 });
  });

  it("?canal= opens that one; without videos, «No hay vídeos disponibles ahora mismo»", async () => {
    data.channels = [channel("iqfight", "IQFight", 6), channel("nextmma", "NextMMA", 0)];
    const html = await render({ tipo: "canales", canal: "nextmma" });
    const shelf = /<section[^>]*data-channel-shelf[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
    expect(texto(shelf)).toContain("NextMMA");
    expect(texto(shelf)).toContain("No hay vídeos disponibles ahora mismo.");
    expect(html.match(/<a [^>]*data-channel="nextmma"[^>]*aria-current="true"/g)).toHaveLength(1);
  });

  it("🔴 «Títulos en inglés» beside the subscribers, in the index and the shelf, only where it is true", async () => {
    data.channels = [channel("iqfight", "IQFight", 1), { ...channel("octagondoctor", "Octagon Doctor", 1), englishTitles: true }];
    const html = await render({ tipo: "canales", canal: "octagondoctor" });
    const lines = [...html.matchAll(/<span class="chan__s">([^<]*)<\/span>/g)].map((m) => texto(m[1]));
    expect(lines).toEqual(["399 mil suscriptores", "399 mil suscriptores · Títulos en inglés"]);
    const shelf = /<section[^>]*data-channel-shelf[^>]*>([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
    expect(texto(shelf)).toContain("399 mil suscriptores · @octagondoctor Títulos en inglés");
  });

  it("sin canales: «No hay canales disponibles ahora mismo»", async () => {
    data.channels = [];
    const t = texto(await render({ tipo: "canales" }));
    expect(t).toContain("No hay canales disponibles ahora mismo.");
  });

  it("las otras pestañas no piden el directorio", async () => {
    await render({ tipo: "videos" });
    await render({});
    expect(calls.channels).toBe(0);
  });
});
