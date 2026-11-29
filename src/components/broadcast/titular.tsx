import type { ReactNode } from "react";

import type { FigureTone, HeadSeg } from "@/lib/headline-segs";

// Headline written from the data: it states the fact, it never labels it.
// Put the figure inside <b> (or <Fig>). `secondary` is the step down for non-hero bands.
// «Entonación» B: every <b> of a headline is red; <small> figures are ink and bold
// (retransmision.css §3).
export function Titular({
  children,
  lede,
  secondary = false,
  className,
}: {
  children: ReactNode;
  lede?: ReactNode;
  secondary?: boolean;
  className?: string;
}) {
  const cls = ["titular", secondary ? "titular--b" : null, className].filter(Boolean).join(" ");
  return (
    <p className={cls}>
      {children}
      {lede ? <small>{lede}</small> : null}
    </p>
  );
}

/** A headline figure with its tone: key = red (bare <b>), belt = gold, plain = ink. */
export function Fig({ tone = "key", children }: { tone?: FigureTone; children: ReactNode }) {
  return tone === "key" ? <b>{children}</b> : <b className={`t-${tone}`}>{children}</b>;
}

/** The pieces of a headline (lib/headline-segs.ts), each figure in its <Fig>. */
export function HeadlineSegs({ segs }: { segs: HeadSeg[] }) {
  return (
    <>
      {segs.map((seg, i) =>
        typeof seg === "string" ? (
          seg
        ) : (
          <Fig key={i} tone={seg.tone}>
            {seg.b}
          </Fig>
        ),
      )}
    </>
  );
}
