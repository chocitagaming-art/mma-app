import type { CSSProperties } from "react";

import { CASAS_NOTE, splitPercents } from "@/components/broadcast/split-bar";
import { FocoCifra } from "@/components/fighter/foco-cifra";
import { displayLastName } from "@/lib/fight-headline";

// d-7 «A + C» (T2, Op-AC-foco-y-esquinas §2): «Favorito de las casas» on the
// fighter page, as the next bout's banda foco. HIS percentage is the
// protagonist figure, in his corner's colour; the rival's goes small in the
// other one. The plate is a duel: red rule on the left, blue on the right.
//
// D3: the corners are the real ones. On the blue corner's page (Lopes against
// Oliveira) his 42 % is the big figure, in blue and on the right; red stays on
// the left, in the plate's rules, the figures and the bar.
//
// Not CasasPred: that bar (solid red against solid blue, figures inside) is the
// one of the home, /eventos, /fights, /enfrentamiento and /en-vivo, and it does
// not change. This one draws red filled against blue hatched (.hb), with the
// site's rounding (splitPercents) and the site's note (CASAS_NOTE): nothing is
// computed twice (split-bar.test.ts lists this file).
//
// Styles: src/app/fighters/[id]/ficha-ac-proximo.css (all under .ficha).
// Neither "use client" nor anything server-only.

export type CasasFocoProps = {
  /** Red's share without the bookmaker's margin (marketFavorite), 0-1; null = no odds yet. */
  redImplied: number | null;
  red: { name: string };
  blue: { name: string };
  /** Whose page this is: his corner (D3). */
  own: "red" | "blue";
  /** «Peso Ligero», after «Favorito de las casas» / «Según las casas». */
  division?: string | null;
};

/** «Charles Oliveira» → «Oliveira» (the mock-up names them by their surname).
 *  The site's surname (lib/fight-headline.ts, with its hand-checked list): a
 *  «drop the first word» rule gave «Weili» for Zhang Weili, the paid-for
 *  failure that list exists for. */
function shortName(name: string): string {
  return displayLastName(name) || name;
}

export function CasasFoco({ redImplied, red, blue, own, division }: CasasFocoProps) {
  if (redImplied == null) {
    // The band stays (the section opens with it) but without a figure: no
    // percentage is invented before the bookmakers open the line.
    return (
      <div className="cfoco cfoco--sin" data-own={own}>
        <FocoCifra
          bare
          tone={own === "red" ? "key" : "blue"}
          title="Las casas aún no dan cuotas para esta pelea"
          className="cfoco__t"
        />
      </div>
    );
  }

  const pct = splitPercents(redImplied);
  const rival = own === "red" ? "blue" : "red";
  const name = { red: red.name, blue: blue.name };
  return (
    <>
      <div className="cfoco" data-own={own}>
        <p className="cfoco__h lbl">
          {/* the big figure is always HIS: only a favourite's reads as one */}
          {pct[own] > pct[rival] ? "Favorito de las casas" : "Según las casas"}
          {division ? ` · ${division}` : ""}
        </p>
        <FocoCifra
          bare
          tone={own === "red" ? "key" : "blue"}
          figure={`${pct[own]} %`}
          title={shortName(name[own])}
          className="cfoco__t"
          aside={
            <>
              <span className="cfoco__vs" aria-hidden="true">
                VS
              </span>
              <span className="cfoco__rv" data-corner={rival}>
                <b className={rival === "blue" ? "num cfoco__n t-blue" : "num cfoco__n"}>{pct[rival]} %</b>
                <span className="cfoco__nm">{shortName(name[rival])}</span>
              </span>
            </>
          }
        />
        {/* Drawing only: both percentages are already text above (his figure
            and the rival's), so a screen reader hears them once. */}
        <div className="cfoco__bar" aria-hidden="true">
          <span className="cfoco__r" style={{ "--w": `${pct.red}%` } as CSSProperties}></span>
          <span className="cfoco__b hb" style={{ "--w": `${pct.blue}%` } as CSSProperties}></span>
        </div>
        <p className="cfoco__leg" aria-hidden="true">
          <span>{shortName(red.name)} (lleno)</span>
          <span>{shortName(blue.name)} (rayado)</span>
        </p>
      </div>
      <p className="pred__nota cfoco__nota">{CASAS_NOTE}</p>
    </>
  );
}
