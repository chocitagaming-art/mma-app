"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import {
  IDLE_VIEW,
  createTurnController,
  type BlockerOptions,
  type PlayerView,
  type StartResult,
  type TurnController,
  type TurnEnvironment,
} from "@/components/playback/turn-controller";
import type { TurnOwner } from "@/lib/playback-turn";
import { cn } from "@/lib/utils";

// The turn manager in React: ONE provider per document (app/layout.tsx, see
// why there), and a <TurnSlot> per player (the hero short, UFC TV, the
// event's live broadcast).
//
// This file is only wiring: it hands the real browser to the controller
// (turn-controller.ts) and forwards DOM events to it —visibilitychange,
// pagehide/pageshow, window blur, every pointerdown on the page, every focus
// change, every full screen change, the reduced-motion media query and the
// header's ResizeObserver—.
// Who may play is decided in lib/playback-turn.ts.
// Both are tested in node (turn-controller.test.ts, playback-turn.test.ts);
// this file is covered by the e2e once it is wired into a page.
//
// No postMessage, no iframe_api, no enablejsapi: to stop a player its <iframe>
// is removed, and each mount is a new <iframe>.
//
// Wired: UFC TV and the event's live broadcast through their shared 16:9
// player (components/playback/live-embed-player.tsx: the home, /en-vivo and
// the event page), the only players that start on their own (autoStart).
// (yieldsToAuto was the old hero short's, gone in s22 tanda 5: no player
// registers it today; kept with its rule, lib/playback-turn.ts.) Nothing else
// of the site starts a YouTube player on its own. What the visitor opens with a tap is in the turn too, through
// components/playback/click-to-play.tsx (our own poster, the player mounts as
// the visitor's): the Hall of Fame's fights, and the videos modal of the home,
// /videos and /tendencias (video-modal.tsx, R10, 18-oct-2026). Opening a
// video there takes away whatever was playing, the visitor's UFC TV or short
// included, and that one does not come back on its own when the modal closes
// (turn-controller.ts, "parked"). The modal is also a blocker
// (useTurnBlocker, like the mobile menu): it covers the page, and nothing
// automatic may play behind it; its own player is exempt (ownBlocker). The
// event page's «Vídeos de la velada» too ([d-6], 8-dic-2026: the face-off,
// press conference and weigh-in player, under the live broadcast). Left
// outside the turn: the face-off and weigh-in facades of /en-vivo and the
// fight pages' player (BACKLOG, task 8). They only share the shorts monitor's
// rule (useOutsidePlayer): it stops them, and their ▶ closes it.

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// Reads `window`/`document` only when called, never while rendering on the
// server: the controller calls it from start(), inside an effect.
// The band the sticky header covers at the top of the screen. Remodelación s22
// (28-nov): header 1's strip scrolls away and only its bar row stays
// ([data-header-row]), so what covers the players is that row plus the bottom
// border (65 px on desktop), not the whole header (113 px with the strip). The
// whole header otherwise (any header without the row).
function stickyHeaderBand(header: Element | null): number {
  if (!header) return 0;
  const row = header.querySelector("[data-header-row]");
  if (!row) return header.getBoundingClientRect().height;
  return row.getBoundingClientRect().height + (parseFloat(getComputedStyle(header).borderBottomWidth) || 0);
}

function browserEnvironment(headerSelector: string): TurnEnvironment {
  return {
    now: () => performance.now(),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (handle) => window.clearTimeout(handle as number),
    createIntersectionObserver: (cb, options) => new IntersectionObserver((entries) => cb(entries), options),
    // One evaluation per frame at most, however many boxes change.
    createResizeObserver: (cb) => {
      let queued = false;
      return new ResizeObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          cb();
        });
      });
    },
    isPageVisible: () => document.visibilityState === "visible",
    prefersReducedMotion: () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    headerHeight: () => stickyHeaderBand(document.querySelector(headerSelector)),
    activeElement: () => document.activeElement,
    // Unprefixed since Safari 16.4; the prefixed one for the iPads before it.
    fullscreenElement: () =>
      document.fullscreenElement ??
      (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement ??
      null,
    // The box is no Tab stop of its own: the tabindex that lets it take the
    // focus goes as soon as it loses it (to its own iframe, the next Tab).
    // Its ring is the global :focus-visible one, OUTSIDE the box (keyboard
    // only: after a tap there is none). Drawn inside, the positioned iframe
    // covered it (measured in Chromium, 21-oct-2026).
    moveFocusTo: (el) => {
      const box = el as HTMLElement;
      if (!box.hasAttribute("tabindex")) {
        box.setAttribute("tabindex", "-1");
        box.addEventListener("blur", () => box.removeAttribute("tabindex"), { once: true });
      }
      box.focus({ preventScroll: true });
    },
  };
}

const TurnContext = createContext<TurnController | null>(null);

export function PlaybackTurnProvider({
  children,
  headerSelector = "header",
}: {
  children: ReactNode;
  // The sticky header, whose band does not count as "visible".
  headerSelector?: string;
}) {
  const [controller] = useState(() => createTurnController(browserEnvironment(headerSelector)));

  useEffect(() => {
    controller.start();

    // 🪤 The page's visibility reaches the controller one task LATER, never
    // inside the event (megatest, 15-dic-2026). Leaving the page (a reload, a
    // close, a full navigation) fires pagehide and then visibilitychange; done
    // in there, the automatic player went back to its poster and React mounted
    // the poster's <img> (the video's thumbnail, i.ytimg.com) while the page
    // was being dismissed. Chromium sends an image asked for then as a
    // keepalive ping, which is connect-src, not img-src: «Connecting to
    // 'https://i.ytimg.com/…' violates … connect-src 'self'» on every exit
    // with UFC TV or the live broadcast on (e2e/salir-con-video.spec.ts).
    // A task later, a real unload has nothing left to run, and a page going
    // into the back/forward cache runs it when it comes back. The three go
    // through the same queue (equal timeouts run in order), so a pageshow
    // never overtakes the pagehide before it.
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const afterEvent = (visible: boolean) => {
      const handle = setTimeout(() => {
        pending.delete(handle);
        controller.setPageVisible(visible);
      }, 0);
      pending.add(handle);
    };
    const onVisibility = () => afterEvent(document.visibilityState === "visible");
    // pagehide may be the page going into the back/forward cache, to come
    // back as it was: like a hidden tab, only the automatic player goes and
    // the visitor's stays mounted. On a real unload nothing is left to stop.
    const onPageHide = () => afterEvent(false);
    const onPageShow = () => {
      if (document.visibilityState === "visible") afterEvent(true);
    };
    const onBlur = () => controller.windowBlurred();
    // Capture phase: it runs before the tap moves the focus out of an iframe.
    const onPointerDown = () => controller.pagePointerDown();
    // A focused poster holds its automatic start: when the focus moves, look again.
    const onFocusChange = () => controller.focusChanged();
    const motion = window.matchMedia(REDUCED_MOTION_QUERY);
    const onMotion = () => controller.reducedMotionChanged();
    // The hero short does not make way in full screen: its end decides again.
    const onFullscreen = () => controller.fullscreenChanged();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("focusin", onFocusChange);
    document.addEventListener("focusout", onFocusChange);
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("webkitfullscreenchange", onFullscreen);
    motion.addEventListener("change", onMotion);

    const header = document.querySelector(headerSelector);
    const headerObserver = header ? new ResizeObserver(() => controller.headerResized()) : null;
    if (header) headerObserver?.observe(header);

    return () => {
      for (const handle of pending) clearTimeout(handle);
      pending.clear();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("focusin", onFocusChange);
      document.removeEventListener("focusout", onFocusChange);
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("webkitfullscreenchange", onFullscreen);
      motion.removeEventListener("change", onMotion);
      headerObserver?.disconnect();
      controller.stop();
    };
  }, [controller, headerSelector]);

  return <TurnContext.Provider value={controller}>{children}</TurnContext.Provider>;
}

function useTurnController(): TurnController {
  const controller = useContext(TurnContext);
  if (!controller) {
    throw new Error("usePlaybackTurn needs a <PlaybackTurnProvider> above it");
  }
  return controller;
}

/** The state of one player and the visitor's actions on it. */
export function usePlaybackTurn(id: string) {
  const controller = useTurnController();
  const view = useSyncExternalStore(
    controller.subscribe,
    () => controller.getView(id),
    () => IDLE_VIEW,
  );
  return {
    view,
    // The poster's ▶ and «Siguiente». Mounts only on "started"; on
    // "too-small" the poster's link opens YouTube instead.
    userStart: useCallback((): StartResult => controller.userStart(id), [controller, id]),
    // The hero short's timer: "stay" | "release", or null.
    timerFired: useCallback(() => controller.timerFired(id), [controller, id]),
  };
}

/**
 * While `active` (the mobile menu is open, the videos modal is up) the
 * automatic player goes and nothing starts, not even from a poster; the
 * visitor's player stays. With `parksVisitor` (/en-vivo's shorts monitor,
 * which hangs over the broadcast) the visitor's player goes too, parked: it
 * does not come back on its own (turn-controller.ts addBlocker). With
 * `giveWay` the visitor's start of another player is not refused: it starts,
 * and giveWay must close what blocks (make `active` false).
 */
export function useTurnBlocker(name: string, active: boolean, options: BlockerOptions = {}) {
  const controller = useTurnController();
  const parksVisitor = options.parksVisitor ?? false;
  const canGiveWay = options.giveWay != null;
  // The latest callback, without putting the blocker up again on every render.
  const latest = useRef(options.giveWay);
  useEffect(() => {
    latest.current = options.giveWay;
  }, [options.giveWay]);
  useEffect(() => {
    if (!active) return;
    controller.addBlocker(name, { parksVisitor, giveWay: canGiveWay ? () => latest.current?.() : undefined });
    return () => controller.removeBlocker(name);
  }, [controller, name, active, parksVisitor, canGiveWay]);
}

/**
 * For a player that plays in place outside the turn (youtube-facade.tsx).
 * While it is `playing`, /en-vivo's shorts monitor stops it when it opens;
 * the function returned, called in the tap that starts it, closes that
 * monitor. Never one of them and a short at once. Without a provider above
 * (a server render in a test) it does nothing. `stop` must be stable.
 */
export function useOutsidePlayer(playing: boolean, stop: () => void): () => void {
  const controller = useContext(TurnContext);
  useEffect(() => {
    if (!playing) return;
    return controller?.addOutsider(stop);
  }, [controller, playing, stop]);
  return useCallback(() => controller?.outsiderStarts(), [controller]);
}

/**
 * For a poster button that fills its TurnSlot box. The box clips
 * (overflow-hidden) and the global :focus-visible ring (globals.css) is drawn
 * 2 px OUTSIDE the element, so on the poster it was clipped away whole: a
 * keyboard user saw no focus at all (WCAG 2.4.7). This draws the same 2 px
 * ring INSIDE the box, with square corners like the player.
 */
export const POSTER_FOCUS_CLASS = "focus-visible:rounded-none focus-visible:outline-offset-[-3px]";

/**
 * One player's box: the poster, or the <iframe> while it holds the turn. The
 * box is what the turn manager measures (visible part, 200x200 minimum), so
 * give it the player's final size.
 */
export function TurnSlot({
  id,
  priority,
  src,
  title,
  poster,
  className,
  autoStart = false,
  yieldsToAuto = false,
  ownBlocker,
  onMount,
  onYield,
  onIframeLoad,
}: {
  id: string;
  priority?: number;
  // youtube-nocookie URL (lib/playback-turn.ts shortEmbedUrl / loopEmbedUrl).
  src: string;
  title: string;
  poster: ReactNode;
  className?: string;
  // Starts on its own when it is seen (UFC TV, the event's broadcast). False
  // by default: then it only plays when the visitor starts it (the hero short).
  autoStart?: boolean;
  // Out of view (half or less), the visitor's player makes way for an
  // automatic one that may start (the owner, 21-oct-2026, for the old hero
  // short; nobody asks for it since s22 tanda 5). False by default.
  yieldsToAuto?: boolean;
  // The blocker this player itself puts up (the videos modal): it does not
  // stop the visitor's start of THIS player (turn-controller.ts userStart).
  ownBlocker?: string;
  onMount?: (owner: TurnOwner) => void;
  // It made way (yieldsToAuto), just before its iframe goes: the hero's
  // poster goes back to the short it cut.
  onYield?: () => void;
  // The hero starts its short's timer here (duration + 2.5 s, as in the mockup).
  onIframeLoad?: () => void;
}) {
  const controller = useTurnController();
  const boxRef = useRef<HTMLDivElement>(null);
  // The latest callbacks, without re-registering the player on every render.
  const latest = useRef({ onMount, onYield });
  useEffect(() => {
    latest.current = { onMount, onYield };
  }, [onMount, onYield]);

  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    return controller.register({
      id,
      priority,
      element,
      autoStart,
      yieldsToAuto,
      ownBlocker,
      onMount: (owner) => latest.current.onMount?.(owner),
      onYield: () => latest.current.onYield?.(),
    });
  }, [controller, id, priority, autoStart, yieldsToAuto, ownBlocker]);

  const view: PlayerView = useSyncExternalStore(
    controller.subscribe,
    () => controller.getView(id),
    () => IDLE_VIEW,
  );

  // The focused-iframe check of the "touched" detection needs the element.
  const iframeRef = useCallback(
    (el: HTMLIFrameElement | null) => {
      controller.setIframe(id, el);
      return () => controller.setIframe(id, null);
    },
    [controller, id],
  );

  return (
    <div
      ref={boxRef}
      className={cn("relative", className)}
      data-turn={id}
      data-turn-state={view.mounted ? `playing-${view.owner}` : "poster"}
    >
      {view.mounted ? (
        <iframe
          key={view.mountCount}
          ref={iframeRef}
          src={src}
          title={title}
          // `fullscreen` in allow already covers allowfullscreen (Chrome warns
          // if both are set). Same allow list as the mockup and UFC TV.
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={onIframeLoad}
          className="absolute inset-0 block size-full border-0"
        />
      ) : (
        poster
      )}
    </div>
  );
}
