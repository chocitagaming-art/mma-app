"use client";

import { useEffect } from "react";

/**
 * [p-5] Arriving at /eventos/N#id from another page (the link of section 8 of
 * /como-predecimos) or straight by its address. The event streams in behind its
 * loading.tsx, so when the router and the browser look for `#id` it is not there
 * yet and both leave the reader at the top (measured 14-dic, Chromium and
 * WebKit). Once the real page mounts, this goes there.
 *
 * Only from the first screen: a reader who has already moved, or whose place «Atrás»
 * has just restored, is left alone.
 */
export function ArriveAtHash({ id }: { id: string }) {
  useEffect(() => {
    // Not exactly 0: the router stops at the skeleton's first block (107 px at 390).
    if (window.location.hash !== `#${id}` || window.scrollY > window.innerHeight) return;
    document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, [id]);
  return null;
}
