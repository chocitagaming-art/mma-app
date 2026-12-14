import { isYouTubeVideoId } from "@/lib/playback-turn";
import { cn } from "@/lib/utils";
import { youtubeThumbnail } from "@/lib/youtube-thumbnail";

// The inside of a player's poster, before the tap (the owner's review, 2-dic:
// «sin el octógono viejo»): the video's REAL thumbnail behind, darkened so the
// words read, and the broadcast's label over it with a square white ▶ (h-7). Shared by
// ClickToPlay (the Hall of Fame's fight wing, the videos modal) and
// LiveEmbedPlayer (UFC TV, the live event).
//
// The thumbnail comes from i.ytimg.com, like /videos and the Shorts: the
// visitor's browser asks YouTube for that picture, and nothing else, until
// the tap (decided by the owner, 2-dic; /privacidad says so). hqdefault and
// not sddefault: every upload has it, so there is no grey 120×90 placeholder
// to catch (lib/youtube-thumbnail.ts). Without a valid id, the brand's glow.
//
// It goes INSIDE the poster's link (PosterLink) or the facade's button
// (youtube-facade.tsx: the face-off, the weigh-in, the press conference and a
// fight's video, t1/careo-marco): no links or buttons here.
//
// The brand's glow is painted UNDER the thumbnail too, not only without one:
// the <img> is lazy, and on a phone the event's face-off sits ~5,000 px down,
// past the distance where the browser starts a lazy image, so its download
// only begins when the visitor gets there (measured on /eventos/1099 at 390
// px, 3-dic: no request before the scroll, 383 ms after it). Without the glow
// that gap was a flat empty box (the owner's 390 px capture).
//
// 🪤 The picture, the veil and the glow sit at -z-10, BEHIND the link's own
// outline: the keyboard focus ring is an inset outline (POSTER_FOCUS_CLASS,
// outline-offset -3px) and a positioned layer over the whole box painted on
// top of it (hero-shorts.spec.ts «el anillo del foco…»). The link must be
// `isolate`, so -z-10 stays inside it and over its background.

function PlayIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  );
}

function TvIcon() {
  return (
    <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="1" />
      <path d="m9 3 3 3 3-3" />
    </svg>
  );
}

export type PosterArtTone = "brand" | "gold";

export function PosterArt({
  videoId,
  label,
  hint,
  tone = "brand",
  size = "md",
  plate = false,
  src,
  onThumbError,
  onThumbLoad,
}: {
  videoId: string | null;
  // What the poster says it plays («Ver combate · UFC 52», «UFC TV · …»).
  label: string;
  // «Toca para ver» and, after a ·, the note.
  hint: string;
  tone?: PosterArtTone;
  // md: the clips (text-base); sm: the live players (text-sm), as before.
  size?: "sm" | "md";
  // portada-14 (UFC TV): the label on a plate in the top left corner, off the
  // figures and letters the thumbnail already carries, and no hint: the ▶ says it.
  plate?: boolean;
  // A thumbnail of the caller's (the facade's sddefault, with its hqdefault
  // fallback: lib/youtube-thumbnail.ts) instead of this video's hqdefault.
  src?: string;
  onThumbError?: () => void;
  onThumbLoad?: (naturalWidth: number) => void;
}) {
  const gold = tone === "gold";
  const thumb = src ?? (videoId && isYouTubeVideoId(videoId) ? youtubeThumbnail(videoId, "hqdefault") : null);
  const glow = (
    <span
      aria-hidden
      className={cn(
        "absolute inset-0 -z-10",
        gold
          ? "[background:radial-gradient(60%_80%_at_50%_100%,rgb(212_160_23/0.32),transparent_70%)]"
          : "[background:radial-gradient(65%_75%_at_50%_100%,color-mix(in_oklch,var(--brand-ink-primary)_22%,transparent),transparent_70%)]",
      )}
    />
  );

  return (
    <>
      {glow}
      {thumb ? (
        <>
          {/* A plain <img>: next/image would send it through /_next/image
              (a Vercel transformation per video) for a poster most visitors
              never tap. Lazy: off-screen it costs nothing. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={thumb}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            data-poster-thumb=""
            onError={onThumbError}
            onLoad={onThumbLoad ? (event) => onThumbLoad(event.currentTarget.naturalWidth) : undefined}
            className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
          />
          <span
            aria-hidden
            className="absolute inset-0 -z-10 [background:linear-gradient(0deg,rgb(6_6_8/0.92)_0%,rgb(6_6_8/0.55)_45%,rgb(6_6_8/0.35)_100%)]"
          />
        </>
      ) : null}
      {/* The ▶ (h-7, the owner's option 2, 2-dic): a SQUARE white outline on a
          dark glass, filled white on hover. White because inviting to watch is
          not «live» (red is live / action / result only, DESIGN.md); the Hall
          of Fame's gold tone keeps its gold square. data-poster-play: the
          tests' handle, not a style hook. */}
      <span
        data-poster-play=""
        className={cn(
          "relative grid place-items-center transition-[transform,background-color,color] duration-200 group-hover:scale-105 motion-reduce:transition-none",
          gold
            ? "size-14 bg-[#f5c542] text-[#1a1406]"
            : "size-[60px] bg-[rgb(6_6_8/0.55)] text-white shadow-[inset_0_0_0_2px_#fff] group-hover:bg-white group-hover:text-[#0b0b0e]",
        )}
      >
        <PlayIcon className={gold ? "ml-1 size-6" : "ml-1 size-[26px]"} />
      </span>
      {plate ? (
        <span className="plate plate--dim tv__bug">
          <TvIcon />
          {label}
        </span>
      ) : (
        <>
          <span
            className={cn(
              "relative text-center font-display font-bold uppercase text-[var(--air-ink)] [text-shadow:0_1px_8px_rgb(0_0_0/0.8)]",
              size === "sm" ? "px-3 text-sm tracking-[0.14em]" : "px-4 text-base tracking-[0.12em]",
            )}
          >
            {label}
          </span>
          {/* The template's label letter (.lbl), never the old mono [n-28]. data-poster-hint: the tests' handle. */}
          <span
            data-poster-hint=""
            className="lbl relative px-3 text-center text-[var(--air-ink-2)]"
          >
            {hint}
          </span>
        </>
      )}
    </>
  );
}
