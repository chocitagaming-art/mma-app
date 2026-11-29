"use client";

import { useId, useState, type ReactNode } from "react";

// The fold of one row of the event card (s22, tanda 4, «evento»): the row is
// drawn on the server (card-row.tsx) and this only adds the 44 px button at the
// end of its info and the panel under it. The button is a sibling of the row's
// link (.fr__go, under it in z-order), so unfolding never navigates.
export function CardRowShell({
  head,
  info,
  panel,
  label,
}: {
  head: ReactNode;
  info: ReactNode;
  panel: ReactNode | null;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="fr" data-testid="card-row">
        {head}
        <span className="fr__info">
          {info}
          {panel ? (
            <button
              type="button"
              className="tog"
              aria-expanded={open}
              aria-controls={id}
              aria-label={label}
              onClick={() => setOpen((v) => !v)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          ) : null}
        </span>
      </div>
      {panel ? (
        <div className={open ? "frx open" : "frx"} id={id} hidden={!open} data-testid="card-row-panel">
          {panel}
        </div>
      ) : null}
    </>
  );
}
