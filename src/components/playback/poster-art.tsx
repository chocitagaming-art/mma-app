import { isYouTubeVideoId } from "@/lib/playback-turn";
import { cn } from "@/lib/utils";
import { youtubeThumbnail } from "@/lib/youtube-thumbnail";

// The inside of a player's poster, before the tap (the owner's review, 2-dic:
// «sin el octógono viejo»): the video's REAL thumbnail behind, darkened so the
// words read, and the broadcast's label over it with a square ▶. Shared by
// ClickToPlay (the Hall of Fame's fight wing, the videos modal) and
// LiveEmbedPlayer (UFC TV, the live event).
//
// The thumbnail comes from i.ytimg.com, like /videos and the Shorts: the
// visitor's browser asks YouTube for that picture, and nothing else, until
// the tap (decided by the owner, 2-dic; /privacidad says so). hqdefault and
// not sddefault: every upload has it, so there is no grey 120×90 placeholder
// to catch (lib/youtube-thumbnail.ts). Without a valid id, the brand's glow.
//
// It goes INSIDE the poster's link (PosterLink): no links or buttons here.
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

export type PosterArtTone = "brand" | "gold";

export function PosterArt({
  videoId,
  label,
  hint,
  tone = "brand",
  size = "md",
}: {
  videoId: string | null;
  // What the poster says it plays («Ver combate · UFC 52», «UFC TV · …»).
  label: string;
  // «Toca para ver» and, after a ·, the note.
  hint: string;
  tone?: PosterArtTone;
  // md: the clips (text-base); sm: the live players (text-sm), as before.
  size?: "sm" | "md";
}) {
  const gold = tone === "gold";
  const thumb = videoId && isYouTubeVideoId(videoId) ? youtubeThumbnail(videoId, "hqdefault") : null;

  return (
    <>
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
            className="absolute inset-0 -z-10 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
          />
          <span
            aria-hidden
            className="absolute inset-0 -z-10 [background:linear-gradient(0deg,rgb(6_6_8/0.92)_0%,rgb(6_6_8/0.55)_45%,rgb(6_6_8/0.35)_100%)]"
          />
        </>
      ) : (
        <span
          aria-hidden
          className={cn(
            "absolute inset-0 -z-10",
            gold
              ? "[background:radial-gradient(60%_80%_at_50%_100%,rgb(212_160_23/0.32),transparent_70%)]"
              : "[background:radial-gradient(65%_75%_at_50%_100%,color-mix(in_oklch,var(--brand-ink-primary)_22%,transparent),transparent_70%)]",
          )}
        />
      )}
      <span
        className={cn(
          "relative grid size-14 place-items-center transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none",
          gold ? "bg-[#f5c542] text-[#1a1406]" : "bg-brand-ink-primary text-brand-ink",
        )}
      >
        <PlayIcon className="ml-1 size-6" />
      </span>
      <span
        className={cn(
          "relative text-center font-display font-bold uppercase [text-shadow:0_1px_8px_rgb(0_0_0/0.8)]",
          size === "sm" ? "px-3 text-sm tracking-[0.14em]" : "px-4 text-base tracking-[0.12em]",
        )}
      >
        {label}
      </span>
      <span className="relative font-mono text-[0.625rem] uppercase tracking-[0.14em] text-brand-ink-foreground/80">
        {hint}
      </span>
    </>
  );
}
