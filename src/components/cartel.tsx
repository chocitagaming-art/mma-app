import { FighterHeadshot } from "@/components/fighter-headshot";
import { hasBackdrop } from "@/lib/local-headshots";
import { cn } from "@/lib/utils";

type CartelProps = {
  name: string;
  headshotUrl: string | null;
  division?: string | null;
  /** The fighter's corner in that fight: the colour of the field. */
  corner: "red" | "blue";
  className?: string;
};

/**
 * [cartel] The poster side of a box (option C of «Última pelea», which the
 * owner placed on 13-dic where ONE fighter is the subject): a slanted field of
 * the corner's colour at the right and the bust standing on the box's foot, a
 * shoulder over the dark side. The parent takes `.afiche-caja` (it clips and
 * isolates). Decorative: the name is in the box's text. Styles: `.afiche` (`.cartel` is the Hall of Fame's),
 * retransmision.css (`--bust` sets the bust's height).
 */
export function Cartel({ name, headshotUrl, division = null, corner, className }: CartelProps) {
  const full = hasBackdrop(name, headshotUrl);
  return (
    <span className={cn("afiche", `afiche--${corner}`, full && "afiche--full", className)} aria-hidden="true">
      <FighterHeadshot
        name={name}
        headshotUrl={headshotUrl}
        division={division}
        variant="cutout"
        // the 1.6:1 picture at the tallest bust, 164 px
        sizes="263px"
        quality="hd"
        className={
          full ? "absolute inset-0" : "absolute right-[calc(var(--bust)*-.25)] bottom-0 aspect-[8/5] h-(--bust)"
        }
        imageClassName={full ? "object-cover object-top" : undefined}
      />
    </span>
  );
}
