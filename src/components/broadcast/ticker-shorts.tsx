"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";

// «▶ Shorts» at the end of the results ticker (retransmision.css §8; owner
// decision 2, 27-nov: the ticker always carries it). It opens a small monitor
// with the latest short of the UFC's channel and «Siguiente»: never autoplay,
// and no player of its own. The monitor shows the short's own thumbnail, WHOLE
// (it may not be altered) and is a link that opens the short on YouTube in a
// new tab: the page's one player stays the turn manager's (playback-turn.ts),
// and nothing from YouTube loads until the visitor asks.
// Escape and the ✕ close it and give the focus back to the button.

export type TickerShort = { id: string; title: string; thumbnail: string };

function PlayIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

const emptySubscribe = () => () => {};

export function TickerShorts({ shorts }: { shorts: TickerShort[] }) {
  // Hydrated? Until React runs the button would be dead (no bundles, a slow
  // network): it keeps its room but is not shown (retransmision.css §8,
  // `.ticker__sh:not([data-ready])`), as «Siguiente ›» did in the old hero.
  const ready = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (shorts.length === 0) return null;
  const short = shorts[index % shorts.length];

  return (
    <>
      <button
        ref={buttonRef}
        className="ticker__sh"
        type="button"
        aria-expanded={open}
        aria-controls={popId}
        data-ready={ready ? "" : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <PlayIcon />
        <span className="ticker__sh-t">Shorts</span>
      </button>
      <div className="shpop" id={popId} data-open={open ? "true" : "false"} role="dialog" aria-label="Shorts del canal oficial de la UFC">
        <a
          className="mon shpop__mon"
          href={`https://www.youtube.com/shorts/${encodeURIComponent(short.id)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ver en YouTube: ${short.title} (se abre en otra pestaña)`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={short.thumbnail} alt="" width={240} height={346} loading="lazy" />
          <span className="plate mon__bug">Shorts · UFC</span>
          <span className="mon__play" aria-hidden="true">
            <PlayIcon />
          </span>
          <div className="mon__cap">
            <p>{short.title}</p>
          </div>
        </a>
        <button
          className="shpop__x"
          type="button"
          aria-label="Cerrar los shorts"
          onClick={() => {
            setOpen(false);
            buttonRef.current?.focus();
          }}
        >
          <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <div className="short__foot">
          <small>Canal oficial · YouTube</small>
          {shorts.length > 1 ? (
            <button className="short__next" type="button" onClick={() => setIndex((value) => value + 1)}>
              Siguiente <ArrowIcon />
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
