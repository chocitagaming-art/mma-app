import { Fragment, type ReactNode } from "react";

const NBSP = "\u00a0";

/** A text of texto.ts: **words** in bold, and no line break before a «%». */
export function rico(text: string): ReactNode {
  return text
    .replace(/ %/g, `${NBSP}%`)
    .split("**")
    .map((piece, i) => (i % 2 === 1 ? <strong key={i}>{piece}</strong> : <Fragment key={i}>{piece}</Fragment>));
}
