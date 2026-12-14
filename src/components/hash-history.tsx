"use client";

import { useEffect } from "react";

// [p-5] «Atrás» after a plain <a href="#…"> (14-dic-2026). The browser makes
// that jump's history entry by itself, without Next's mark, and the router
// ignores a «popstate» with no state (app-router.js, onPopState): coming back
// to it from another page changed the address and left the other page on screen.
//
// So every such entry is handed to the router as soon as it exists, with the
// replaceState that Next integrates (docs: linking-and-navigating, «Native
// History API»): same address, plus its mark and the page's tree. Once, in the
// root layout, for every anchor of the site.
//
// 🪤 Not <Link href="#…">: measured on this build (16.2.12), a second click on
// the same one does not move the page, it asks the server for the page again,
// and it never opens the <details> around its target. The native jump does
// those three things right, also without JS. Watched by
// e2e/atras-almohadilla.spec.ts.
export function HashHistory() {
  useEffect(() => {
    const adopt = () => {
      if (window.history.state == null) window.history.replaceState(null, "", window.location.href);
    };
    window.addEventListener("hashchange", adopt);
    return () => window.removeEventListener("hashchange", adopt);
  }, []);
  return null;
}
