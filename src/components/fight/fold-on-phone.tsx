"use client";

import { useId, useState, type ReactNode } from "react";

// pc-orden · slot 8, «Las cifras completas» (owner, 8-dic-2026: folded on the
// PHONE only, open on a computer). Not a <details>: its `open` would have to be
// decided by the width on the first paint (a flash, or a hydration mismatch).
// Here the content is always in the HTML (Google reads it) and the CSS decides:
// from 768 px it is shown and the button is not (combate-marco.css, .fold).
export function FoldOnPhone({
  id,
  title,
  sub,
  children,
}: {
  id?: string;
  title: string;
  sub?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="fold" id={id} data-open={open ? "true" : "false"}>
      <div className="wrap">
        <div className="fold__head">
          <p className="fold__t">
            {title}
            {sub ? <small>{sub}</small> : null}
          </p>
          <button
            type="button"
            className="fold__go"
            aria-expanded={open}
            aria-controls={panelId}
            data-fold-toggle
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Plegar" : "Ver las tablas"}
            <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </div>
      </div>
      <div className="fold__in" id={panelId}>
        {children}
      </div>
    </div>
  );
}
