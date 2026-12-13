import { ChevronDown } from "lucide-react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { NewsImage } from "@/components/news-image";
import { formatDate, formatNewsCategory } from "@/lib/format";
import type { NewsArticle } from "@/lib/types";
import { safeExternalUrl } from "@/lib/utils";

import type { FichaDetail } from "./comun";

// 9 · News about him, newest first. d-7 «A + C» (Op-AC-foco-y-esquinas,
// section 9): one big story (a flat plate with a white rule, photo beside the
// text) and four cards, each with its 16:9 photo. Styles: ficha-ac-noticias.css
// (ficha.css §9 is the list before d-7).
//
// D9: a story without a photo is a text card, never a broken image; the big one
// is the first story WITH a photo (the newest if none has one). A photo the CDN
// blocks turns NewsImage into our grey logo (aria-hidden): the CSS hides that
// frame (.nw__m:has([aria-hidden])) and the card reads as text too.
//
// 🪤 NewsImage's own classes are Tailwind utilities (bg-muted…), which beat
// anything in @layer components: they are steered through its className
// (twMerge swaps bg-muted for bg-transparent), never fought from the CSS.
//
// More than five: the query has no LIMIT (fighters.detail.ts; Topuria has 43).
// The first five go in the grid, the rest folded as text rows, like the
// history's «Ver el historial completo». None is lost. All of it inside ONE
// [data-testid=fighter-news] (ficha-retransmision.spec.ts:114).

const IN_SIGHT = 5;

function trimSummary(summary: string | null, max: number): string {
  if (!summary?.length) return "No hay resumen disponible para este artículo.";
  return summary.length > max ? `${summary.slice(0, max).trimEnd()}…` : summary;
}

/** «Anuncio de pelea · Marca · 8 oct 2026». */
function kicker(article: NewsArticle): string {
  return [
    formatNewsCategory(article.category),
    article.source ?? "Fuente desconocida",
    formatDate(article.publishedAt),
  ].join(" · ");
}

/** The lead first (the first story with a photo, or the newest), then the rest in order. */
function arrangeNews(news: NewsArticle[]): { lead: NewsArticle; cards: NewsArticle[]; rest: NewsArticle[] } {
  const leadIndex = Math.max(
    0,
    news.findIndex((article) => Boolean(article.imageUrl)),
  );
  const others = news.filter((_, index) => index !== leadIndex);
  return { lead: news[leadIndex], cards: others.slice(0, IN_SIGHT - 1), rest: others.slice(IN_SIGHT - 1) };
}

function Story({ article, lead = false }: { article: NewsArticle; lead?: boolean }) {
  const href = safeExternalUrl(article.url);
  const classes = ["nw", lead ? "nw--lead" : "nw--card", article.imageUrl ? null : "nw--txt"].filter(Boolean).join(" ");
  return (
    <li className={classes}>
      {article.imageUrl ? (
        <div className="nw__m">
          {/* Decorative: the headline says it, right beside it. */}
          <NewsImage src={article.imageUrl} alt="" className="size-full bg-transparent" />
        </div>
      ) : null}
      <div className="nw__b">
        <p className="nw__k">{kicker(article)}</p>
        <h3 className="nw__h">
          <a href={href} target="_blank" rel="noreferrer">
            {article.headline}
          </a>
        </h3>
        <p className="nw__s">{trimSummary(article.summary, lead ? 280 : 180)}</p>
        <a className="nw__go" href={href} target="_blank" rel="noreferrer">
          Leer artículo
          <ArrowIcon />
        </a>
      </div>
    </li>
  );
}

export function NoticiasSection({ fighterName, news }: { fighterName: string; news: FichaDetail["news"] }) {
  const arranged = news.length ? arrangeNews(news) : null;
  return (
    <section className="band" aria-labelledby="nw-t">
      <div className="wrap">
        <Rotulo
          id="nw-t"
          title="Noticias"
          meta={`Artículos que mencionan a ${fighterName}, del más reciente al más antiguo`}
        />
        {arranged ? (
          <div className="nw-box" data-testid="fighter-news">
            <ul className="nw-grid">
              <Story key={arranged.lead.id} article={arranged.lead} lead />
              {arranged.cards.map((article) => (
                <Story key={article.id} article={article} />
              ))}
            </ul>
            {arranged.rest.length ? (
              <details className="nw-more">
                <summary className="btn btn--line">
                  {`Ver ${arranged.rest.length} ${arranged.rest.length === 1 ? "noticia" : "noticias"} más`}
                  <ChevronDown className="ico" aria-hidden />
                </summary>
                <ul className="nw-rest">
                  {arranged.rest.map((article) => (
                    <li key={article.id} className="nw-row">
                      <p className="nw__k">{kicker(article)}</p>
                      <a className="nw-row__h" href={safeExternalUrl(article.url)} target="_blank" rel="noreferrer">
                        {article.headline}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ) : (
          <p className="empty" data-testid="news-empty">
            Aún no hay artículos de noticias relacionados con este luchador.
          </p>
        )}
      </div>
    </section>
  );
}
