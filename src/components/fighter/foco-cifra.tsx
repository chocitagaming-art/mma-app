import type { ReactNode } from "react";

// d-7 «A + C» (Op-AC-foco-y-esquinas): the fighter page's «banda foco». Each
// section opens with ONE protagonist figure, big, on a flat plate (--air-plate,
// D5: axe cannot measure contrast on a gradient) with a 5 px rule on the left
// in the tone's colour. Styles: src/app/fighters/[id]/ficha-foco.css, all of
// them under .ficha.
//
// Not the FocoBand of foco-band.tsx (the cage band whose light comes on as it
// scrolls in, shared with /fights): another piece, another name.
//
// 🪤 The figure is the DIRECT child of the .titular: e2e/entonacion.spec.ts
// counts `:scope > b`, and the header's `.fh .racha-t > b` is measured by
// jaula-contraste.spec.ts. The words go in a <span> after it.
//
// Neither "use client" nor anything server-only: loading.tsx (a server
// component, loading-csp.test.ts) and RankingTrajectoryAir (a client one)
// both draw it.
//
// The signature is frozen (crítica B): T1-T8 build on it in parallel.

/** The figure's colour, and the rule's:
 *  key = red (the fighter) · blue = the rival or the reference · belt = gold
 *  (titles) · plain = ink · duel = red rule left, blue rule right (the next
 *  bout: both corners), figure in red. */
export type FocoTone = "key" | "blue" | "belt" | "plain" | "duel";

export type FocoCifraProps = {
  /** The protagonist figure. Without it the band carries only its words (no <b>). */
  figure?: ReactNode;
  tone: FocoTone;
  /** xl = the page's one .num-xl (the header's streak); foco = --n-foco (the rest). */
  size?: "xl" | "foco";
  /** The words after the figure. */
  title: ReactNode;
  /** The headline's element: h2 when the band IS the section's heading. */
  as?: "h2" | "p";
  /** Extra classes for the .titular (e.g. «racha-t»). */
  className?: string;
  /** aria-label for the .titular, when the figure and its words read better joined. */
  ariaLabel?: string;
  /** No plate and no rule: only the headline (option C, «Cómo gana»). */
  bare?: boolean;
  /** Next to the headline, outside it: a legend, a second figure… */
  aside?: ReactNode;
};

/** The figure's <b> classes: key and duel are the bare red <b> of the system. */
function figureClass(tone: FocoTone, size: "xl" | "foco"): string {
  const sizeClass = size === "xl" ? "num num-xl" : "num num-foco";
  return tone === "key" || tone === "duel" ? sizeClass : `${sizeClass} t-${tone}`;
}

export function FocoCifra({
  figure,
  tone,
  size = "foco",
  title,
  as: Tag = "p",
  className,
  ariaLabel,
  bare = false,
  aside,
}: FocoCifraProps) {
  const hasFigure = figure !== undefined && figure !== null && figure !== false && figure !== "";
  const bandClass = ["foco-cifra", `foco-cifra--${tone}`, bare ? "foco-cifra--bare" : null].filter(Boolean).join(" ");
  const titularClass = ["titular", "foco-cifra__t", className].filter(Boolean).join(" ");
  return (
    <div className={bandClass}>
      <Tag className={titularClass} aria-label={ariaLabel}>
        {hasFigure ? <b className={figureClass(tone, size)}>{figure}</b> : null}
        <span className="foco-cifra__txt">{title}</span>
      </Tag>
      {aside ? <div className="foco-cifra__aside">{aside}</div> : null}
    </div>
  );
}
