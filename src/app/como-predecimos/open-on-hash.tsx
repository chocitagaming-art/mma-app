"use client";

import { useEffect } from "react";

/**
 * Opens the <details> that holds `#id` when the address (or a link of the
 * page) points at it, and goes there. Current browsers already do it by
 * themselves because the target sits inside the fold, with or without JS; this
 * covers the older ones and the arrival through a client navigation, where the
 * router scrolls but opens nothing. Already open, it leaves everything alone.
 */
export function OpenOnHash({ id }: { id: string }) {
  useEffect(() => {
    const reveal = () => {
      if (window.location.hash !== `#${id}`) return;
      const target = document.getElementById(id);
      const details = target?.closest("details");
      if (!target || !details || details.open) return;
      details.open = true;
      target.scrollIntoView();
    };
    // Clicking the link again with the same hash fires no «hashchange»: look
    // once the browser has done its own part of the click.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest(`a[href="#${id}"]`) : null;
      if (link) window.setTimeout(reveal, 0);
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", reveal);
      document.removeEventListener("click", onClick);
    };
  }, [id]);
  return null;
}
