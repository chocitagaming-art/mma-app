"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { useTurnBlocker } from "@/components/playback/playback-turn-provider";
import { monitorAfterRefresh, monitorShown, nextShortId, pickShort, pinnedShortId } from "@/lib/pick-short";
import { isYouTubeVideoId } from "@/lib/playback-turn";

// «▶ Shorts» at the end of the results ticker (retransmision.css §8; owner
// decision 2, 27-nov: the ticker always carries it). It opens a small monitor
// with the latest short of the UFC's channel and «Siguiente»: never autoplay.
//
// sh-1 (the owner, 1-dic-2026: «que al pinchar a ver el vídeo se vea
// directamente en la página, no te lleve a una página independiente de
// YouTube»): the monitor's ▶ plays the short IN the monitor, as the visitor's
// player of the turn manager (ClickToPlay): one player at a time, so UFC TV or
// the live broadcast makes way. Nothing from YouTube loads until that tap;
// opening the monitor mounts nothing. The short's own thumbnail is the
// poster, WHOLE (it may not be altered). A small «Ver en YouTube» link stays
// for whoever wants it there. «Siguiente» and closing the monitor take the
// player away (the next short shows its poster; a closed monitor plays
// nothing behind it). Escape and the ✕ close it and give the focus back.
//
// [c-t6] The open short is kept by its ID (lib/pick-short.ts), never by its
// position: the list comes again with every refresh of the page (/en-vivo,
// every 20 s) and a new upload arrives first. Opening the monitor pins the
// short it shows; «Siguiente» moves to the one after it. A short that leaves
// the list gives way to the first one, on its poster, and that one is pinned
// from then on (pinnedShortId): the old one coming back later cuts nothing.

export type TickerShort = { id: string; title: string; thumbnail: string };

// The player is loaded only when the monitor opens: the ticker is in every
// page's layout, and its JavaScript is under a budget
// (e2e/presupuesto-layout.spec.ts). Until it arrives the monitor shows the
// same face without a player.
const ClickToPlay = dynamic(
  () => import("@/components/playback/click-to-play").then((module) => module.ClickToPlay),
  { loading: () => null },
);

function PlayIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

// The monitor's face: thumbnail, plate, ▶ and title. Spans only: it goes
// inside the poster's link/button, where no block element may live.
function MonitorFace({ short }: { short: TickerShort }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="shpop__img" src={short.thumbnail} alt="" width={240} height={346} loading="lazy" />
      <span className="plate mon__bug">Shorts · UFC</span>
      {/* h-10 (2-dic): the «▶ Ver» corner tab, no octagon (retransmision.css §8). */}
      <span className="mon__play" aria-hidden="true">
        <PlayIcon />
        <span>Ver</span>
      </span>
      <span className="mon__cap">
        <span className="mon__t">{short.title}</span>
      </span>
    </>
  );
}

const emptySubscribe = () => () => {};

// Review of c-t6 (YouTube's rules: nothing in front of the player; e2e/
// lo-que-tapa.spec.ts). On /en-vivo the open monitor hangs over the
// broadcast's column (at 1440 px it covered ~208x188 px of the playing
// iframe), so there it is a blocker of the turn manager, as the mobile menu
// and the videos modal: while it is open the AUTOMATIC broadcast goes to its
// poster, and it comes back on its own, muted, when the monitor closes (one
// the visitor put on is parked: below). The monitor's own player is exempt
// (ownBlocker), or its ▶ would be refused. Only where the page says so
// (`coversPlayers`): on the home and the fighter page no automatic player
// sits under the ticker, and UFC TV keeps playing with the monitor open
// (e2e/hero-shorts.spec.ts).
//
// Review of c-t6 (Codex, 9-dic), two holes closed:
//   · the blocker and the open state hang on a monitor ON SCREEN
//     (monitorShown): a refresh that brings an empty list closes it, and its
//     blocker goes with it (before, `open` stayed true and the broadcast
//     waited on its poster with no monitor to close);
//   · a broadcast the VISITOR put on (unmuted it: a tap inside makes it
//     theirs) used to go on playing under the open monitor at 1440 px. The
//     blocker parks it (`parksVisitor`), as the videos modal does: back to its
//     poster, and it does not come back on its own; its ▶ starts it again.
//
// Review of c-t6 (14-dic-2026): that ▶ was dead while the monitor was open,
// even scrolled out of view. The visitor's tap on another player wins: the
// monitor closes (`giveWay`) in that same tap, and the short goes with it. No
// focus back to «▶ Shorts» here, as the ✕ and Escape give it: the visitor is
// on the player they started, and the focus would scroll the page up to the
// ticker. The face-off and the weigh-in, outside the turn, follow the same
// rule both ways (useOutsidePlayer).
const SHORTS_BLOCKER = "ticker-shorts";

export function TickerShorts({
  shorts,
  coversPlayers = false,
}: {
  shorts: TickerShort[];
  // The open monitor falls over a player of the page (/en-vivo).
  coversPlayers?: boolean;
}) {
  // Hydrated? Until React runs the button would be dead (no bundles, a slow
  // network): it keeps its room but is not shown (retransmision.css §8,
  // `.ticker__sh:not([data-ready])`), as «Siguiente ›» did in the old hero.
  const ready = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [open, setOpen] = useState(false);
  // The open short's id; null until the monitor opens (then the first one).
  const [currentId, setCurrentId] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popId = useId();
  const shown = monitorShown(shorts, open);
  useTurnBlocker(SHORTS_BLOCKER, coversPlayers && shown, { parksVisitor: true, giveWay: () => setOpen(false) });

  useEffect(() => {
    if (!shown) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shown]);

  if (shorts.length === 0) {
    // An empty refresh closes and unpins the monitor (lib/pick-short.ts,
    // monitorAfterRefresh), so it never comes back open by itself, nor its
    // blocker with it (`shown` is already false on this very render).
    const after = monitorAfterRefresh(shorts.length, open, currentId);
    if (after.open !== open) setOpen(after.open);
    if (after.currentId !== currentId) setCurrentId(after.currentId);
    return null;
  }
  const { short } = pickShort(shorts, currentId);
  // While open, the short on show is the pinned one (lib/pick-short.ts). Set
  // during render, as React's "adjusting state when a prop changes": the
  // re-render shows the same short, so its player (keyed by the id) stays.
  const pinned = pinnedShortId(shorts, currentId, open);
  if (pinned !== currentId) setCurrentId(pinned);
  const youtubeUrl = `https://www.youtube.com/shorts/${encodeURIComponent(short.id)}`;

  return (
    <>
      <button
        ref={buttonRef}
        className="ticker__sh"
        type="button"
        aria-expanded={open}
        aria-controls={popId}
        data-ready={ready ? "" : undefined}
        onClick={() => {
          // Opening pins the short on show: a refresh that brings a new one
          // in front does not change it under the visitor's eyes.
          if (!open) setCurrentId(short.id);
          setOpen(!open);
        }}
      >
        <PlayIcon />
        <span className="ticker__sh-t">Shorts</span>
      </button>
      <div className="shpop" id={popId} data-open={open ? "true" : "false"} role="dialog" aria-label="Shorts del canal oficial de la UFC">
        {open && isYouTubeVideoId(short.id) ? (
          // Keyed by the short: «Siguiente» unmounts the player and shows the
          // next poster; closing the monitor unmounts it too.
          <ClickToPlay
            key={short.id}
            videoId={short.id}
            title={`Short de la UFC: ${short.title}`}
            label={short.title}
            linkLabel={`Ver: ${short.title}`}
            poster={<MonitorFace short={short} />}
            className="mon shpop__mon aspect-[9/13]"
            ownBlocker={coversPlayers ? SHORTS_BLOCKER : undefined}
          />
        ) : (
          // Closed (or an id the player cannot take): the same face, no player.
          <div className="mon shpop__mon" aria-hidden={open ? undefined : true}>
            <MonitorFace short={short} />
          </div>
        )}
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
          <a
            className="short__yt"
            href={youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ver en YouTube: ${short.title} (se abre en otra pestaña)`}
          >
            Ver en YouTube
          </a>
          {shorts.length > 1 ? (
            <button className="short__next" type="button" onClick={() => setCurrentId(nextShortId(shorts, short.id))}>
              Siguiente <ArrowIcon />
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
