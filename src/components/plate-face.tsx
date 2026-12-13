import { FighterHeadshot } from "@/components/fighter-headshot";
import { hasBackdrop } from "@/lib/local-headshots";
import { cn } from "@/lib/utils";

type PlateFaceProps = {
  name: string;
  headshotUrl: string | null;
  division?: string | null;
  /** The plate's colour: the corner's, or grey where the corner means nothing. */
  corner: "red" | "blue" | "none";
  /** The loser, or the one nobody picks: the whole piece greys, plate included. */
  dim?: boolean;
  /**
   * "hd" offers the full-size original next to the 256 px copy: for the faces
   * of 64 px and up, where a retina screen needs it.
   */
  quality?: "base" | "hd";
  /** The width the PICTURE is painted at, 1.6 × `--h`. By default the tallest box, 112 px. */
  sizes?: string;
  priority?: boolean;
  /** Sets the height (`--h`); the rest of the piece is measured from it. */
  className: string;
};

/**
 * [n-21] A fighter's small face: the transparent bust standing on a slanted
 * plate of its corner's colour, the head coming out over the top (option B of
 * the owner's page, 13-dic; it was an octagon). The few photos with a backdrop
 * (local-headshots.ts) cannot come out of anything: they fill the whole plate.
 * Nothing crosses in front of the bust: no frame, no rule at its foot.
 * Decorative: the name is always beside it. Styles: `.pf`, retransmision.css.
 */
export function PlateFace({
  name,
  headshotUrl,
  division = null,
  corner,
  dim = false,
  quality = "base",
  sizes = "180px",
  priority = false,
  className,
}: PlateFaceProps) {
  const full = hasBackdrop(name, headshotUrl);
  return (
    <span className={cn("pf", `pf--${corner}`, full && "pf--full", dim && "pf--dim", className)} aria-hidden="true">
      <span className="pf__cut">
        <FighterHeadshot
          name={name}
          headshotUrl={headshotUrl}
          division={division}
          variant="cutout"
          sizes={sizes}
          quality={quality}
          priority={priority}
          className={full ? "size-full" : "absolute bottom-0 left-1/2 aspect-[8/5] h-full -translate-x-1/2"}
          imageClassName={full ? "object-cover object-top" : undefined}
        />
      </span>
    </span>
  );
}
