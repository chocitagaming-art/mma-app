"use client";

import { createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type ReactNode } from "react";

// The footer's «Volvemos…» band as an island that loads when it is needed
// (Lighthouse, 30-nov, plan goal 5: «0 KB of new JS in the root layout»). The
// footer is on every page and most visits never reach it, so FooterShow's code
// (the headline, «volvemos», the copy) is fetched only when the footer gets
// within 800 px — the moment its cage photo was meant to be requested too.
//
// The band itself (the section, the photo layers, .wrap) is rendered by the
// server (SiteFooter, JaulaBand) and is never replaced: only what goes inside
// it, FooterShowSlot, changes when the chunk arrives. Until then the slot is the
// empty headline FooterShow sent before its clock and /api/live/now answered
// (.p3__t keeps its height, so nothing jumps). While the footer is far, .is-far
// keeps the photo from being requested at all.
//
// React.lazy and not next/dynamic: next/dynamic brings its own loader (~2.8 KB)
// into the root layout's JavaScript, the very thing this saves.

const FooterShow = lazy(() => import("@/components/footer-show").then((m) => ({ default: m.FooterShow })));
const Near = createContext(false);

/**
 * Where the footer is, for its band:
 *   · "unknown": the server's HTML and hydration, before the observer answers.
 *     The band keeps its height (the empty headline), as it always did: on a
 *     short page the footer is on the first screen and nothing may jump there.
 *   · "far": the observer's first reading said the footer is more than 800 px
 *     away, so the band FOLDS (.is-folded, display:none). [fights] 5-dic-2026,
 *     seen at 1253 px under /fights/22143: until then a far footer kept a
 *     292 px black hole over it (padding + the empty headline) in anything
 *     that never got near — a full-page capture, a page left at the top. It
 *     folds out of sight and unfolds 800 px before it comes into view, so
 *     nothing on screen moves.
 *   · "near": within 800 px. The band is back, its words and photo load, and
 *     it never folds again.
 */
export type FooterBand = "unknown" | "far" | "near";

export function nextFooterBand(prev: FooterBand, intersecting: boolean): FooterBand {
  return prev === "near" || intersecting ? "near" : "far";
}

export function footerBandClass(band: FooterBand): string | undefined {
  if (band === "near") return undefined;
  return band === "far" ? "is-far is-folded" : "is-far";
}

export function FooterShowLazy({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [band, setBand] = useState<FooterBand>("unknown");

  // The footer lives in the root layout and never unmounts: one observation is
  // all it takes. A folded band leaves this wrapper 0 px tall: the observer
  // still reports it (a zero-area target counts when it touches the margin).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((e) => e.isIntersecting);
        setBand((prev) => nextFooterBand(prev, intersecting));
        if (intersecting) io.disconnect();
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={footerBandClass(band)}>
      <Near.Provider value={band === "near"}>{children}</Near.Provider>
    </div>
  );
}

/** What goes inside the band: FooterShow once loaded, its empty headline until then. */
export function FooterShowSlot() {
  const empty = <h2 className="p3__t" />;
  return useContext(Near) ? <Suspense fallback={empty}><FooterShow /></Suspense> : empty;
}
