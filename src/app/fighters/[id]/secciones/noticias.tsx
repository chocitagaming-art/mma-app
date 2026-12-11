import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { formatDate, formatNewsCategory } from "@/lib/format";

import type { FichaDetail } from "./comun";

// 9 · News about him, newest first. Each article already carries its imageUrl
// (fighters.detail.ts), for the «A + C» cards with a photo. Styles: ficha.css
// and ficha-ac-noticias.css.

export function NoticiasSection({ fighterName, news }: { fighterName: string; news: FichaDetail["news"] }) {
  return (
    <section className="band" aria-labelledby="nw-t">
      <div className="wrap">
        <Rotulo
          id="nw-t"
          title="Noticias"
          meta={`Artículos que mencionan a ${fighterName}, del más reciente al más antiguo`}
        />
        {news.length ? (
          <ul className="news" data-testid="fighter-news">
            {news.map((article) => (
              <li key={article.id} className="news__i">
                <p className="news__tags">
                  <span className="plate plate--dim">{formatNewsCategory(article.category)}</span>
                  <span className="lbl">{article.source ?? "Fuente desconocida"}</span>
                  <span className="lbl">{formatDate(article.publishedAt)}</span>
                </p>
                <h3 className="news__h">
                  <a href={article.url} target="_blank" rel="noreferrer">
                    {article.headline}
                  </a>
                </h3>
                <p className="news__s">
                  {article.summary?.length
                    ? article.summary.length > 180
                      ? `${article.summary.slice(0, 180).trimEnd()}…`
                      : article.summary
                    : "No hay resumen disponible para este artículo."}
                </p>
                <a className="news__go" href={article.url} target="_blank" rel="noreferrer">
                  Leer artículo
                  <ArrowIcon />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty" data-testid="news-empty">
            Aún no hay artículos de noticias relacionados con este luchador.
          </p>
        )}
      </div>
    </section>
  );
}
