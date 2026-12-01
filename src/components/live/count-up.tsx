"use client";

import { useLayoutEffect, useRef } from "react";

// t6-10 «Cifras que ruedan» (B6, tanda 6b; DESIGN «las cifras suben contando,
// countTo ≤ 300 ms»). A figure of the live page that counts from its old value
// to the new one when a refresh brings a new number.
//
// · The FIRST render is the final value: the server markup and the hydrated
//   client say the same, so there is no hydration mismatch and no 0 → N count
//   on page load. It only moves when the value CHANGES on the client
//   (router.refresh() every 20 s).
// · ≤ 300 ms, eased out; the number itself is text, and the only visual effect
//   is a short opacity fade (Web Animations API, no class to fight React over).
// · Still under prefers-reduced-motion: the new value, at once.
// · It writes the text node React owns (nodeValue), never replaces it: the last
//   frame equals what React rendered, so React's next update stays coherent.
//
// Dependency-free on purpose (only react): a client island this small must not
// drag lib/format.ts or brand code into the bundle.

/** How long the count lasts: longer the more it rises, never above 300 ms; 0 if nothing changes. */
export function countDuration(from: number, to: number): number {
  if (from === to) return 0;
  return Math.min(300, 160 + Math.abs(to - from) * 20);
}

/** The integer shown at progress k (0..1, clamped), ease-out cubic: from at 0, exactly to at 1. */
export function countValueAt(from: number, to: number, k: number): number {
  const t = Math.min(1, Math.max(0, k));
  const eased = 1 - Math.pow(1 - t, 3);
  return t >= 1 ? to : Math.round(from + (to - from) * eased);
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // The value the next count starts from. A refresh that lands mid-count first
  // snaps the old count to its target (cleanup below), then counts from there.
  const shown = useRef(value);

  // Layout effect: React has just written the NEW value; rewinding it to the
  // old one here happens before the browser paints, so the new figure never
  // flashes before the count.
  useLayoutEffect(() => {
    const el = ref.current;
    const text = el?.firstChild;
    const from = shown.current;
    const duration = countDuration(from, value);
    if (!el || !text || text.nodeType !== 3 || duration === 0 || reducedMotion()) {
      shown.current = value;
      return;
    }
    const write = (n: number) => {
      shown.current = n;
      text.nodeValue = String(n);
    };
    write(from);
    try {
      el.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    } catch {
      // no Web Animations: the count alone is enough
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const k = (now - start) / duration;
      write(countValueAt(from, value, k));
      if (k < 1) frame = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(frame);
      // leave the DOM on what React rendered: never a half-way figure
      write(value);
    };
  }, [value]);

  return (
    <span ref={ref} className={className}>
      {value}
    </span>
  );
}
