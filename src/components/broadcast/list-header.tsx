import type { ReactNode } from "react";

import { JaulaBand } from "@/components/broadcast/jaula-band";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";

// List header (.lh): luchadores, clasificación, eventos, tendencias, Salón.
// Cage band · minor heading holding the page h1 · headline from the data · controls.
export function ListHeader({
  title,
  meta,
  headline,
  lede,
  controls,
}: {
  title: ReactNode;
  meta?: ReactNode;
  headline: ReactNode;
  lede?: ReactNode;
  controls?: ReactNode;
}) {
  return (
    <JaulaBand className="lh" labelledBy="h1">
      <Rotulo title={title} meta={meta} as="h1" id="h1" />
      <Titular className="lh__t" lede={lede}>
        {headline}
      </Titular>
      {controls ? <div className="lh__ctl">{controls}</div> : null}
    </JaulaBand>
  );
}
