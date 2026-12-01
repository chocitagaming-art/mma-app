import type { ReactNode } from "react";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { Rotulo } from "@/components/broadcast/rotulo";
import { LeadStory, SideStory, itemKey } from "@/components/tendencias/feed";
import { homeNewsMeta, pickHomeNews } from "@/lib/home-news";
import type { NewsArticle } from "@/lib/types";

import "@/app/portada-feed.css";

// The home's «Noticias» (portada-news, 1-dic-2026, final/v2/portada.html §6):
// the newest story big (.lead, its headline over the picture) and a column of
// five beside it (.story): three with their picture and the last two as text
// (.story--txt). The pieces are /tendencias' own (LeadStory, SideStory); the
// choice and the meta line are lib/home-news.ts, with their tests.
//
// No videos here any more (the owner's decision 10 of 1-dic, which undoes R10
// of 18-oct): they live in Tendencias and in «Vídeos», right below. So the home
// no longer asks YouTube for this section (getUfcVideos is gone from here).
// One button, «Más noticias en Tendencias», under the column: «Próximas
// carteleras» went away (the hero already has «Ver la cartelera»).
//
// `videoSlot` closes the section («Vídeos» after the news): the page hands
// over the live slot (UFC TV, home-live-slot.tsx) in its own <Suspense>, so
// YouTube never holds the news back. Without news the slot still paints.
//
// data-home-feed (the section) and data-feed-item (each piece) are what
// e2e/portada-orden.spec.ts reads. The CSS is app/portada-feed.css, under .hnews.
//
// 🪤 The column is .hnews__side, NOT .side: retransmision.css styles .side
// site-wide (the /contacto «Antes de escribir» box: a black rule on top, 68ch
// under 1000 px, underlined links with 8 px of padding, .side p at 0.95rem),
// in the same layer and more specific than .btn or .meta. Under .side the
// «Más noticias en Tendencias» button came out underlined.

export function HomeNewsSection({
  articles,
  videoSlot,
  now = new Date(),
}: {
  articles: NewsArticle[];
  videoSlot?: ReactNode;
  now?: Date;
}) {
  const news = pickHomeNews(articles);

  return (
    <section data-home-feed="" className="band band--2 hnews" aria-labelledby={news ? "news-t" : undefined}>
      <div className="wrap">
        {news ? (
          <>
            <Rotulo id="news-t" title="Noticias" meta={homeNewsMeta(news, now)} />
            <div className="news">
              <LeadStory item={news.lead} now={now} heading="h3" eager={false} />
              <div className="hnews__side">
                {news.stories.map(({ item, textOnly }) => (
                  <SideStory key={itemKey(item)} item={item} now={now} textOnly={textOnly} />
                ))}
                <div className="hnews__more">
                  <BroadcastLink href="/tendencias" variant="line">
                    Más noticias en Tendencias
                  </BroadcastLink>
                </div>
              </div>
            </div>
          </>
        ) : null}
        {videoSlot}
      </div>
    </section>
  );
}
