import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ListHeader } from "@/components/broadcast/list-header";
import { HeadlineSegs } from "@/components/broadcast/titular";
import { ChannelIndex } from "@/components/tendencias/channel-index";
import { LeadStory, RiverCard, SideStory, itemKey } from "@/components/tendencias/feed";
import { formatNewsCategory } from "@/lib/format";
import { getNewsCategories, getTrendingNews } from "@/lib/queries/news";
import {
  channelsHeadline,
  feedHeadline,
  feedMeta,
  type FeedHeadline,
} from "@/lib/tendencias-view";
import { TRENDING_STEP, mergeTrendingItems, parseShowParam, type TrendingItem } from "@/lib/trending";
import {
  CHANNEL_DIRECTORY,
  getChannelDirectory,
  getUfcVideos,
  YOUTUBE_CATEGORIES,
  type YouTubeCategory,
} from "@/lib/youtube";

import "./tendencias.css";

// T3-B: Tendencias — noticias + vídeos unificados (sustituye al chip Noticias;
// /news redirige aquí). La página es dinámica por searchParams, pero la cuota
// de YouTube queda protegida por el revalidate 1800 A NIVEL DE FETCH dentro de
// youtube.ts — jamás poner force-dynamic aquí. Paginación: feed fusionado EN
// MEMORIA con ?mostrar=N acumulativo ("Cargar más"), porque los vídeos no
// tienen offset de API.
//
// s22, tanda 4 (29-nov-2026, final/tendencias.html): ONE cage band (.lh) with
// the h1, the headline written from the feed of the tab and the tabs (real
// links, ?tipo=, «Canales» with its count); then the panel band (themed): the
// category chips, and «Todo»/«Noticias» open with the lead story and three at
// its side, then the river. «Canales» (?tipo=canales, the old /videos, a 308
// from next.config.ts) is an index of channels and ONE shelf (?canal=).
// 🪤 Every rule of tendencias.css hangs from .tnd: a route's CSS stays loaded
// after a client navigation.

export const metadata: Metadata = {
  title: "Noticias y vídeos de la UFC en español",
  description:
    "Lo último de la UFC en un solo sitio: noticias en español y vídeos de los canales de MMA, del más nuevo al más antiguo. Entrevistas, anuncios y resúmenes.",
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

function EmptyBox({
  title,
  children,
  back,
}: {
  title: string;
  children: string;
  back?: { href: string; label: string };
}) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
      {back ? (
        <>
          <br />
          <Link href={back.href}>{back.label}</Link>
        </>
      ) : null}
    </div>
  );
}

export default async function TendenciasPage({ searchParams }: TendenciasPageProps) {
  const params = await searchParams;
  const now = new Date();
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
  // The channels the tab holds: the ones that answered when it is open, the
  // directory's count otherwise (the other tabs never ask YouTube for them).
  const channelCount = kind === "canales" ? visibleChannels.length : CHANNEL_DIRECTORY.length;

  const secondaryChips: { key: string; label: string; short?: string }[] =
    kind === "noticias"
      ? newsCategories.map((category) => ({
          key: category,
          label: formatNewsCategory(category),
        }))
      : kind === "videos"
        ? YOUTUBE_CATEGORIES
        : [];

  const activeCategory = kind === "noticias" ? newsCategory : (videoCategory ?? "");
  const activeLabel = activeCategory
    ? (secondaryChips.find((c) => c.key === activeCategory)?.label ?? formatNewsCategory(activeCategory))
    : null;

  const headline: FeedHeadline | null =
    kind === "canales" ? channelsHeadline(visibleChannels) : feedHeadline(kind, feed, now, activeLabel);
  const meta =
    kind === "canales"
      ? visibleChannels.length
        ? `${visibleChannels.length} canales de YouTube en español`
        : null
      : feedMeta(feed, now);

  // «Todo» and «Noticias» open with the newest story big and three at its side
  // (final/tendencias.html §2), when the first item is a story and there is a
  // river after it.
  const first = items[0];
  const lead = kind !== "videos" && first?.type === "news" && items.length > 4 ? first : null;
  const side = lead ? items.slice(1, 4) : [];
  const river = lead ? items.slice(4) : items;

  const tabs = (
    // Real navigation links (they change the URL), not an ARIA tabs widget:
    // nav + aria-current, not role=tablist/tab (which would promise arrow
    // keys and a tabpanel that does not exist).
    <nav className="ftabs" aria-label="Tipo de contenido">
      {primaryTabs.map((tab) => (
        <Link
          key={tab.key}
          className="ftab"
          aria-current={tab.key === kind ? "page" : undefined}
          href={createHref({ tipo: tab.key, categoria: "", mostrar: 0 })}
        >
          {tab.label}
          {tab.key === "canales" && channelCount ? <small>{channelCount}</small> : null}
        </Link>
      ))}
    </nav>
  );

  let body: ReactNode;
  if (kind === "canales") {
    body = visibleChannels.length ? (
      <ChannelIndex
        channels={visibleChannels}
        selected={getSingleValue(params.canal).toLowerCase() || null}
        now={now}
      />
    ) : (
      <EmptyBox title="Sin canales ahora mismo">No hay canales disponibles ahora mismo.</EmptyBox>
    );
  } else if (items.length === 0) {
    body = activeLabel ? (
      <EmptyBox
        title={`Nada en «${activeLabel}» ahora mismo`}
        back={{
          href: createHref({ categoria: "", mostrar: 0 }),
          label: kind === "videos" ? "Ver todos los vídeos" : "Ver todas las noticias",
        }}
      >
        {kind === "videos" ? "Esta categoría no tiene vídeos recientes." : "Esta categoría no tiene noticias recientes."}
      </EmptyBox>
    ) : (
      <EmptyBox title="Sin novedades ahora mismo">No hay contenido disponible ahora mismo. Vuelve en un rato.</EmptyBox>
    );
  } else {
    body = (
      <>
        {lead && lead.type === "news" ? (
          <div className="top">
            <LeadStory item={lead} now={now} />
            <div className="side">
              {side.map((item) => (
                <SideStory key={itemKey(item)} item={item} now={now} />
              ))}
            </div>
          </div>
        ) : null}
        {river.length ? (
          <>
            <h2 className="sr" id="river-t">
              {kind === "todo" ? "Más noticias y vídeos" : kind === "noticias" ? "Más noticias" : "Vídeos"}
            </h2>
            <ol className="river" aria-labelledby="river-t">
              {river.map((item: TrendingItem) => (
                <li key={itemKey(item)} data-river-item>
                  <RiverCard item={item} now={now} />
                </li>
              ))}
            </ol>
          </>
        ) : null}
        {hasMore ? (
          <div className="more">
            {/* scroll={false}: el feed es acumulativo (slice 0..N), así que
                la página no salta arriba al cargar más. */}
            <Link
              className="btn btn--line"
              href={createHref({ categoria: activeCategory, mostrar: shown + TRENDING_STEP })}
              scroll={false}
            >
              Cargar más
              <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M6 13l6 6 6-6" />
              </svg>
            </Link>
            <p className="meta">
              Ves {items.length} de {feed.length}
            </p>
          </div>
        ) : feed.length > TRENDING_STEP ? (
          <div className="more">
            <p className="meta">
              Ya lo has visto todo: {feed.length} de {feed.length}
            </p>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div className="tnd">
      <ListHeader
        className="th"
        title="Tendencias"
        meta={meta ?? undefined}
        headline={headline ? <HeadlineSegs segs={headline.segs} /> : "Ahora mismo no hay novedades"}
        lede={headline ? headline.lede : "Las noticias y los vídeos llegan solos. Vuelve en un rato."}
        controls={tabs}
      />
      <section className="band panel-band" aria-label="Contenido de la pestaña">
        <div className="wrap">
          {secondaryChips.length > 0 ? (
            <nav className="chips" aria-label="Categoría">
              <Link
                className="chip"
                href={createHref({ categoria: "", mostrar: 0 })}
                aria-current={!activeCategory ? "true" : undefined}
              >
                Todas
              </Link>
              {secondaryChips.map((chip) => {
                const isActive = chip.key === activeCategory;
                return (
                  <Link
                    key={chip.key}
                    className="chip"
                    href={createHref({ categoria: isActive ? "" : chip.key, mostrar: 0 })}
                    aria-current={isActive ? "true" : undefined}
                  >
                    {chip.short ? (
                      // tend-1: one word on a phone; the rest stays for screen readers.
                      <span>
                        {chip.short}
                        <span className="chip__rest">{chip.label.slice(chip.short.length)}</span>
                      </span>
                    ) : (
                      chip.label
                    )}
                  </Link>
                );
              })}
            </nav>
          ) : null}
          {body}
        </div>
      </section>
    </div>
  );
}
