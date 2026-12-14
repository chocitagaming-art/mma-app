import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { RiverCard } from "@/components/tendencias/feed";
import { channelSlug, formatSubscribers } from "@/lib/tendencias-view";
import type { ChannelWithVideos } from "@/lib/youtube";

// «Canales» of /tendencias (the old /videos) in the Retransmisión design (s22,
// tanda 4, final/tendencias.html): an index of the channels and ONE shelf with
// the chosen channel's last videos, playable here (funciones.md 11.1-11.4).
// Before, every channel was open at once: 19.000 px of thumbnails on a phone.
//
// The choice is a real link (?canal=<handle>, scroll kept), so it works without
// JavaScript and the shelf is drawn on the server. On a phone the shelf goes
// right under its channel: the index is split in two lists around it (the
// one up to the chosen channel, the shelf, the rest), and from 900 px the grid
// puts the shelf in its own column beside both (tendencias.css, .chdir).

function Avatar({ channel, big = false, eager = false }: { channel: ChannelWithVideos; big?: boolean; eager?: boolean }) {
  const side = big ? 72 : 52;
  const initials = channel.title
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span className="av" aria-hidden="true">
      {channel.avatar ? (
        // no-referrer: yt3.ggpht.com answers 429 to a request with our Referer
        // (measured 29-nov from localhost: 200 without it, 429 with it).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={channel.avatar}
          alt=""
          width={side}
          height={side}
          loading={eager ? "eager" : "lazy"}
          referrerPolicy="no-referrer"
        />
      ) : (
        initials
      )}
    </span>
  );
}

function subs(channel: ChannelWithVideos): string {
  return channel.subscriberCount != null ? `${formatSubscribers(channel.subscriberCount)} suscriptores` : channel.handle;
}

// tend-3: said in both places before anyone opens a video expecting Spanish.
const ENGLISH_TITLES = "Títulos en inglés";

function Entry({ channel, open, index }: { channel: ChannelWithVideos; open: boolean; index: number }) {
  const slug = channelSlug(channel.handle);
  return (
    <li className={open ? "open" : undefined}>
      <Link
        className="chan"
        href={`/tendencias?tipo=canales&canal=${slug}`}
        scroll={false}
        data-channel={slug}
        aria-current={open ? "true" : undefined}
        aria-controls={open ? "shelf" : undefined}
      >
        <Avatar channel={channel} eager={index < 6} />
        <span>
          <span className="chan__n">{channel.title}</span>
          <span className="chan__s">
            {subs(channel)}
            {channel.englishTitles ? ` · ${ENGLISH_TITLES}` : null}
          </span>
        </span>
        <ArrowIcon />
      </Link>
    </li>
  );
}

function Shelf({ channel, now }: { channel: ChannelWithVideos; now: Date }) {
  return (
    <section className="shelf" id="shelf" aria-labelledby="shelf-t" data-channel-shelf>
      <div className="shelf__h">
        <Avatar channel={channel} big eager />
        <div>
          <h2 id="shelf-t">{channel.title}</h2>
          <p>
            {subs(channel)}
            {channel.subscriberCount != null ? ` · ${channel.handle}` : null}{" "}
            {channel.englishTitles ? <span className="plate plate--line">{ENGLISH_TITLES}</span> : null}
          </p>
        </div>
        <a className="btn btn--line" href={channel.channelUrl} target="_blank" rel="noopener noreferrer">
          Ver canal
          <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
          </svg>
          <span className="sr"> (se abre en YouTube)</span>
        </a>
      </div>
      {channel.videos.length ? (
        <ol className="shelf__grid" aria-labelledby="shelf-t">
          {channel.videos.map((video) => (
            <li key={video.videoId}>
              <RiverCard item={{ type: "video", date: video.publishedAt, video }} now={now} showChannel={false} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="meta shelf__note">No hay vídeos disponibles ahora mismo.</p>
      )}
    </section>
  );
}

export function ChannelIndex({
  channels,
  selected,
  now,
}: {
  channels: ChannelWithVideos[];
  selected: string | null;
  now: Date;
}) {
  const at = Math.max(
    0,
    channels.findIndex((c) => channelSlug(c.handle) === selected),
  );
  const chosen = channels[at];
  const before = channels.slice(0, at + 1);
  const after = channels.slice(at + 1);
  return (
    <div className="chdir">
      <ol className="chans chans--a" aria-label="Canales de MMA en español">
        {before.map((c, i) => (
          <Entry key={c.channelId} channel={c} open={i === at} index={i} />
        ))}
      </ol>
      <Shelf channel={chosen} now={now} />
      {after.length ? (
        <ol className="chans chans--b" start={at + 2} aria-label="Más canales de MMA en español">
          {after.map((c, i) => (
            <Entry key={c.channelId} channel={c} open={false} index={at + 1 + i} />
          ))}
        </ol>
      ) : null}
    </div>
  );
}
