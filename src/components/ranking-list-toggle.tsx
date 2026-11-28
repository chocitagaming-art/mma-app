"use client";

import { useState } from "react";

// «Ver del 6 al 15» under a /clasificacion list (final/clasificacion.html): on
// a phone each list shows its first five rows and this opens the rest. The
// rows are always in the HTML; CSS hides them only below 701 px and only while
// the list has no [data-open] (clasificacion.css), so from 701 px this button
// is not even shown. Opening moves the focus to the first row it revealed, so
// a keyboard or screen-reader user carries on from there: to its name link,
// or, for a fighter without a profile (a plain <span>, no link), to the row
// itself, made focusable from script only (tabIndex -1). Never to a later
// row's link (e2e/clasificacion.spec.ts, «si la fila 6 no tiene enlace»).
export function RankingListToggle({ listId, from, to }: { listId: string; from: number; to: number }) {
  const [open, setOpen] = useState(false);

  const toggle = () => {
    const list = document.getElementById(listId);
    if (!list) return;
    const next = !open;
    list.toggleAttribute("data-open", next);
    setOpen(next);
    if (!next) return;
    const row = list.querySelector<HTMLElement>(":scope > .rk--x");
    if (!row) return;
    const link = row.querySelector<HTMLElement>("a");
    if (!link) row.tabIndex = -1;
    (link ?? row).focus({ preventScroll: true });
  };

  return (
    <button type="button" className="more" aria-expanded={open} aria-controls={listId} onClick={toggle}>
      <span>{open ? `Ver solo los ${from - 1} primeros` : `Ver del ${from} al ${to}`}</span>
      <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
  );
}
