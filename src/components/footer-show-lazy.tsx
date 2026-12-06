"use client";

import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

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

/**
 * Review of [fights], 6-dic-2026: End (or the scrollbar dragged to the bottom)
 * lands at the bottom of the page with the band FOLDED; the band then grows
 * (292 px on unfolding, 528 px once its words arrive) and pushed «Aviso legal»
 * out of sight (1253x800, /fights/22143: at top 1175 of an 800 px screen).
 * With html{scroll-behavior:smooth} End even ends at the OLD bottom, the
 * target it took before the band grew. So: whoever was at the bottom when it
 * grew, or lands on the old bottom when that scroll stops, is taken to the new
 * bottom. Anyone else (a normal scroll unfolds it 800 px before) is not moved.
 * ON the old bottom (±2), not below it: far below it the page changed under
 * the reader (megatest of t1/integra-1206: the band grew while /clasificacion
 * was still short, old bottom ~1200, and Atrás's restoration at 3837 was sent
 * to 8027, the new bottom).
 * Returns where to scroll, or null to leave the page alone.
 */
export function stickToBottom(scrollY: number, oldMax: number, newMax: number): number | null {
  if (oldMax <= 0 || scrollY <= 0) return null;
  return Math.abs(scrollY - oldMax) <= 2 && newMax > scrollY ? newMax : null;
}

/** A scroll event this recent means a scroll is still under way (smooth End, a drag). */
const SCROLL_IDLE_MS = 150;

export function FooterShowLazy({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [band, setBand] = useState<FooterBand>("unknown");
  const bandRef = useRef<FooterBand>("unknown");
  // Only a band that was folded grows under the reader: a short page never folds.
  const [everFolded, setEverFolded] = useState(false);

  // The footer lives in the root layout and never unmounts: one observation is
  // all it takes. A folded band leaves this wrapper 0 px tall: the observer
  // still reports it (a zero-area target counts when it touches the margin).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((e) => e.isIntersecting);
        const next = nextFooterBand(bandRef.current, intersecting);
        if (next === "far") setEverFolded(true);
        bandRef.current = next;
        setBand(next);
        if (intersecting) io.disconnect();
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Keep the end of the page in sight while the band grows (stickToBottom).
  useEffect(() => {
    const el = ref.current;
    if (!everFolded || !el) return;
    const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight;
    let height = el.offsetHeight;
    let lastScrollAt = 0;
    let idle: number | undefined;
    // The bottom before the first growth not yet settled.
    let pendingOldMax: number | null = null;
    const settle = () => {
      if (pendingOldMax == null) return;
      const to = stickToBottom(window.scrollY, pendingOldMax, maxScroll());
      pendingOldMax = null;
      if (to != null) window.scrollTo({ top: to, behavior: "instant" });
    };
    const onScroll = () => {
      lastScrollAt = performance.now();
      window.clearTimeout(idle);
      idle = window.setTimeout(settle, SCROLL_IDLE_MS);
    };
    // ResizeObserver reports after layout and before paint: no visible jump.
    const ro = new ResizeObserver(() => {
      const grew = el.offsetHeight - height;
      height = el.offsetHeight;
      if (grew <= 0) return;
      pendingOldMax ??= maxScroll() - grew;
      // Mid-scroll it is settled when the scroll stops (onScroll), not now.
      if (performance.now() - lastScrollAt >= SCROLL_IDLE_MS) settle();
    });
    ro.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(idle);
    };
  }, [everFolded]);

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
