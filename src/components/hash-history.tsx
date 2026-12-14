"use client";

import { useEffect } from "react";

// [p-5] «Atrás» after a plain <a href="#…"> (14-dic-2026). The browser makes
// that jump's history entry by itself, without Next's mark, and the router
// ignores a «popstate» with no state (app-router.js, onPopState): coming back
// to it from another page changed the address and left the other page on screen.
//
// So every such entry gets the state of the one the reader was on (same page,
// same tree), read in the click, before the jump. Once, in the root layout, for
// every anchor of the site. 🪤 With no address in that replaceState: with one,
// Next dispatches a router action, which throws away the one in course. On
// /en-vivo that was the refresh of the live data; Next asked for the page again
// with a GET and, when that one failed, the page never changed again until
// reloaded (review of 14-dic, measured; e2e/directo-sin-recarga.spec.ts).
// Without it the router does not know the #… of the address, and the next
// refresh of /en-vivo takes it off: nothing moves, and the entry stays good.
//
// Only a hash with no click behind it (typed by hand) still goes the long way,
// the replaceState that Next integrates (docs: linking-and-navigating, «Native
// History API»): there is no state to copy.
//
// 🪤 Not <Link href="#…">: measured on this build (16.2.12), a second click on
// the same one does not move the page, it asks the server for the page again,
// and it never opens the <details> around its target. The native jump does
// those three things right, also without JS. Watched by
// e2e/atras-almohadilla.spec.ts.
export function HashHistory() {
  useEffect(() => {
    let clicked: { href: string; state: { __NA?: true } | null } | null = null;

    const remember = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      // Only a jump inside this page: the state of another one would put back
      // the wrong tree.
      const inside = link?.hash && link.href.split("#")[0] === window.location.href.split("#")[0];
      clicked = inside ? { href: link.href, state: window.history.state } : null;
    };
    const adopt = () => {
      const from = clicked;
      clicked = null;
      if (window.history.state != null) return;
      // The same page and another #…: that is what a «hashchange» to the
      // clicked address is. __NA is Next's mark: with it the router lets the
      // call through untouched.
      if (from?.state?.__NA && from.href === window.location.href) window.history.replaceState(from.state, "");
      else window.history.replaceState(null, "", window.location.href);
    };
    // Capture: before the page's own handlers and before the jump.
    window.addEventListener("click", remember, true);
    window.addEventListener("hashchange", adopt);
    return () => {
      window.removeEventListener("click", remember, true);
      window.removeEventListener("hashchange", adopt);
    };
  }, []);
  return null;
}
