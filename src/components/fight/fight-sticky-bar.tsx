"use client";

import { useEffect, useState } from "react";

import { PlateFace } from "@/components/plate-face";
import { stickyBarCenter, type StickyBarInput } from "@/lib/fight-frame";

// pc-orden (owner, option A «Retransmisión», 8-dic-2026): once the face-off
// has scrolled away, a slim bar with the two faces, the two names and the
// result (or the countdown) stays under the site header so the reader never
// loses the thread. It sits BELOW the header (top: --site-header-height, z
// under its 40) and only slides in: with prefers-reduced-motion it just shows
// (combate-marco.css, .mini). Decorative for assistive tech: the same facts are
// in the face-off and the page's h1, so it is aria-hidden and has no links.

type Corner = {
  name: string;
  headshotUrl: string | null;
  lost: boolean;
  /** What the bar prints: the surname, and the corner or the record under it (stickyBarCorner). */
  label: { name: string; note: string | null };
};

export function FightStickyBar({
  red,
  blue,
  center,
  winner = null,
}: {
  /** The winner's corner: the «Gana …» plate takes its colour. */
  winner?: "red" | "blue" | null;
  red: Corner;
  blue: Corner;
  /** The facts the centre is made of; the text is computed here, with the browser's clock. */
  center: Omit<StickyBarInput, "start"> & { start: string | null };
}) {
  const [on, setOn] = useState(false);
  // The countdown needs «now»: computed after mount, so the server and the
  // first client paint agree (the bar is hidden then anyway).
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const hero = document.querySelector("[data-face-off]");
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const past = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        setOn(past);
        if (past) setNow(Date.now());
      },
      { threshold: 0 },
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!on) return;
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, [on]);

  const view =
    now == null
      ? null
      : stickyBarCenter({ ...center, start: center.start ? new Date(center.start) : null }, now);
  if (center.state === "cancelled") return null;

  return (
    <div className={on ? "mini on" : "mini"} aria-hidden="true" data-sticky-bar>
      <div className="wrap">
        <div className={red.lost ? "mini__f mini__f--r mini__f--lose" : "mini__f mini__f--r"}>
          <PlateFace name={red.name} headshotUrl={red.headshotUrl} corner="red" className="mini__face" />
          <span className="mini__n">
            {red.label.name}
            {red.label.note ? <small>{red.label.note}</small> : null}
          </span>
        </div>
        <div className="mini__c">
          {view?.plate ? (
            <span
              className={
                view.plate === "En curso" || winner === "red"
                  ? "plate plate--tally"
                  : winner === "blue"
                    ? "plate plate--blue"
                    : "plate plate--dim"
              }
            >
              {winner && view.plate.startsWith("Gana ") ? (
                // [n-22] on the phone just «Gana» and an arrow to the winner: with
                // the surname in the plate, the two beside the faces were cut to a letter
                <>
                  {winner === "red" ? <i className="mini__pt mini__pt--r" /> : null}
                  <span>
                    Gana<span className="mini__w"> {view.plate.slice("Gana ".length)}</span>
                  </span>
                  {winner === "blue" ? <i className="mini__pt" /> : null}
                </>
              ) : (
                view.plate
              )}
            </span>
          ) : null}
          {view?.sub === "Faltan" ? <span className="lbl">{view.sub}</span> : null}
          {view?.main ? <span className="num">{view.main}</span> : null}
          {view?.sub && view.sub !== "Faltan" ? <span className="lbl">{view.sub}</span> : null}
        </div>
        <div className={blue.lost ? "mini__f mini__f--b mini__f--lose" : "mini__f mini__f--b"}>
          <PlateFace name={blue.name} headshotUrl={blue.headshotUrl} corner="blue" className="mini__face" />
          <span className="mini__n">
            {blue.label.name}
            {blue.label.note ? <small>{blue.label.note}</small> : null}
          </span>
        </div>
      </div>
    </div>
  );
}
