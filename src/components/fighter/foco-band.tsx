"use client";

import { useEffect, useRef, type ReactNode } from "react";

// A cage band (retransmision.css §12) whose spotlight comes on when it scrolls
// into view, as in the mock-up ([data-foco], final/ficha.html). The server
// renders it LIT and the first client render is the same HTML: content never
// waits for the light. Only after hydration, and only when the band starts
// below the fold with motion allowed, the effect turns it off (`data-luz`,
// which React never renders, so nothing to reconcile) and back on when it
// comes in; ficha-silueta.css also plays the silhouette's entrance on
// `data-luz="encendida"`. Already on screen, reduced motion or no
// IntersectionObserver: it stays lit and nothing moves.
export function FocoBand({
  labelledBy,
  className,
  id,
  children,
}: {
  labelledBy: string;
  className?: string;
  /** The anchor of the band (e.g. #silueta), when it has one. */
  id?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.luz = "apagada";
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        io.disconnect();
        el.dataset.luz = "encendida";
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete el.dataset.luz;
    };
  }, []);

  const cls = ["band jaula air encendida", className].filter(Boolean).join(" ");
  return (
    <section ref={ref} className={cls} id={id} data-foco="" aria-labelledby={labelledBy}>
      <div className="jaula__fondo" aria-hidden="true">
        <div className="jaula__luz"></div>
        <div className="jaula__cono"></div>
      </div>
      <div className="wrap">{children}</div>
    </section>
  );
}
