import Link from "next/link";
import type { Metadata } from "next";

import { ChannelDirectoryCard } from "@/components/channel-directory-card";
import { SectionHeading } from "@/components/section-heading";
import { TrendingCard } from "@/components/trending-card";
import { buttonType } from "@/components/ui/button";
import { formatNewsCategory } from "@/lib/format";
import { getNewsCategories, getTrendingNews } from "@/lib/queries/news";
import {
  TRENDING_STEP,
  isFeaturedIndex,
  mergeTrendingItems,
  parseShowParam,
} from "@/lib/trending";
import { cn } from "@/lib/utils";
import { getChannelDirectory, getUfcVideos, YOUTUBE_CATEGORIES, type YouTubeCategory } from "@/lib/youtube";

// T3-B: Tendencias — noticias + vídeos unificados en tarjetas (sustituye al
// chip Noticias; /news redirige aquí). La página es dinámica por searchParams,
// pero la cuota de YouTube queda protegida por el revalidate 1800 A NIVEL DE
// FETCH dentro de youtube.ts — jamás poner force-dynamic aquí (mismo aviso
// que /videos). Paginación: feed fusionado EN MEMORIA con ?mostrar=N
// acumulativo ("Cargar más"), porque los vídeos no tienen offset de API.
//
// s22, tanda 4 (29-nov-2026): la pestaña «Canales» (?tipo=canales) es el
// directorio que vivía en /videos (next.config.ts la redirige aquí con un 308):
// una tarjeta por canal con sus últimos vídeos, que se reproducen aquí. No pide
// el feed; el directorio cachea sus llamadas a YouTube 30 min en youtube.ts.

export const metadata: Metadata = {
  title: "Tendencias",
  description:
    "Lo último de UFC/MMA en un solo sitio: noticias y vídeos en español ordenados por fecha, estilo tarjetas.",
  alternates: { canonical: "/tendencias" },
};

type TendenciasPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

const NEWS_POOL = 48;
const VIDEO_POOL = 24;

type FeedKind = "todo" | "noticias" | "videos" | "canales";

function parseKind(value: string): FeedKind {
  return value === "noticias" || value === "videos" || value === "canales" ? value : "todo";
}

/** Last videos per channel in «Canales» (the 6 of the old /videos). */
const CHANNEL_VIDEOS = 6;

const VIDEO_CATEGORY_KEYS = new Set(YOUTUBE_CATEGORIES.map((cat) => cat.key));

export default async function TendenciasPage({ searchParams }: TendenciasPageProps) {
  const params = await searchParams;
  const kind = parseKind(getSingleValue(params.tipo));
  // Alias legados de /news (la redirección del edge pasa los params tal cual):
  // ?category=X → categoría; ?page=N → mostrar acumulado equivalente.
  const rawCategory =
    getSingleValue(params.categoria) || getSingleValue(params.category);
  const legacyPage = Number.parseInt(getSingleValue(params.page), 10);
  const showParam =
    getSingleValue(params.mostrar) ||
    (Number.isFinite(legacyPage) && legacyPage > 1 ? String(legacyPage * 12) : "");

  // La categoría solo aplica dentro de su pestaña (taxonomías distintas:
  // slugs de la tabla news vs las 4 categorías fijas de YouTube).
  const newsCategory = kind === "noticias" ? rawCategory : "";
  const videoCategory =
    kind === "videos" && VIDEO_CATEGORY_KEYS.has(rawCategory as YouTubeCategory)
      ? (rawCategory as YouTubeCategory)
      : undefined;

  const channels = kind === "canales" ? await getChannelDirectory(CHANNEL_VIDEOS) : [];
  // A channel shows with videos or at least its avatar (its identity); only the
  // ones that failed entirely (API down, no metadata) are left out.
  const visibleChannels = channels.filter((c) => c.videos.length > 0 || c.avatar);

  const [news, videos, newsCategories] = await Promise.all([
    kind === "videos" || kind === "canales"
      ? Promise.resolve([])
      : getTrendingNews(NEWS_POOL, newsCategory),
    kind === "noticias" || kind === "canales"
      ? Promise.resolve([])
      : // getUfcVideos ya degrada por canal, pero un fallo total (API caída
        // sin fallback RSS) no debe tumbar Tendencias: solo-noticias.
        getUfcVideos({
          limit: kind === "videos" ? NEWS_POOL : VIDEO_POOL,
          category: videoCategory,
        }).catch(() => []),
    getNewsCategories().catch(() => []),
  ]);

  const feed = mergeTrendingItems(news, videos);
  const shown = parseShowParam(showParam, feed.length);
  const items = feed.slice(0, shown);
  const hasMore = feed.length > items.length;

  const createHref = (next: {
    tipo?: FeedKind;
    categoria?: string;
    mostrar?: number;
  }) => {
    const search = new URLSearchParams();
    const tipo = next.tipo ?? kind;
    const categoria = next.categoria ?? "";
    if (tipo !== "todo") {
      search.set("tipo", tipo);
    }
    if (categoria) {
      search.set("categoria", categoria);
    }
    if (next.mostrar && next.mostrar > TRENDING_STEP) {
      search.set("mostrar", String(next.mostrar));
    }
    const query = search.toString();
    return query ? `/tendencias?${query}` : "/tendencias";
  };

  const primaryTabs: { key: FeedKind; label: string }[] = [
    { key: "todo", label: "Todo" },
    { key: "noticias", label: "Noticias" },
    { key: "videos", label: "Vídeos" },
    { key: "canales", label: "Canales" },
  ];

  const secondaryChips: { key: string; label: string }[] =
    kind === "noticias"
      ? newsCategories.map((category) => ({
          key: category,
          label: formatNewsCategory(category),
        }))
      : kind === "videos"
        ? YOUTUBE_CATEGORIES.map((cat) => ({ key: cat.key, label: cat.label }))
        : [];

  const activeCategory = kind === "noticias" ? newsCategory : (videoCategory ?? "");

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <SectionHeading
        eyebrow="Tendencias"
        title="Lo último de la MMA"
        // The page's one h1 (it had none until s22, tanda 4: the Canales tab,
        // the old /videos, had «Canales de MMA» as its h1).
        as="h1"
        description="Noticias y vídeos en español, mezclados y ordenados por fecha. Los vídeos se reproducen aquí mismo."
      />

      <div className="space-y-3">
        {/* Son enlaces de navegación reales (cambian la URL), no un widget de
            tabs ARIA: nav + aria-current, no role=tablist/tab (que prometería
            flechas y un tabpanel que no existe). */}
        <nav className="flex flex-wrap gap-2" aria-label="Tipo de contenido">
          {primaryTabs.map((tab) => {
            const isActive = tab.key === kind;
            return (
              <Link
                key={tab.key}
                aria-current={isActive ? "page" : undefined}
                href={createHref({ tipo: tab.key, categoria: "", mostrar: 0 })}
                className={cn(
                  // The voice of the home's P4P tabs and the Salón's (owner,
                  // 29-oct-2026: the buttons in the UFC type). The category
                  // chips below stay mono: they are tags, not buttons.
                  "rounded-full border px-4 py-1.5 font-display text-sm font-semibold uppercase tracking-wide transition-colors",
                  isActive
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {secondaryChips.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href={createHref({ categoria: "", mostrar: 0 })}
              className={cn(
                "rounded-full border px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] transition-colors",
                !activeCategory
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              Todas
            </Link>
            {secondaryChips.map((chip) => {
              const isActive = chip.key === activeCategory;
              return (
                <Link
                  key={chip.key}
                  href={createHref({ categoria: isActive ? "" : chip.key, mostrar: 0 })}
                  className={cn(
                    "rounded-full border px-3 py-1 font-mono text-[0.65rem] uppercase tracking-[0.1em] transition-colors",
                    isActive
                      ? "border-primary/50 bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {chip.label}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>

      {kind === "canales" ? (
        visibleChannels.length ? (
          <div className="space-y-6">
            {visibleChannels.map((channel) => (
              <ChannelDirectoryCard key={channel.channelId} channel={channel} />
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-card p-10 text-center font-mono text-sm text-muted-foreground">
            No hay canales disponibles ahora mismo.
          </p>
        )
      ) : items.length ? (
        <>
          {/* grid-flow-row-dense: las destacadas ocupan col-span-2; en desktop
              (3 col) una destacada que no cabe en la última columna dejaba un
              hueco vacío. El empaquetado denso rellena esos huecos. */}
          <div className="grid grid-flow-row-dense gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, i) => (
              <TrendingCard
                key={item.type === "news" ? `n-${item.article.id}` : `v-${item.video.videoId}`}
                item={item}
                featured={isFeaturedIndex(i)}
                priority={i < 2}
              />
            ))}
          </div>

          {hasMore ? (
            <div className="flex justify-center pt-2">
              {/* scroll={false}: el feed es acumulativo (slice 0..N), así que
                  la página no salta arriba al cargar más. */}
              <Link
                href={createHref({
                  categoria: activeCategory,
                  mostrar: shown + TRENDING_STEP,
                })}
                scroll={false}
                className={cn(
                  buttonType,
                  "inline-flex items-center gap-2 rounded-md border border-primary px-5 py-2.5 text-[15px] leading-4 text-primary transition-colors hover:bg-primary/10",
                )}
              >
                Cargar más
              </Link>
            </div>
          ) : null}
        </>
      ) : (
        <p className="rounded-lg border border-dashed border-border bg-card p-10 text-center font-mono text-sm text-muted-foreground">
          No hay contenido disponible ahora mismo. Vuelve en un rato.
        </p>
      )}
    </div>
  );
}
