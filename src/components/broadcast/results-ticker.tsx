"use client";

import { useState, type ReactNode } from "react";

// The results ticker («cinta», retransmision.css §8). Owner decision 2 (27-nov):
// only on the home page, the fighter page and the live page, always with «Shorts»
// (passed in `slot`). It stops on hover and on focus (CSS), with its button, and is
// still under prefers-reduced-motion (CSS). The second copy of the items only makes
// the loop seamless, so screen readers never hear it.
export type TickerItem = { name: string; text: string };

export function ResultsTicker({
  label,
  detail,
  items,
  live = false,
  slot,
}: {
  label: string;
  detail?: string;
  items: TickerItem[];
  live?: boolean;
  slot?: ReactNode;
}) {
  const [paused, setPaused] = useState(false);
  // No results but a slot (the home's «▶ Shorts», 1.9): the label and the slot
  // alone, nothing to run and nothing to pause. Neither: nothing at all.
  const empty = items.length === 0;
  if (empty && slot == null) return null;

  const set = (hidden: boolean) => (
    <ul className="ticker__set" aria-hidden={hidden ? "true" : undefined}>
      {items.map((item, i) => (
        <li className="ticker__item" key={i}>
          {i > 0 ? <span className="sep"></span> : null}
          <b>{item.name}</b> {item.text}
        </li>
      ))}
      <li className="ticker__item">
        <span className="sep"></span>
      </li>
    </ul>
  );

  return (
    <div className="tkwrap">
      <div className="ticker" data-paused={paused ? "true" : "false"} data-live={live ? "true" : "false"}>
        <p className="ticker__lbl" id="tk">
          <span className="tally"></span>
          <span data-tk-txt="">
            {label}
            {detail ? <span className="lg"> · {detail}</span> : null}
          </span>
        </p>
        {empty ? (
          <span className="ticker__gap" aria-hidden="true"></span>
        ) : (
          <div className="ticker__track" role="region" aria-labelledby="tk">
            <div className="ticker__run">
              {set(false)}
              {set(true)}
            </div>
          </div>
        )}
        {slot}
        {empty ? null : (
          <button
            className="ticker__pause"
            type="button"
            aria-label="Pausar titulares"
            aria-pressed={paused}
            onClick={() => setPaused((p) => !p)}
          >
            <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
              {paused ? <path d="M7 5l12 7-12 7z" /> : <path d="M8 5v14M16 5v14" />}
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
