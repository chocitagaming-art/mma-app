"use client";

import { useLayoutEffect, useRef } from "react";

import { DROP_MS, markDrops, planDrop, rowsFromKey, rowsKey, type DropCache, type SeenRow } from "./drop-memory";

// «LO QUE CAE» (tanda 6b, piece B11): the client island that lets a result
// fall. It renders a hidden anchor and nothing else; after each render of the
// page (router.refresh() every 20 s) it compares tonight's states with what
// this visitor saw in this tab (drop-memory.ts) and, for each fight that has
// just ended under their eyes, puts data-cae on its row and, if it is the
// fight in focus, on the duel. directo-cae.css animates them while it is on.
//
// · Each pass is planDrop (the decision) + markDrops (the DOM), both in
//   drop-memory.ts and tested there in node.
// · Never on the player nor on an ancestor of it (dropTargets checks it): the
//   iframe and the playback turn must not move or remount.
// · A cold load never falls: the server markup has no data-cae.
// · Layout effect: the mark lands before the browser paints the new result, so
//   the seal never flashes in its final place first.
// · The decision is cached per set of states AND focus: React's dev double-run
//   of effects (StrictMode) marks again instead of seeing «already remembered»,
//   and a new focus over the same states does not replay a spent drop.
// · Reduced motion: it remembers, but marks nothing.
// · Only react and ./drop-memory: no lib/format.ts nor brand code in the bundle.

function sessionStore(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

export function ResultDrop({
  rows,
  focusId,
}: {
  /** Every fight of the card with its state now (LiveView.rows → { fightId, state }). */
  rows: SeenRow[];
  /** The fight the duel is about (LiveView.focus), else null. */
  focusId: number | null;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const decided = useRef<DropCache | null>(null);
  const key = rowsKey(rows);

  useLayoutEffect(() => {
    const pass = planDrop(decided.current, rowsFromKey(key), focusId, sessionStore(), reducedMotion());
    decided.current = pass.cache;
    if (pass.marks.length === 0) return;

    const off = markDrops(ref.current?.closest(".dir") ?? document, pass.marks);
    const timer = window.setTimeout(off, DROP_MS);
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [key, focusId]);

  return <span ref={ref} hidden data-result-drop="" />;
}
