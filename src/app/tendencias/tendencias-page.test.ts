import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ChannelWithVideos } from "@/lib/youtube";

// s22, tanda 4 (29-nov-2026): /videos, the directory of Spanish MMA channels,
// is the «Canales» tab of Tendencias (DESIGN.md rule 1; next.config.ts sends
// /videos there with a 308). Nothing of /videos is lost (funciones.md §11):
// one card per channel with its avatar, name, subscribers and «Ver canal»,
// its last videos playable here, «No hay vídeos disponibles» for a channel
// without them and «No hay canales disponibles» when YouTube does not answer.
// The other tabs keep their feed; the Canales tab does not ask for it.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/tendencias",
}));

const calls = { news: 0, videos: 0, channels: 0 };
const data: { channels: ChannelWithVideos[] } = { channels: [] };

vi.mock("@/lib/queries/news", () => ({
  getTrendingNews: async () => {
    calls.news++;
    return [];
  },
  getNewsCategories: async () => [],
}));
vi.mock("@/lib/youtube", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/youtube")>()),
  getUfcVideos: async () => {
    calls.videos++;
    return [];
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

beforeEach(() => {
  calls.news = calls.videos = calls.channels = 0;
});

describe("/tendencias · pestaña Canales (la antigua /videos)", () => {
  it("cuatro pestañas, Canales la actual, y el directorio sin pedir el feed", async () => {
    data.channels = [channel("iqfight", "IQFight", 6), channel("nextmma", "NextMMA", 0), channel("roto", "Roto", 0, null)];
    const html = await render({ tipo: "canales" });
    const t = texto(html);
    const nav = /<nav[^>]*aria-label="Tipo de contenido"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    expect(texto(nav)).toBe("Todo Noticias Vídeos Canales");
    // One h1 (the old /videos had its own; Tendencias had none).
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    const actual = nav.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
    expect(actual).toHaveLength(1);
    expect(actual[0]).toContain('href="/tendencias?tipo=canales"');
    // A channel with videos or at least its avatar shows; one without either does not.
    expect(html.match(/data-channel-card/g)).toHaveLength(2);
    expect(t).toContain("IQFight");
    expect(t).toContain("399 mil suscriptores");
    expect(html).toContain('href="https://www.youtube.com/@iqfight"');
    expect(t).toContain("Vídeo 5 de IQFight");
    expect(t).toContain("No hay vídeos disponibles ahora mismo.");
    expect(t).not.toContain("Roto");
    expect(calls).toEqual({ news: 0, videos: 0, channels: 1 });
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
