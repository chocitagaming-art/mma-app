"use client";

import { useState } from "react";
import { ChevronDown, ExternalLink, Tv } from "lucide-react";

import { WATCH_OPTIONS_NOTE, buildWatchOptions, type WatchOption } from "@/lib/watch-options";

// «Dónde verlo» (S2-F) for upcoming events: opens the official options in
// Spain, tagged GRATIS / DE PAGO. r-8 (30-nov-2026): the system's line button
// and panel of final/v2/evento-proximo.html:988-1000 (it was the old shadcn
// button in red, «Ver el combate»). It sits beside the other buttons of
// .ev-act__btns, a flex-wrap row: `.watch` takes the full line (evento.css).
// 🪤 No `.dd` class as in the mock-up: in retransmision.css that is the header
// dropdown and would change the button's box.
export function EventWatchOptions({ hasEarlyPrelims }: { hasEarlyPrelims: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="donde-verlo"
        className="btn btn--line ev-watch"
      >
        <Tv className="ico" aria-hidden />
        Dónde verlo
        <ChevronDown className="ico chev" aria-hidden />
      </button>
      {open ? <WatchPanel options={buildWatchOptions({ hasEarlyPrelims })} /> : null}
    </>
  );
}

/** The open panel; exported so a server render can check it (it starts closed). */
export function WatchPanel({ options }: { options: WatchOption[] }) {
  return (
    <div id="donde-verlo" className="watch">
      <h3>Dónde verlo en España</h3>
      <ul>
        {options.map((option) => (
          <li key={option.label}>
            <span className={option.kind === "free" ? "plate" : "plate plate--dim"}>
              {option.kind === "free" ? "Gratis" : "De pago"}
            </span>
            <a href={option.url} target="_blank" rel="noopener noreferrer">
              {option.label}
              <ExternalLink className="ico" aria-hidden />
            </a>
            <p>{option.detail}</p>
          </li>
        ))}
      </ul>
      <p>{WATCH_OPTIONS_NOTE} Los horarios, en tu hora local, arriba.</p>
    </div>
  );
}
