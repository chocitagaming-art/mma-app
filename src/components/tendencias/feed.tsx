import { NewsImage } from "@/components/news-image";
import { YtLite } from "@/components/yt-lite";
import { formatNewsCategory } from "@/lib/format";
import { feedDayLabel } from "@/lib/tendencias-view";
import type { TrendingItem } from "@/lib/trending";
import { safeExternalUrl } from "@/lib/utils";

// The pieces of the /tendencias feed in the Retransmisión design (s22, tanda 4,
// final/tendencias.html): the lead story (.lead, always a news story, on air),
// the three at its side (.story) and the river (.card, same size, 4/3/2
// columns and rows on a phone). Same anatomy as the old TrendingCard: picture,
// category plate, headline, source · day. The home's «Noticias» draws its lead
// and its column with LeadStory and SideStory too (portada-news). A news
// story is a link to its own web (third-party CDNs: NewsImage, never
// next/image); a video plays HERE, in the page's lightbox (YtLite, the turn
// manager: one at a time), with the «▶ Ver» corner tab of the «monitor» look.
// Server components; NewsImage and YtLite are the only client pieces.

function TvIcon() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="1" />
      <path d="m9 3 3 3 3-3" />
    </svg>
  );
}

function Meta({ who, date, now }: { who: string; date: string | null; now: Date }) {
  const day = feedDayLabel(date, now);
  return (
    <p className="meta">
      {who}
      {day ? ` · ${day}` : null}
    </p>
  );
}

function itemKey(item: TrendingItem): string {
  return item.type === "news" ? `n-${item.article.id}` : `v-${item.video.videoId}`;
}

/**
 * The protagonist of «Todo» and «Noticias»: the newest story, big, on air.
 * The home's «Noticias» uses it too (portada-news, final/v2/portada.html §6):
 * there its headline is an h3 (the section's h2 is «Noticias») and its picture
 * is lazy (it is far below the first screen).
 */
export function LeadStory({
  item,
  now,
  heading: Heading = "h2",
  eager = true,
}: {
  item: Extract<TrendingItem, { type: "news" }>;
  now: Date;
  heading?: "h2" | "h3";
  eager?: boolean;
}) {
  const { article } = item;
  return (
    <a
      className="lead air"
      href={safeExternalUrl(article.url)}
      target="_blank"
      rel="noreferrer"
      data-lead
      data-feed-item="news"
      data-feed-id={itemKey(item)}
    >
      {/* Decorative: the headline is the heading inside the same link. */}
      <NewsImage src={article.imageUrl} alt="" eager={eager} className="lead__img" />
      <div className="lead__cap">
        <span className="plate">{formatNewsCategory(article.category)}</span>
        <Heading>{article.headline}</Heading>
        <Meta who={article.source ?? "MMA STATUS"} date={item.date} now={now} />
      </div>
    </a>
  );
}

/**
 * One of the stories beside the lead (a news story or a video). `textOnly`
 * (the home's last two, final/v2/portada.html §6): a news story without its
 * picture, .story.story--txt.
 */
export function SideStory({ item, now, textOnly = false }: { item: TrendingItem; now: Date; textOnly?: boolean }) {
  if (item.type === "news") {
    const { article } = item;
    return (
      <a
        className={textOnly ? "story story--txt" : "story"}
        href={safeExternalUrl(article.url)}
        target="_blank"
        rel="noreferrer"
        data-story
        data-feed-item="news"
        data-feed-id={itemKey(item)}
      >
        {textOnly ? null : <NewsImage src={article.imageUrl} alt="" className="story__img" />}
        <div>
          <span className="plate plate--dim">{formatNewsCategory(article.category)}</span>
          <h3>{article.headline}</h3>
          <Meta who={article.source ?? "MMA STATUS"} date={item.date} now={now} />
        </div>
      </a>
    );
  }
  const { video } = item;
  return (
    <article className="story" data-story data-feed-item="video" data-feed-id={itemKey(item)}>
      <div className="story__img">
        <YtLite video={video} look="monitor" sizes="(max-width:640px) 128px, 150px" />
      </div>
      <div>
        <span className="plate plate--dim">
          <TvIcon />
          Vídeo
        </span>
        <h3>{video.title}</h3>
        <Meta who={video.channelTitle} date={item.date} now={now} />
      </div>
    </article>
  );
}

/** A card of the river (and of a channel's shelf, with `who` = its day only). */
export function RiverCard({
  item,
  now,
  showChannel = true,
}: {
  item: TrendingItem;
  now: Date;
  showChannel?: boolean;
}) {
  if (item.type === "news") {
    const { article } = item;
    return (
      <a
        className="card"
        href={safeExternalUrl(article.url)}
        target="_blank"
        rel="noreferrer"
        data-feed-item="news"
        data-feed-id={itemKey(item)}
      >
        <NewsImage src={article.imageUrl} alt="" className="card__m" />
        <div className="card__b">
          <span className="plate plate--dim">{formatNewsCategory(article.category)}</span>
          <h3>{article.headline}</h3>
          <Meta who={article.source ?? "MMA STATUS"} date={item.date} now={now} />
        </div>
      </a>
    );
  }
  const { video } = item;
  const day = feedDayLabel(item.date, now);
  return (
    <article className="card" data-feed-item="video" data-feed-id={itemKey(item)}>
      <div className="card__m">
        <YtLite video={video} look="monitor" sizes="(max-width:640px) 128px, (max-width:900px) 50vw, 320px" />
      </div>
      <div className="card__b">
        <span className="plate plate--dim">
          <TvIcon />
          Vídeo
        </span>
        <h3>{video.title}</h3>
        {showChannel ? (
          <Meta who={video.channelTitle} date={item.date} now={now} />
        ) : day ? (
          <p className="meta">{day}</p>
        ) : null}
      </div>
    </article>
  );
}

export { itemKey };
