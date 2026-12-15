import type { ReactNode } from "react";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";

// List header (.lh): luchadores, clasificación, eventos, tendencias, Salón.
// Cage band · minor heading holding the page h1 · headline from the data · controls.
// `children` goes after the controls, in the SAME band (/eventos: the card of
// the week, DESIGN.md «Cabecera de listado»: one cage band at the top).
export function ListHeader({
  title,
  meta,
  headline,
  lede,
  controls,
  className,
  children,
  beforeHeadline,
}: {
  title: ReactNode;
  meta?: ReactNode;
  headline: ReactNode;
  lede?: ReactNode;
  controls?: ReactNode;
  className?: string;
  children?: ReactNode;
  /** Between the heading and the headline: /clasificacion's «Periodistas | Meta» switch. */
  beforeHeadline?: ReactNode;
}) {
  return (
    <JaulaBand className={className ? `lh ${className}` : "lh"} labelledBy="h1">
      <Rotulo title={title} meta={meta} as="h1" id="h1" />
      {beforeHeadline}
      <Titular className="lh__t" lede={lede}>
        {headline}
      </Titular>
      {controls ? <div className="lh__ctl">{controls}</div> : null}
      {children}
    </JaulaBand>
  );
}
