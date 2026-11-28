import type { ReactNode } from "react";

// Headline written from the data: it states the fact, it never labels it.
// Put the figure inside <b>. `secondary` is the step down for non-hero bands.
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
