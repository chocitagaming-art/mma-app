import { FighterHeadshot } from "@/components/fighter-headshot";
import { hasBackdrop } from "@/lib/local-headshots";
import { cn } from "@/lib/utils";

type PlateFaceProps = {
  name: string;
  headshotUrl: string | null;
  division?: string | null;
  /** The plate's colour: the corner's, or grey where the corner means nothing. */
  corner: "red" | "blue" | "none";
  /** Sets the height (`--h`); the rest of the piece is measured from it. */
  className: string;
};

/**
 * [n-21] A fighter's small face: the transparent bust standing on a slanted
 * plate of its corner's colour, the head coming out over the top (option B of
 * the owner's page, 13-dic; it was an octagon). The few photos with a backdrop
 * (local-headshots.ts) cannot come out of anything: they fill the whole plate.
 * Decorative: the name is always beside it. Styles: `.pf`, retransmision.css.
 */
export function PlateFace({ name, headshotUrl, division = null, corner, className }: PlateFaceProps) {
  const full = hasBackdrop(name, headshotUrl);
  return (
    <span className={cn("pf", `pf--${corner}`, full && "pf--full", className)} aria-hidden="true">
      <span className="pf__cut">
        <FighterHeadshot
          name={name}
          headshotUrl={headshotUrl}
          division={division}
          variant="cutout"
          // the 1.6:1 picture at the tallest box, 96 px
          sizes="154px"
          quality="base"
          className={full ? "size-full" : "absolute bottom-0 left-1/2 aspect-[8/5] h-full -translate-x-1/2"}
          imageClassName={full ? "object-cover object-top" : undefined}
        />
      </span>
    </span>
  );
}
