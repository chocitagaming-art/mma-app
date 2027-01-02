"use client";

import { useEffect } from "react";

import { arrivedFromTheSite, cameBackHere } from "@/lib/nav-history";

// What starts a scroll by hand, as in ranking-jump-bar.tsx.
const MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * [p-5] Arriving at /eventos/N#id from another page (the link of section 8 of
 * /como-predecimos) or straight by its address. The event streams in behind its
 * loading.tsx, so when the router and the browser look for `#id` it is not there
 * yet and both leave the reader at the top (measured 14-dic, Chromium and
 * WebKit). Once the real page mounts, this goes there.
 *
 * Only for a new arrival and, when the document was loaded, only from the first
 * screen. From another page of the site the scroll can still be that page's
 * (the link sits 7,700 px down /como-predecimos at 390): with the same limit the
 * reader was left halfway in 13 of 24 clicks (measured 2-ene-2027). Back, Forward and a
 * reload give the reader his own place back, which can be that first screen too
 * (review of 14-dic: he was dragged down again; e2e/atras-almohadilla.spec.ts).
 */
export function ArriveAtHash({ id }: { id: string }) {
  useEffect(() => {
    // Not exactly 0: the router stops at the skeleton's first block (107 px at 390).
    if (window.location.hash !== `#${id}` || cameBackHere()) return;
    if (!arrivedFromTheSite() && window.scrollY > window.innerHeight) return;
    document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, [id]);

  // 🪤 Chromium alone: coming Back to an entry with a hash it goes to the hash
  // and not to where the reader was, with no code of ours in between (measured
  // 14-dic, also without Next). So once he moves away from `#id` by hand, the
  // hash goes, as in ranking-jump-bar.tsx: without it he gets his exact place.
  useEffect(() => {
    let moved = false;
    const onMove = (event: Event) => {
      // A press on the page moves nothing; on the scrollbar it lands on <html>.
      if (event.type === "pointerdown" && event.target !== document.documentElement) return;
      moved = true;
    };
    // A jump (it always fires «popstate»): the scroll down to `#id` is not his.
    const onJump = () => {
      moved = false;
    };
    const onScroll = () => {
      // Without Next's mark the router would take the call for a navigation.
      if (!moved || window.location.hash !== `#${id}` || !window.history.state?.__NA) return;
      const box = document.getElementById(id)?.getBoundingClientRect();
      if (!box || (box.bottom > 0 && box.top < window.innerHeight)) return;
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    };
    for (const type of MOVES) window.addEventListener(type, onMove, { capture: true, passive: true });
    window.addEventListener("popstate", onJump);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      for (const type of MOVES) window.removeEventListener(type, onMove, true);
      window.removeEventListener("popstate", onJump);
      window.removeEventListener("scroll", onScroll);
    };
  }, [id]);
  return null;
}
