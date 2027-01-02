"use client";

import { useEffect, useRef, useState } from "react";

// [base-7] A photo whose request HANGS (a phone changing network, a socket the
// server never answers) fires neither `load` nor `error`: the chain photo →
// silhouette → initials never moved and the plate stayed empty. This watches for
// it. It did not cure the empty plates on the owner's iPhone (still there on
// 2-ene): those came from two nested filters (.pf--dim, retransmision.css).
//
// Only the time ON SCREEN counts: the photos are lazy, one that is far below has
// not even been asked for, and scrolling past sixty faces must not ask again for
// sixty photos nobody is looking at.

/**
 * The wait before each step: the silhouette stands in (4 s), the photo is asked
 * for again (10 s), and once more (25 s). 🪤 The first retry does not come with
 * the silhouette: a new request drops the one in flight, and a slow connection
 * that was about to finish would start from zero.
 */
const STEPS_MS = [4_000, 6_000, 15_000] as const;

/**
 * The same photo under another URL: with the same one the browser may join the
 * request that is hanging. ESPN and ufc.com ignore the parameter (31-dic-2026).
 */
export function retryUrl(url: string, attempt: number): string {
  if (attempt === 0) return url;
  return `${url}${url.includes("?") ? "&" : "?"}reintento=${attempt}`;
}

// With its URL: the first render of another photo must not inherit the wait.
type Stuck = { url: string; waiting: boolean; attempt: number };

/**
 * `url`: the photo being painted, null when there is none to wait for. The
 * box must hold the photo's <img>; the stand-in carries `data-stand-in`.
 */
export function useStuckPhoto(url: string | null) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState<Stuck | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !url || typeof IntersectionObserver === "undefined") return;

    let over = false;
    let onScreen = false;
    let step = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const isPhoto = (target: EventTarget | null) =>
      target instanceof HTMLImageElement && !target.hasAttribute("data-stand-in");
    const arrived = () => {
      const img = box.querySelector<HTMLImageElement>("img:not([data-stand-in])");
      return img != null && img.complete && img.naturalWidth > 0;
    };
    const finish = () => {
      over = true;
      clearTimeout(timer);
      observer.disconnect();
    };
    // One timer at a time: the wait of the current step, from now.
    const arm = () => {
      clearTimeout(timer);
      if (over || !onScreen || step >= STEPS_MS.length) return;
      timer = setTimeout(() => {
        if (arrived()) return finish();
        setStuck({ url, waiting: true, attempt: step });
        step += 1;
        arm();
      }, STEPS_MS[step]);
    };
    const observer = new IntersectionObserver((entries) => {
      if (over) return;
      onScreen = entries[entries.length - 1].isIntersecting;
      arm();
    });
    // `load` and `error` do not bubble, but they are captured: one listener for
    // whichever <img> paints the photo (HdImg, next/image, a retry).
    const onLoad = (event: Event) => {
      if (!isPhoto(event.target)) return;
      finish();
      setStuck((now) => (now ? { ...now, waiting: false } : now));
    };
    // The original failed and the stored copy takes its place: it gets every
    // wait from the first one, also with the silhouette already standing in.
    const onError = (event: Event) => {
      if (!isPhoto(event.target)) return;
      step = 0;
      arm();
    };

    box.addEventListener("load", onLoad, true);
    box.addEventListener("error", onError, true);
    observer.observe(box);
    return () => {
      box.removeEventListener("load", onLoad, true);
      box.removeEventListener("error", onError, true);
      finish();
      // This photo starts clean too if it comes back to the slot: its `load`
      // may fire before anybody listens again.
      setStuck(null);
    };
  }, [url]);

  const mine = stuck?.url === url ? stuck : null;
  return { boxRef, waiting: mine?.waiting ?? false, attempt: mine?.attempt ?? 0 };
}
