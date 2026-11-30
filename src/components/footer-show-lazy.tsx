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

export function FooterShowLazy({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  // The footer lives in the root layout and never unmounts: one observation is
  // all it takes.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        setNear(true);
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={near ? undefined : "is-far"}>
      <Near.Provider value={near}>{children}</Near.Provider>
    </div>
  );
}

/** What goes inside the band: FooterShow once loaded, its empty headline until then. */
export function FooterShowSlot() {
  const empty = <h2 className="p3__t" />;
  return useContext(Near) ? <Suspense fallback={empty}><FooterShow /></Suspense> : empty;
}
