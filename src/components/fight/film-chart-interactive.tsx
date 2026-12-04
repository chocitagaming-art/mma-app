"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import {
  filmTipText,
  nearestFilmStop,
  pointerToSeconds,
  stepFilmStop,
  type FilmTipGeometry,
  type FilmTipStop,
} from "@/lib/film-tip";

// d-5 · «La película del combate», alive (final/pelea.html, drawFilm(true) and
// #pel-tip). A client island AROUND the server-rendered chart, which stays the
// source of truth:
//
// · THE DRAW. The server paints the FINAL picture (full lines). Only in the
//   browser, after mounting and the first time the chart enters the screen,
//   the lines' group (.film__lines) grows from the plot's left edge: WAAPI,
//   scaleX 0 → 1 and opacity .2 → 1, 1100 ms, cubic-bezier(0.16,1,0.3,1),
//   once — the mock-up's exact recipe (the owner chose this 1,1 s; DESIGN's
//   ≤ 500 ms rule is lifted for this animation only). No fill: when it ends the
//   element is back to its CSS state, which is the final one. Never paused
//   ahead of time: a paused animation never «finishes», and several e2e specs
//   wait on `animation.finished`.
//   prefers-reduced-motion: reduce → nothing moves, also when it is switched on
//   after mounting (read again right before drawing; a draw under way stops).
// · THE LABEL. Pointer, finger or keyboard: the fight minute and each corner's
//   strikes at the closest stop (lib/film-tip.ts, tested), and on the fight
//   page the marks of that sample («Derribo de Sousa»). The hairline and the
//   label are HTML over the SVG, positioned in % of the canvas, so the server
//   markup never changes. A screen reader hears the same thing through a polite
//   live region, only on keyboard moves (a moving mouse would flood it).
//
// Same HTML on server and client: the first render has nothing selected.

const DRAW_MS = 1100;
const DRAW_EASING = "cubic-bezier(0.16,1,0.3,1)";

export type FilmStopMark = {
  // Where the stop sits, as fractions (0..1) of the canvas: x of the stop and y
  // of the HIGHER of the two lines (the label floats above it).
  x: number;
  y: number;
};

type Props = {
  children: ReactNode;
  stops: FilmTipStop[];
  marks: FilmStopMark[];
  geometry: FilmTipGeometry & { height: number; padTop: number; plotHeight: number };
  redName: string;
  blueName: string;
  /**
   * The group the draw grows from the left. Default '.film__lines' (FightTimeline);
   * the fight-page film (fight-film-chart.tsx, d-14) passes '.pfilm__lines'.
   */
  drawSelector?: string;
};

/**
 * The group to draw, looked up when the chart enters the screen: the first
 * match that is actually laid out (a canvas hidden by CSS has no client rects).
 */
function drawTarget(root: HTMLElement, selector: string): SVGGElement | null {
  const all = Array.from(root.querySelectorAll<SVGGElement>(selector));
  return all.find((el) => el.getClientRects().length > 0) ?? all[0] ?? null;
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

function focusVisible(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

export function FilmChartInteractive({
  children,
  stops,
  marks,
  geometry,
  redName,
  blueName,
  drawSelector = ".film__lines",
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  // What the label SAYS: the last stop shown, kept while it fades out so the
  // box never empties mid-fade.
  const [shown, setShown] = useState<number | null>(null);
  const [spoken, setSpoken] = useState("");
  // A touch keeps the label up after the finger lifts (a tap is the phone's
  // hover); the mouse drops it when it leaves.
  const touchRef = useRef(false);

  // The draw, once, when the chart first enters the screen.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion() || !("IntersectionObserver" in window)) return;
    if (!root.querySelector(drawSelector)) return;
    // The draw under way, if any, so it can be stopped.
    let draw: Animation | null = null;
    const stopDrawing = () => root.removeAttribute("data-drawing");
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        // Looked up NOW, not when the effect ran: the fight-page film swaps the
        // server's two preset canvases for one measured canvas right after
        // mounting, so an element found earlier may be detached by now.
        const lines = drawTarget(root, drawSelector);
        if (!lines || typeof lines.animate !== "function") return;
        // The preference is read again right before moving: it may have been
        // switched on after mounting, while the reader scrolled down (Codex, 3-dic).
        if (reducedMotion()) return;
        // While it draws, the root says so: CSS may hold the marks and the
        // heads back and fade them in when the lines are complete. When the
        // draw has FINISHED it says that too ([data-drawn], once): the fight
        // page's heads pulse on it, so they pulse once, at the end of the draw
        // (not on the server HTML, nor when the measured canvas mounts).
        root.setAttribute("data-drawing", "");
        const run = lines.animate(
          [
            { transform: "scaleX(0)", opacity: 0.2 },
            { transform: "scaleX(1)", opacity: 1 },
          ],
          { duration: DRAW_MS, easing: DRAW_EASING },
        );
        draw = run;
        run.finished.then(
          () => {
            draw = null;
            stopDrawing();
            root.setAttribute("data-drawn", "");
          },
          () => {
            // cancelled (reduced motion switched on, or unmounted): the lines are
            // back to their CSS state, the final picture; no [data-drawn], no pulse
            draw = null;
            stopDrawing();
          },
        );
      },
      { threshold: 0, rootMargin: "0px 0px -12% 0px" },
    );
    // Reduced motion switched on later: never start, and stop a draw under way.
    let media: MediaQueryList | null = null;
    try {
      media = window.matchMedia("(prefers-reduced-motion: reduce)");
    } catch {
      media = null;
    }
    const onMotionChange = (e: MediaQueryListEvent) => {
      if (!e.matches) return;
      io.disconnect();
      draw?.cancel();
    };
    media?.addEventListener?.("change", onMotionChange);
    io.observe(root);
    return () => {
      io.disconnect();
      media?.removeEventListener?.("change", onMotionChange);
      draw?.cancel();
      stopDrawing();
    };
  }, [drawSelector]);

  // A tap outside closes a label opened by touch.
  useEffect(() => {
    if (active == null || !touchRef.current) return;
    const close = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [active]);

  // Keep the label inside the canvas: clamp its centre by its own width (the
  // e2e specs measure horizontal overflow, and a long pair of names is wide).
  useLayoutEffect(() => {
    const root = rootRef.current;
    const tip = tipRef.current;
    if (!root || !tip || shown == null) return;
    const w = root.clientWidth;
    const half = tip.offsetWidth / 2;
    const x = marks[shown].x * w;
    tip.style.left = `${Math.max(half, Math.min(w - half, x))}px`;
  }, [shown, marks]);

  const open = (idx: number) => {
    setActive(idx);
    setShown(idx);
  };

  const showAt = (clientX: number) => {
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    if (rect.width <= 0) return;
    const idx = nearestFilmStop(stops, pointerToSeconds((clientX - rect.left) / rect.width, geometry));
    if (idx >= 0) open(idx);
  };

  const text = shown != null ? filmTipText(stops[shown], redName, blueName) : null;
  const mark = active != null ? marks[active] : null;
  const tipMark = shown != null ? marks[shown] : null;

  return (
    <div
      ref={rootRef}
      className="film__plot"
      tabIndex={stops.length > 0 ? 0 : undefined}
      role="group"
      aria-label="Película del combate: recórrela con las flechas para oír el minuto y los golpes de cada uno"
      onPointerDown={(e) => {
        touchRef.current = e.pointerType !== "mouse";
        showAt(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse" || e.buttons > 0) {
          touchRef.current = e.pointerType !== "mouse";
          showAt(e.clientX);
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setActive(null);
      }}
      onFocus={(e) => {
        // Only a KEYBOARD focus opens it at the final result: a click or a tap
        // focuses too, but it already placed the label where it landed.
        if (e.target === e.currentTarget && stops.length > 0 && focusVisible(e.currentTarget)) {
          const last = stops.length - 1;
          open(last);
          setSpoken(filmTipText(stops[last], redName, blueName).spoken);
        }
      }}
      onBlur={() => {
        touchRef.current = false;
        setActive(null);
        setSpoken("");
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setActive(null);
          return;
        }
        const next = stepFilmStop(active, e.key, stops.length);
        if (next == null) return;
        e.preventDefault();
        touchRef.current = false;
        open(next);
        setSpoken(filmTipText(stops[next], redName, blueName).spoken);
      }}
    >
      {children}
      {mark ? (
        <span
          aria-hidden="true"
          className="film__hv"
          style={{
            left: `${mark.x * 100}%`,
            top: `${(geometry.padTop / geometry.height) * 100}%`,
            height: `${(geometry.plotHeight / geometry.height) * 100}%`,
          }}
        />
      ) : null}
      <div
        ref={tipRef}
        aria-hidden="true"
        className={active != null ? "film__tip on" : "film__tip"}
        style={tipMark ? { top: `${tipMark.y * 100}%` } : undefined}
      >
        {text ? (
          <>
            <b>{text.when}</b>
            <br />
            {text.who}
            {/* d-14: the marks of that sample (only the fight-page film sends them) */}
            {text.events ? <span className="pfilm__ev">{text.events}</span> : null}
          </>
        ) : null}
      </div>
      <span className="sr-only" aria-live="polite">
        {spoken}
      </span>
    </div>
  );
}
