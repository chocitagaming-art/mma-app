import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CHANNEL_DIRECTORY,
  getChannelDirectory,
  getUfcVideos,
  parseIsoDuration,
  regionAllows,
  isAgeRestricted,
  isShort,
  isPlayableInSpain,
  uniqueVideos,
  YOUTUBE_CATEGORIES,
  type VideoDetail,
  type YouTubeVideo,
} from "@/lib/youtube";

describe("parseIsoDuration", () => {
  it("parsea horas/minutos/segundos", () => {
    expect(parseIsoDuration("PT45S")).toBe(45);
    expect(parseIsoDuration("PT2M10S")).toBe(130);
    expect(parseIsoDuration("PT1H2M3S")).toBe(3723);
    expect(parseIsoDuration("PT0S")).toBe(0);
    expect(parseIsoDuration("")).toBe(0);
  });
});

describe("regionAllows", () => {
  it("aplica blocked/allowed para ES", () => {
    expect(regionAllows({ blocked: ["ES"] })).toBe(false);
    expect(regionAllows({ allowed: ["MX"] })).toBe(false);
    expect(regionAllows({ allowed: ["ES", "MX"] })).toBe(true);
    expect(regionAllows(undefined)).toBe(true);
  });
});

describe("isAgeRestricted", () => {
  it("detecta ytAgeRestricted", () => {
    const yes: VideoDetail = {
      id: "a",
      contentDetails: { contentRating: { ytRating: "ytAgeRestricted" } },
    };
    const no: VideoDetail = { id: "b", contentDetails: { contentRating: {} } };
    expect(isAgeRestricted(yes)).toBe(true);
    expect(isAgeRestricted(no)).toBe(false);
  });
});

describe("isShort", () => {
  it("descarta < 75s; conserva >= 75s", () => {
    expect(isShort({ id: "a", contentDetails: { duration: "PT60S" } })).toBe(true);
    expect(isShort({ id: "b", contentDetails: { duration: "PT75S" } })).toBe(false);
    expect(isShort({ id: "c", contentDetails: { duration: "PT2M" } })).toBe(false);
  });
});

describe("isPlayableInSpain", () => {
  it("rechaza no-embebibles, geo-bloqueados y age-restricted", () => {
    expect(
      isPlayableInSpain({
        id: "a",
        status: { embeddable: false },
        contentDetails: { duration: "PT5M" },
      }),
    ).toBe(false);
    expect(
      isPlayableInSpain({
        id: "b",
        contentDetails: { duration: "PT5M", regionRestriction: { blocked: ["ES"] } },
      }),
    ).toBe(false);
    expect(
      isPlayableInSpain({
        id: "c",
        contentDetails: {
          duration: "PT5M",
          contentRating: { ytRating: "ytAgeRestricted" },
        },
      }),
    ).toBe(false);
    expect(
      isPlayableInSpain({
        id: "d",
        status: { embeddable: true },
        contentDetails: { duration: "PT5M" },
      }),
    ).toBe(true);
  });

  it("rechaza los vídeos marcados para niños (madeForKids); sin el campo, pasan", () => {
    expect(
      isPlayableInSpain({
        id: "e",
        status: { embeddable: true, madeForKids: true },
        contentDetails: { duration: "PT5M" },
      }),
    ).toBe(false);
    expect(
      isPlayableInSpain({
        id: "f",
        status: { embeddable: true, madeForKids: false },
        contentDetails: { duration: "PT5M" },
      }),
    ).toBe(true);
    // Una respuesta sin el campo no tira el vídeo, igual que sin embeddable.
    expect(isPlayableInSpain({ id: "g", contentDetails: { duration: "PT5M" } })).toBe(true);
  });
});

describe("YOUTUBE_CATEGORIES", () => {
  it("expone exactamente las 4 secciones visibles en orden", () => {
    expect(YOUTUBE_CATEGORIES.map((c) => c.key)).toEqual([
      "historias",
      "resumenes",
      "analisis",
      "entrevistas",
    ]);
    expect(YOUTUBE_CATEGORIES.find((c) => c.key === "historias")?.label).toBe(
      "Historias de luchadores",
    );
  });

  it("🔴 the short name is how the whole one starts: the phone shows one and reads the other", () => {
    expect(YOUTUBE_CATEGORIES.map((c) => c.short)).toEqual(["Historias", "Resúmenes", "Análisis", "Entrevistas"]);
    for (const c of YOUTUBE_CATEGORIES) expect(c.label.startsWith(`${c.short} `)).toBe(true);
  });
});

// ── Integración: getUfcVideos con fetch mockeado ─────────────────────────────
function json(body: unknown) {
  return { ok: true, json: async () => body } as unknown as Response;
}
function snippet(videoId: string, title: string, publishedAt: string) {
  return {
    snippet: { resourceId: { videoId }, title, publishedAt, thumbnails: {} },
  };
}
// videos.list como la API de verdad: de cada vídeo llegan el id y SOLO los
// parts que pide la URL. Con una respuesta fija, quitar status del part no
// ponía ningún test en rojo: embeddable y madeForKids seguían llegando.
function videosList(items: VideoDetail[]) {
  return async (input: unknown) => {
    const parts = new Set(new URL(String(input)).searchParams.get("part")?.split(","));
    return json({
      items: items.map((it) =>
        Object.fromEntries(Object.entries(it).filter(([k]) => k === "id" || parts.has(k))),
      ),
    });
  };
}

describe("getUfcVideos (con API key)", () => {
  beforeEach(() => {
    process.env.YOUTUBE_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.YOUTUBE_API_KEY;
  });

  it("descarta Shorts, geo-bloqueados, no-embebibles, age-restricted y los marcados para niños", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          items: [
            snippet("ok1", "Historia larga", "2026-06-20T00:00:00Z"),
            snippet("short1", "Short", "2026-06-21T00:00:00Z"),
            snippet("geo1", "Bloqueado", "2026-06-22T00:00:00Z"),
            snippet("age1", "Brutal KO", "2026-06-23T00:00:00Z"),
            snippet("kids1", "Para niños", "2026-06-24T00:00:00Z"),
            snippet("noembed1", "Sin embed", "2026-06-25T00:00:00Z"),
          ],
        }),
      )
      .mockImplementationOnce(
        videosList([
          { id: "ok1", contentDetails: { duration: "PT10M" }, status: { embeddable: true } },
          { id: "short1", contentDetails: { duration: "PT45S" }, status: { embeddable: true } },
          {
            id: "geo1",
            contentDetails: { duration: "PT10M", regionRestriction: { blocked: ["ES"] } },
            status: { embeddable: true },
          },
          {
            id: "age1",
            contentDetails: {
              duration: "PT10M",
              contentRating: { ytRating: "ytAgeRestricted" },
            },
            status: { embeddable: true },
          },
          {
            id: "kids1",
            contentDetails: { duration: "PT10M" },
            status: { embeddable: true, madeForKids: true },
          },
          {
            id: "noembed1",
            contentDetails: { duration: "PT10M" },
            status: { embeddable: false },
          },
        ]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const videos = await getUfcVideos({ category: "historias", limit: 6 });
    expect(videos.map((v) => v.videoId)).toEqual(["ok1"]);
  });

  // tend-2: YouTube calls UFC Español «ufcespanol», and that is what the cards said.
  it("🔴 the channel's name is ours, whatever YouTube calls it", async () => {
    const item = snippet("u1", "Careo", "2026-12-12T00:00:00Z");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ items: [{ snippet: { ...item.snippet, videoOwnerChannelTitle: "ufcespanol" } }] }))
      .mockImplementationOnce(
        videosList([{ id: "u1", contentDetails: { duration: "PT10M" }, status: { embeddable: true } }]),
      );
    vi.stubGlobal("fetch", fetchMock);
    const videos = await getUfcVideos({ category: "entrevistas", limit: 6 });
    expect(videos.map((v) => v.channelTitle)).toEqual(["UFC Español"]);
  });

  it("con key, si el filtrado deja 0, NO cae a RSS", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ items: [snippet("short1", "x", "2026-06-21T00:00:00Z")] }))
      .mockResolvedValueOnce(
        json({
          items: [{ id: "short1", contentDetails: { duration: "PT30S" }, status: { embeddable: true } }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const videos = await getUfcVideos({ category: "historias", limit: 6 });
    expect(videos).toEqual([]);
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toContain("feeds/videos.xml");
    }
  });

  it("descarta candidatos ausentes en videos.list (privado/borrado)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          items: [
            snippet("ok1", "A", "2026-06-20T00:00:00Z"),
            snippet("gone", "B", "2026-06-21T00:00:00Z"),
          ],
        }),
      )
      .mockResolvedValueOnce(
        json({ items: [{ id: "ok1", contentDetails: { duration: "PT10M" }, status: { embeddable: true } }] }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const videos = await getUfcVideos({ category: "historias", limit: 6 });
    expect(videos.map((v) => v.videoId)).toEqual(["ok1"]);
  });

  it("filtra por título (query) en la rama API", async () => {
    // categoría 'resumenes' = Eurosport(query 'UFC') + Next MMA(query 'resumen').
    // Los 2 canales se piden EN PARALELO (Promise.all), así que el mock responde
    // según la URL, no por orden de invocación.
    const fetchMock = vi.fn((input: unknown) => {
      const u = String(input);
      if (u.includes("playlistItems") && u.includes("UUcDVs7ZH1I3Z1vKqjQuSBBg")) {
        return Promise.resolve(
          json({
            items: [
              snippet("e1", "Ciclismo Tour", "2026-06-20T00:00:00Z"),
              snippet("e2", "Combate UFC Bakú", "2026-06-21T00:00:00Z"),
            ],
          }),
        );
      }
      if (u.includes("playlistItems") && u.includes("UU3v8OQyx4D_WP3RDiQ9I9_A")) {
        return Promise.resolve(
          json({
            items: [
              snippet("n1", "Predicciones picks", "2026-06-22T00:00:00Z"),
              snippet("n2", "UFC Bakú Resumen", "2026-06-23T00:00:00Z"),
            ],
          }),
        );
      }
      if (u.includes("/videos?") && u.includes("id=e2")) {
        return Promise.resolve(
          json({ items: [{ id: "e2", contentDetails: { duration: "PT8M" }, status: { embeddable: true } }] }),
        );
      }
      if (u.includes("/videos?") && u.includes("n2")) {
        return Promise.resolve(
          json({ items: [{ id: "n2", contentDetails: { duration: "PT12M" }, status: { embeddable: true } }] }),
        );
      }
      return Promise.resolve(json({ items: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const videos = await getUfcVideos({ category: "resumenes", limit: 6 });
    expect(videos.map((v) => v.videoId).sort()).toEqual(["e2", "n2"]);
  });
});

describe("uniqueVideos", () => {
  const video = (videoId: string, category: YouTubeVideo["category"]): YouTubeVideo => ({
    videoId,
    title: videoId,
    thumbnail: "",
    publishedAt: null,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    channelTitle: "Next MMA",
    category,
  });

  it("deja la PRIMERA aparición de cada videoId, en el mismo orden, y no muta la entrada", () => {
    const entrada = [video("a", "resumenes"), video("b", "historias"), video("a", "analisis"), video("c", "entrevistas")];
    const copia = [...entrada];
    const salida = uniqueVideos(entrada);
    expect(salida.map((v) => `${v.videoId}:${v.category}`)).toEqual(["a:resumenes", "b:historias", "c:entrevistas"]);
    expect(entrada).toEqual(copia);
  });
});

// Next MMA está DOS veces en CHANNELS (resumenes con filtro «resumen» y
// analisis sin filtro): sin categoría, cada resumen suyo llegaba dos veces
// (18-oct-2026: 35 tarjetas y 31 videoId distintos en /tendencias).
describe("getUfcVideos sin categoría: ningún vídeo repetido", () => {
  beforeEach(() => {
    process.env.YOUTUBE_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.YOUTUBE_API_KEY;
  });

  it("el resumen de Next MMA sale UNA vez, y `limit` cuenta vídeos distintos", async () => {
    const fetchMock = vi.fn((input: unknown) => {
      const u = String(input);
      if (u.includes("playlistItems") && u.includes("UU3v8OQyx4D_WP3RDiQ9I9_A")) {
        return Promise.resolve(
          json({
            items: [
              snippet("resumen1", "UFC Edmonton Resumen", "2026-10-18T08:00:00Z"),
              snippet("picks1", "Predicciones picks", "2026-10-17T08:00:00Z"),
            ],
          }),
        );
      }
      if (u.includes("playlistItems") && u.includes("UUYXJFtx4SUkrb2p_8mhLPzQ")) {
        return Promise.resolve(json({ items: [snippet("ufces1", "Rueda de prensa", "2026-10-16T08:00:00Z")] }));
      }
      if (u.includes("/videos?")) {
        const ids = new URL(u).searchParams.get("id")?.split(",") ?? [];
        return Promise.resolve(
          json({ items: ids.map((id) => ({ id, contentDetails: { duration: "PT10M" }, status: { embeddable: true } })) }),
        );
      }
      return Promise.resolve(json({ items: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const todos = await getUfcVideos({ limit: 12 });
    expect(todos.map((v) => v.videoId)).toEqual(["resumen1", "picks1", "ufces1"]);
    // Con limit 3 entran tres DISTINTOS (antes: resumen1, resumen1, picks1).
    const tres = await getUfcVideos({ limit: 3 });
    expect(tres.map((v) => v.videoId)).toEqual(["resumen1", "picks1", "ufces1"]);
  });
});

// ── Directorio de canales (Cajón D) ──────────────────────────────────────────
describe("CHANNEL_DIRECTORY", () => {
  it("tiene 12 canales con channelId único y uploads derivado de UC→UU", () => {
    expect(CHANNEL_DIRECTORY).toHaveLength(12);
    const ids = new Set(CHANNEL_DIRECTORY.map((c) => c.channelId));
    expect(ids.size).toBe(12);
    for (const c of CHANNEL_DIRECTORY) {
      expect(c.handle.startsWith("@")).toBe(true);
      expect(c.channelId.startsWith("UC")).toBe(true);
      expect(c.uploads).toBe("UU" + c.channelId.slice(2));
    }
    // Eurosport es el único con filtro por título (multideporte → solo UFC).
    expect(CHANNEL_DIRECTORY.filter((c) => c.query).map((c) => c.handle)).toEqual([
      "@EurosportEspana",
    ]);
  });
});

describe("getChannelDirectory (con API key)", () => {
  beforeEach(() => {
    process.env.YOUTUBE_API_KEY = "test-key";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.YOUTUBE_API_KEY;
  });

  it("enriquece cada canal con título/avatar/subs + vídeos filtrados", async () => {
    // Mock por URL: channels.list (meta de los 12) / playlistItems (candidatos) /
    // videos.list (detalles válidos). El título lleva 'UFC' para que Eurosport
    // (query 'UFC') no filtre a 0.
    const fetchMock = vi.fn((url: string) => {
      if (url.includes("/channels?")) {
        return Promise.resolve(
          json({
            items: CHANNEL_DIRECTORY.map((c) => ({
              id: c.channelId,
              snippet: {
                title: `Canal ${c.handle}`,
                thumbnails: { high: { url: `https://yt3.ggpht.com/${c.channelId}=s800-c-k-c0x00ffffff-no-rj` } },
              },
              statistics: { subscriberCount: "1234" },
            })),
          }),
        );
      }
      if (url.includes("/playlistItems?")) {
        return Promise.resolve(
          json({ items: [snippet("vid1", "UFC resumen largo", "2026-07-01T00:00:00Z")] }),
        );
      }
      if (url.includes("/videos?")) {
        return Promise.resolve(
          json({ items: [{ id: "vid1", contentDetails: { duration: "PT9M" }, status: { embeddable: true } }] }),
        );
      }
      return Promise.resolve(json({ items: [] }));
    });
    vi.stubGlobal("fetch", fetchMock);

    const dir = await getChannelDirectory(6);
    expect(dir).toHaveLength(12);
    for (const ch of dir) {
      expect(ch.title).toContain("Canal @");
      // [n-23] 176 px, not the 800 of the API: it is painted at 52 or 72
      expect(ch.avatar).toMatch(/^https:\/\/yt3\.ggpht\.com\/.+=s176-c-k-c0x00ffffff-no-rj$/);
      expect(ch.subscriberCount).toBe(1234);
      expect(ch.channelUrl).toBe(`https://www.youtube.com/${ch.handle}`);
      expect(ch.videos.map((v) => v.videoId)).toEqual(["vid1"]);
      expect(ch.videos[0].channelTitle).toBe(ch.title);
    }
    // tend-3: the one that titles in English, read by hand
    expect(dir.filter((ch) => ch.englishTitles).map((ch) => ch.handle)).toEqual(["@octagondoctor"]);
  });

  it("sin key ni red, degrada a canales sin avatar (no lanza)", async () => {
    delete process.env.YOUTUBE_API_KEY;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline"))),
    );
    const dir = await getChannelDirectory(6);
    expect(dir).toHaveLength(12);
    expect(dir.every((c) => c.avatar === null && c.videos.length === 0)).toBe(true);
  });
});
