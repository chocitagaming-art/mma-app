"use client";

import { useEffect, useRef, useState } from "react";

export type LegalPoint = { numero: number; titulo: string };

// Same ids as LegalSection (legal-page.tsx): «punto-<n>».
const idOf = (numero: number) => `punto-${numero}`;

// Pinned index of a legal text (final/legal.html): a sticky column on desktop
// and, on the phone, one sticky line with the point you are reading that opens
// the list. Server-rendered from the points, so it works without JS; the
// scroll spy (which point is being read) is the only client part.
export function LegalIndex({ points, label }: { points: LegalPoint[]; label: string }) {
  const [current, setCurrent] = useState(points[0]?.numero ?? 0);
  const details = useRef<HTMLDetailsElement>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    // The point whose section crosses the upper third of the screen.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setCurrent(Number(entry.target.id.replace("punto-", "")));
        }
      },
      { rootMargin: "-22% 0px -70% 0px" },
    );
    for (const p of points) {
      const section = document.getElementById(idOf(p.numero));
      if (section) observer.observe(section);
    }
    // A mark for the e2e tests: the spy is on (the page has hydrated).
    for (const el of [details.current, nav.current]) el?.setAttribute("data-spy", "on");
    return () => observer.disconnect();
  }, [points]);

  // A jump marks its point at once: the observer only fires on a crossing,
  // and the last point may never reach the upper third of the screen.
  const pick = (numero: number) => () => {
    setCurrent(numero);
    if (details.current) details.current.open = false;
  };
  const now = points.find((p) => p.numero === current) ?? points[0];

  const list = (
    <ol className="toc__l">
      {points.map((p) => (
        <li key={p.numero}>
          <a
            href={`#${idOf(p.numero)}`}
            aria-current={p.numero === current ? "true" : undefined}
            onClick={pick(p.numero)}
          >
            <span className="toc__n">{p.numero}</span>
            <span>{p.titulo}</span>
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <details className="tocm" ref={details} data-indice="">
        <summary>
          <span className="lbl">Índice</span>
          <span className="tocm__now">{now ? `${now.numero}. ${now.titulo}` : null}</span>
          <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        {list}
      </details>
      <nav className="toc" aria-label={label} data-indice="" ref={nav}>
        <p className="lbl">Índice</p>
        {list}
      </nav>
    </>
  );
}
