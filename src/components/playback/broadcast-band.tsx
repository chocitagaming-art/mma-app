import type { ReactNode } from "react";

import {
  BROADCAST_STATE_LABEL,
  bandTitle,
  manualBroadcastState,
  type BroadcastState,
} from "@/lib/broadcast-state";
import { cn } from "@/lib/utils";

import "./broadcast-band.css";

// h-7, option 2 «Rótulo de retransmisión» (the owner, 2-dic; maqueta-h7,
// variantes/h7-marco.js): the player clean and, right UNDER it, a TV lower
// third: the state on a tag («EN DIRECTO» red only for a real live; «ESTRENO»,
// «REPETICIÓN» or «VÍDEO» grey), the video's title and whose signal it is.
// The texts that used to sit above the player (UFC TV's plate, the event's
// «Retransmisión oficial», title and source) live here now.
//
// Nothing is laid OVER the player (YouTube's rule): the band is a sibling of
// the player's box, after it. So on /en-vivo the player stays on top of its
// cell, where the skeleton's monitor reserved it (P0-4), and the band's
// height (one to three lines of title) only pushes what comes after.
//
// The heading: the title, with the brand in front for a screen reader only
// («Retransmisión oficial: UFC 330 | Previa…»), so the block keeps its name
// in the page's outline (e2e/ufc-tv.spec.ts finds the event's block by it).
//
// A server component with no state: it is used by EventLiveEmbed and UfcTv,
// both server components. CSS: broadcast-band.css, all under .bcast-wrap.

export function BroadcastBand({
  state,
  title,
  brand,
  source,
  heading: Heading = "h2",
  brandInHeading = true,
  children,
}: {
  state: BroadcastState;
  // The video's real title (or what the loop is), never the fight we guess.
  // null: no title is known (the 29 face-offs matched before migration 029,
  // a fight's video): no heading, nothing written that the video did not say.
  title: string | null;
  // Whose block it is: «Retransmisión oficial», «UFC TV».
  brand: string;
  // The signal's owner, with «(fuente YouTube)».
  source: string;
  heading?: "h2" | "h3";
  // false when the section already has its own heading with the brand
  // («Careo oficial»): the band's heading is then the title alone.
  brandInHeading?: boolean;
  // The player (LiveEmbedPlayer, FightVideoPlayer).
  children: ReactNode;
}) {
  const live = state === "live";
  return (
    <div className="bcast-wrap" data-broadcast-state={state}>
      {children}
      {/* .bcast-q is the container of the band's @container query, and only
          of the band: a container has layout containment (a stacking context
          and the containing block of fixed boxes), kept off the player. */}
      <div className="bcast-q">
        <div className={cn("bcast", live && "bcast--live")}>
          <span className="bcast__tag">
            {live ? <i aria-hidden="true" /> : null}
            {BROADCAST_STATE_LABEL[state]}
          </span>
          <div className="bcast__txt">
            {title ? (
              <Heading className="bcast__t">
                {brandInHeading ? <span className="sr-only">{brand}: </span> : null}
                {bandTitle(title, state)}
              </Heading>
            ) : null}
            <p className="bcast__s">
              <b>{brand}</b> · {source}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// The on-demand videos of an event and a fight (t1/careo-marco, 3-dic: the
// owner, «el careo oficial sigue teniendo aspecto de la web entera»): the
// face-off, the press conference, the weigh-in and a fight's video wear the
// SAME band as the live player, under the player. Never «En directo»: their
// ids are written by hand or matched from a feed, so the tag is the grey
// «Vídeo», or «Repetición» when the title says so (manualBroadcastState).
// The source claims no channel: the weigh-in of UFC 331 came from a third
// party (TheMacLife) and the press conference of UFC 333 is a re-upload.
export const ON_DEMAND_SOURCE = "Vídeo alojado en YouTube";

export function VideoBand({
  brand,
  title,
  heading = "h3",
  children,
}: {
  // What the block is: «Careo oficial», «Pesaje oficial»…
  brand: string;
  // The video's real title, or null.
  title: string | null;
  heading?: "h2" | "h3";
  // The FightVideoPlayer.
  children: ReactNode;
}) {
  return (
    <BroadcastBand
      state={manualBroadcastState(title)}
      title={title}
      brand={brand}
      source={ON_DEMAND_SOURCE}
      heading={heading}
      brandInHeading={false}
    >
      {children}
    </BroadcastBand>
  );
}
