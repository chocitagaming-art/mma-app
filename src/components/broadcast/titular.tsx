import { Fragment, type ReactNode } from "react";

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

/** The word a headline's keyword is matched with, and its colour. */
export type HeadlineKeyword = { re: RegExp; tone?: "key" | "belt" };

// «Titulares», option 2 (owner, 2-dic-2026): the figure stays red AND one key
// word goes red too (the action, the point: «tumba», «predicción»), gold when
// it talks about belts. A <span>, not a <b>: it keeps the headline's own
// condensed letter (a <b> is the wide figure) and only takes the colour.
const KEYWORD_CLASS = {
  key: "h-kw text-[var(--acc)]",
  belt: "h-kw text-[var(--gold-ink)]",
} as const;

/**
 * `text` with the FIRST match of `keyword.re` wrapped in its coloured span, or
 * `text` untouched when nothing matches (the headline is written from the data,
 * so a night without the word just has no keyword).
 */
export function markKeyword(text: string, keyword: HeadlineKeyword | undefined): ReactNode {
  if (!keyword) return text;
  const m = keyword.re.exec(text);
  if (!m || !m[0]) return text;
  return (
    <>
      {text.slice(0, m.index)}
      <span className={KEYWORD_CLASS[keyword.tone ?? "key"]}>{m[0]}</span>
      {text.slice(m.index + m[0].length)}
    </>
  );
}

/** The pieces of a headline (lib/headline-segs.ts), each figure in its <Fig>;
 * with `keyword`, its first match among the plain pieces is marked too. */
export function HeadlineSegs({ segs, keyword }: { segs: HeadSeg[]; keyword?: HeadlineKeyword }) {
  const at = keyword ? segs.findIndex((seg) => typeof seg === "string" && keyword.re.test(seg)) : -1;
  return (
    <>
      {segs.map((seg, i) =>
        typeof seg === "string" ? (
          i === at ? (
            <Fragment key={i}>{markKeyword(seg, keyword)}</Fragment>
          ) : (
            seg
          )
        ) : (
          <Fig key={i} tone={seg.tone}>
            {seg.b}
          </Fig>
        ),
      )}
    </>
  );
}
