import {
  DWELL_MS,
  HALF,
  PRIORITY,
  decideTurn,
  fitsMinimum,
  timerAction,
  type TimerAction,
  type Turn,
  type TurnOwner,
  type TurnState,
} from "@/lib/playback-turn";

// The browser half of the turn manager, WITHOUT React and without touching
// `window` directly: it gets its browser as an argument (TurnEnvironment).
// playback-turn-provider.tsx passes the real one; turn-controller.test.ts a
// fake one, because the project's vitest runs without a DOM.
//
// It only turns browser events into the state that lib/playback-turn.ts
// decides on, and applies the decision (mount / unmount). Ported from the
// mockup's page half (maqueta-shorts/escena.js, "The page"):
//   · one IntersectionObserver for every player, with the sticky header band
//     taken off the top (rootMargin), re-created when the header resizes;
//   · a player that goes above half visible is re-evaluated DWELL_MS later
//     (only the ones registered with autoStart may start on their own: UFC
//     TV and the event's broadcast; the hero short never does);
//   · hidden tab / pagehide → the automatic player is unmounted and comes
//     back on its own; the visitor's stays (DECISIONS.md, 30-sep-2026);
//   · prefers-reduced-motion → decideTurn never starts anything on its own;
//   · the keyboard focus inside a player's box (its poster) → that one does
//     not start on its own until the focus leaves (focusChanged): mounting
//     would remove the focused poster and drop the focus on <body>;
//   · one at a time for what the visitor starts too: a start takes the turn
//     from whoever had it. When the videos modal opens and takes it from the
//     VISITOR's own player (a short, UFC TV they touched), that one is
//     "parked": back to its poster, and it does not start again on its own
//     when the modal closes — only when the visitor starts it. What had
//     started on its own may come back, as before (the owner's decision,
//     18-oct-2026, about the modal). Any other start of the visitor (the
//     hero short over their UFC TV) parks nothing: as before R10;
//   · a player registered with yieldsToAuto (the old hero short; none since
//     s22 tanda 5) scrolled out of view
//     makes way for an automatic player that may start (the owner, 21-oct-
//     2026; the rule is decideTurn's). So that the visitor's tap is never
//     undone where it was made, the state carries when each mount started,
//     the players more than half in view at a tap, and the last time each
//     player moved further out of view (to half or less, or out altogether:
//     the observer's 0). And whether the full screen element is inside a
//     box: nothing makes way in full screen, and its end re-observes
//     (fullscreenChanged). apply() tells the hero first (onYield), in the
//     same task: its poster goes back to the short it cut, in the same
//     render as the swap. If the focus was inside the short's iframe it goes
//     to the new holder's box (moveFocusTo, no scroll), which a focus does
//     not hold back: the box stays when it mounts;
//   · "touched": a tap INSIDE a player's iframe blurs the window and leaves
//     that iframe as document.activeElement. That makes it the visitor's, and
//     the hero's timer leaves it alone. As a net, every decision and every
//     tap on the page first look where the focus is (noticeTouch). Nothing is
//     sent to YouTube: no postMessage, no iframe_api, no enablejsapi.
//
// "Mounted" is state here; the React slot renders the <iframe> only while its
// view says so, and re-creates it when mountCount changes.

export type IntersectionEntryLike = {
  target: Element;
  isIntersecting: boolean;
  intersectionRatio: number;
  intersectionRect: { width: number; height: number };
};

export type ObserverLike = {
  observe(el: Element): void;
  unobserve(el: Element): void;
  disconnect(): void;
};

export type TurnEnvironment = {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  createIntersectionObserver(
    cb: (entries: IntersectionEntryLike[]) => void,
    options: { rootMargin: string; threshold: number[] },
  ): ObserverLike;
  // Called when any player box changes size (eligibility may change).
  createResizeObserver(cb: () => void): ObserverLike;
  isPageVisible(): boolean;
  prefersReducedMotion(): boolean;
  headerHeight(): number;
  activeElement(): unknown;
  // document.fullscreenElement (an <iframe> when a player inside it went full
  // screen), or null.
  fullscreenElement(): unknown;
  // Sends the keyboard focus to a player's box, without scrolling the page.
  moveFocusTo(el: Element): void;
};

export type PlayerRegistration = {
  id: string;
  // Defaults to PRIORITY[id] (lib/playback-turn.ts), or 0.
  priority?: number;
  element: Element;
  // May it start ON ITS OWN when it is seen (UFC TV, the event's broadcast)?
  // Defaults to false: a player that does not ask only plays when the
  // visitor starts it (the hero short).
  autoStart?: boolean;
  // Called synchronously on every mount: the hero picks its short here.
  onMount?: (owner: TurnOwner) => void;
  // The visitor's player that makes way for an automatic one once half or
  // less of it is in view: the hero short, and nothing else (the owner,
  // 21-oct-2026). Defaults to false: what the visitor chose stays.
  yieldsToAuto?: boolean;
  // Called synchronously when it does, just before it is unmounted and the
  // automatic one mounted (the same commit): the hero's poster goes back to
  // the short it cut, not the next one.
  onYield?: () => void;
  // The name of the blocker the player itself puts up (the videos modal is
  // one: it covers the page, so it blocks the automatic players while it is
  // open). Such a player sits ABOVE the page, and so above whatever else
  // blocks it (the modal covers the open mobile menu too): userStart never
  // refuses it as "blocked". And its start parks the visitor's player.
  ownBlocker?: string;
};

export type PlayerView = {
  mounted: boolean;
  owner: TurnOwner | null;
  // Grows on every mount: key the <iframe> on it so each mount is a new one.
  mountCount: number;
  touched: boolean;
};

// What a visitor's tap on the poster got. "too-small": under MIN_PLAYER_PX
// there is no legal inline player, so the poster's link opens YouTube
// instead. Nothing is mounted unless "started".
export type StartResult = "started" | "too-small" | "blocked" | "unknown";

export type BlockerOptions = {
  // The visitor's player goes too, parked (addBlocker).
  parksVisitor?: boolean;
  // It can give way to the visitor's start of another player: called in that
  // same tap, it closes what blocks (/en-vivo's shorts monitor). Without it
  // (the mobile menu, the videos modal) that start is "blocked".
  giveWay?: () => void;
};

export const IDLE_VIEW: PlayerView = Object.freeze({
  mounted: false,
  owner: null,
  mountCount: 0,
  touched: false,
});

// Around half, so the observer reports every crossing of "more than half".
const THRESHOLDS = [0, HALF, 0.51, 1];

type Entry = {
  id: string;
  priority: number;
  autoStart: boolean;
  element: Element;
  onMount?: (owner: TurnOwner) => void;
  yieldsToAuto: boolean;
  onYield?: () => void;
  ownBlocker: string | null;
  // The visitor's player that the videos modal took away: no automatic start
  // any more, until the visitor starts it again.
  parked: boolean;
  iframe: unknown;
  ratio: number;
  area: number;
  aboveSince: number | null;
  // When it last moved further out of view (from more than half visible to
  // half or less, or out of the view altogether), and when its current mount
  // started (null while it is a poster).
  leftAt: number | null;
  startedAt: number | null;
  // The other players more than half in view when the visitor started it.
  inViewAtStart: string[];
  touched: boolean;
  mounted: boolean;
  owner: TurnOwner | null;
  mountCount: number;
  view: PlayerView;
};

export type TurnController = ReturnType<typeof createTurnController>;

export function createTurnController(env: TurnEnvironment) {
  const players = new Map<string, Entry>();
  const byElement = new Map<Element, Entry>();
  // Each blocker's name and how it gives way, if it can.
  const blockers = new Map<string, (() => void) | undefined>();
  // How to stop each player that is playing OUTSIDE the turn (addOutsider).
  const outsiders = new Set<() => void>();
  const listeners = new Set<() => void>();
  const timers = new Set<unknown>();
  let current: Turn | null = null;
  let started = false;
  let pageVisible = true;
  let io: ObserverLike | null = null;
  let ro: ObserverLike | null = null;

  function later(fn: () => void, ms: number) {
    const handle = env.setTimeout(() => {
      timers.delete(handle);
      fn();
    }, ms);
    timers.add(handle);
  }

  function viewOf(p: Entry): PlayerView {
    const v = p.view;
    if (
      v.mounted === p.mounted &&
      v.owner === p.owner &&
      v.mountCount === p.mountCount &&
      v.touched === p.touched
    ) {
      return v;
    }
    return {
      mounted: p.mounted,
      owner: p.owner,
      mountCount: p.mountCount,
      touched: p.touched,
    };
  }

  // New view objects only for what changed, then ONE notification: React
  // renders the unmount of one player and the mount of the next in the same
  // commit, so the browser never paints two.
  function commit() {
    let changed = false;
    for (const p of players.values()) {
      const next = viewOf(p);
      if (next !== p.view) {
        p.view = next;
        changed = true;
      }
    }
    if (changed) {
      for (const fn of listeners) fn();
    }
  }

  function eligible(p: Entry): boolean {
    return fitsMinimum(p.element.getBoundingClientRect());
  }

  // Is the keyboard focus inside this player's box (its poster)? The box
  // itself does not count: it stays when the iframe replaces the poster, so a
  // mount drops nothing (moveFocusTo leaves the focus there).
  function holdsFocus(p: Entry): boolean {
    const active = env.activeElement();
    return active != null && active !== p.element && p.element.contains(active as Node);
  }

  // Is the page's full screen element inside this player's box?
  function inFullscreen(p: Entry): boolean {
    const element = env.fullscreenElement();
    return element != null && p.element.contains(element as Node);
  }

  function snapshot(): TurnState {
    return {
      now: env.now(),
      pageVisible,
      blocked: blockers.size > 0,
      reducedMotion: env.prefersReducedMotion(),
      current,
      players: [...players.values()].map((p) => ({
        id: p.id,
        priority: p.priority,
        // A parked player is, for decideTurn, one that does not start on its own.
        autoStart: p.autoStart && !p.parked,
        ratio: p.ratio,
        area: p.area,
        aboveSince: p.aboveSince,
        eligible: eligible(p),
        focused: holdsFocus(p),
        yieldsToAuto: p.yieldsToAuto,
        startedAt: p.startedAt,
        leftAt: p.leftAt,
        inViewAtStart: p.inViewAtStart,
        fullscreen: inFullscreen(p),
      })),
    };
  }

  function mount(p: Entry, owner: TurnOwner) {
    p.mounted = true;
    p.owner = owner;
    p.mountCount += 1;
    p.touched = false;
    p.startedAt = env.now();
    p.inViewAtStart =
      owner === "user" ? [...players.values()].filter((q) => q !== p && q.ratio > HALF).map((q) => q.id) : [];
    p.onMount?.(owner);
  }

  function unmount(p: Entry) {
    p.mounted = false;
    p.owner = null;
    p.touched = false;
    p.iframe = null;
    p.startedAt = null;
    p.inViewAtStart = [];
  }

  // Unmount the old one and mount the new one in the same task.
  function apply(next: Turn | null) {
    if (current && next && current.id === next.id) {
      current = next;
      const p = players.get(next.id);
      if (p) p.owner = next.owner;
      return;
    }
    const holder = current ? players.get(current.id) : undefined;
    // The visitor's player, still big enough, handed to an automatic one:
    // decideTurn does that only when the hero short makes way out of view.
    const madeWay =
      holder != null && current?.owner === "user" && next?.owner === "auto" && holder.yieldsToAuto && eligible(holder);
    // Its iframe is about to go: with the focus inside, it would drop on <body>.
    const hadFocus = madeWay && holder.iframe != null && env.activeElement() === holder.iframe;
    if (holder) {
      if (madeWay) holder.onYield?.();
      unmount(holder);
    }
    current = null;
    const p = next ? players.get(next.id) : undefined;
    if (next && p) {
      mount(p, next.owner);
      current = next;
      // Where the visitor scrolled to. Its box, not its iframe: a focused
      // iframe would read as «touched» and make the automatic player theirs.
      if (hadFocus) env.moveFocusTo(p.element);
    }
  }

  // Is the focus inside the holder's iframe? Then the visitor touched it
  // (sound, pause, full screen, PiP): from now on it is theirs, and the
  // hero's timer leaves it as they left it. Returns whether it changed.
  //
  // The window blur is the usual sign (windowBlurred), but WebKit fires it
  // only when a frame of the page had the focus before
  // (FocusController::setFocusedFrame): a first tap inside the iframe may
  // move the focus there with no blur at all. So every decision that could
  // take the holder away, and every tap on the page (pagePointerDown), look
  // here first.
  function noticeTouch(): boolean {
    const p = current ? players.get(current.id) : undefined;
    if (!p || p.touched || !p.iframe || env.activeElement() !== p.iframe) return false;
    p.touched = true;
    p.owner = "user";
    current = { id: p.id, owner: "user" };
    return true;
  }

  function evaluate() {
    if (!started) return;
    noticeTouch();
    apply(decideTurn(snapshot()));
    commit();
  }

  function onIntersect(entries: IntersectionEntryLike[]) {
    for (const e of entries) {
      const p = byElement.get(e.target);
      if (!p) continue;
      const before = p.ratio;
      p.ratio = e.isIntersecting ? e.intersectionRatio : 0;
      p.area = e.isIntersecting ? e.intersectionRect.width * e.intersectionRect.height : 0;
      if (p.ratio > HALF) {
        if (p.aboveSince == null) {
          p.aboveSince = env.now();
          later(evaluate, DWELL_MS + 20);
        }
      } else {
        // Further out of view: to half or less, or out of it altogether (the
        // threshold 0). The second one is how a short started already half
        // away moves on (21-oct-2026's review).
        if (p.aboveSince != null || (p.ratio === 0 && before > 0)) p.leftAt = env.now();
        p.aboveSince = null;
      }
    }
    evaluate();
  }

  function observe() {
    if (!started) return;
    const headerPx = Math.max(0, Math.round(env.headerHeight()));
    io?.disconnect();
    io = env.createIntersectionObserver(onIntersect, {
      rootMargin: `-${headerPx}px 0px 0px 0px`,
      threshold: THRESHOLDS,
    });
    for (const p of players.values()) io.observe(p.element);
  }

  // What the visitor starts is theirs, but only in a legal player: the 200x200
  // minimum holds for a tap too. Nothing else is waited for: the hero short's
  // ▶ is the only way to watch it. A refused start leaves the current holder
  // alone.
  //
  // Under a blocker (the open menu) nothing starts, except a player that
  // puts up its own (ownBlocker: the videos modal). That one is above every
  // blocker, its own and the menu's: under the open menu its start used to be
  // refused, and the modal's «Ver en YouTube» did nothing (QA of R10).
  //
  // Nor one that can give way (giveWay: /en-vivo's shorts monitor). The
  // visitor's explicit tap wins: the player mounts in that same tap (its
  // gesture is what lets it start), and the monitor closes with the short it
  // had. It used to be "blocked", and the broadcast's ▶ did nothing, with the
  // monitor maybe scrolled out of view (review of c-t6, 14-dic-2026).
  function userStart(id: string): StartResult {
    const p = players.get(id);
    if (!p) return "unknown";
    const inFront = p.ownBlocker == null ? [...blockers.values()] : [];
    if (inFront.some((giveWay) => !giveWay)) return "blocked";
    if (!fitsMinimum(p.element.getBoundingClientRect())) return "too-small";
    // A tap inside the holder's iframe just before this start made it theirs.
    noticeTouch();
    const holder = current ? players.get(current.id) : undefined;
    if (holder) {
      // The visitor's player, taken by the videos modal: parked.
      if (holder !== p && current?.owner === "user" && p.ownBlocker != null) holder.parked = true;
      unmount(holder);
    }
    current = null;
    p.parked = false;
    mount(p, "user");
    current = { id: p.id, owner: "user" };
    commit();
    for (const giveWay of inFront) giveWay?.();
    return "started";
  }

  return {
    register(reg: PlayerRegistration): () => void {
      const p: Entry = {
        id: reg.id,
        priority: reg.priority ?? PRIORITY[reg.id] ?? 0,
        autoStart: reg.autoStart ?? false,
        element: reg.element,
        onMount: reg.onMount,
        yieldsToAuto: reg.yieldsToAuto ?? false,
        onYield: reg.onYield,
        ownBlocker: reg.ownBlocker ?? null,
        parked: false,
        iframe: null,
        ratio: 0,
        area: 0,
        aboveSince: null,
        leftAt: null,
        startedAt: null,
        inViewAtStart: [],
        touched: false,
        mounted: false,
        owner: null,
        mountCount: 0,
        view: IDLE_VIEW,
      };
      players.set(p.id, p);
      byElement.set(p.element, p);
      if (started) {
        io?.observe(p.element);
        ro?.observe(p.element);
        evaluate();
      }
      return () => {
        if (players.get(p.id) !== p) return;
        if (current?.id === p.id) {
          unmount(p);
          current = null;
        }
        io?.unobserve(p.element);
        ro?.unobserve(p.element);
        players.delete(p.id);
        byElement.delete(p.element);
        evaluate();
        commit();
      };
    },

    // Creates the observers and starts deciding. Safe to call again after
    // stop() (React StrictMode runs effects twice in development).
    start() {
      if (started) return;
      started = true;
      pageVisible = env.isPageVisible();
      observe();
      ro = env.createResizeObserver(() => evaluate());
      for (const p of players.values()) ro.observe(p.element);
      evaluate();
    },

    stop() {
      started = false;
      io?.disconnect();
      ro?.disconnect();
      io = null;
      ro = null;
      for (const handle of timers) env.clearTimeout(handle);
      timers.clear();
    },

    evaluate,

    headerResized() {
      observe();
    },

    setIframe(id: string, iframe: unknown) {
      const p = players.get(id);
      if (p) p.iframe = iframe;
    },

    userStart,

    // The hero short's timer of `id` fired (duration + 2.5 s after the
    // iframe's load). "stay" (touched: theirs) or "release" (back to its
    // poster; the turn is free, so an automatic player in view may start).
    // null when that player no longer holds the turn.
    timerFired(id: string): TimerAction | null {
      const p = players.get(id);
      if (!p || !current || current.id !== id) return null;
      if (noticeTouch()) commit();
      const action = timerAction(p.touched);
      if (action === "stay") return action;
      unmount(p);
      current = null;
      evaluate();
      commit();
      return action;
    },

    // `parksVisitor` (review of c-t6, Codex 9-dic: /en-vivo's shorts monitor
    // hangs over the broadcast): the visitor's player goes too, parked as
    // the videos modal parks it (no automatic start until the visitor starts
    // it again). Never the blocker's own player (ownBlocker === name). A tap
    // inside the holder's iframe just before (WebKit: no blur) counts first.
    // And what plays outside the turn (addOutsider) stops.
    addBlocker(name: string, options: BlockerOptions = {}) {
      blockers.set(name, options.giveWay);
      if (options.parksVisitor) {
        for (const stop of [...outsiders]) stop();
        noticeTouch();
        const holder = current ? players.get(current.id) : undefined;
        if (holder && current?.owner === "user" && holder.ownBlocker !== name) {
          holder.parked = true;
          unmount(holder);
          current = null;
        }
      }
      evaluate();
      // evaluate() commits only once started; the unmount above must show anyway.
      commit();
    },

    removeBlocker(name: string) {
      blockers.delete(name);
      evaluate();
    },

    // A player that plays in place OUTSIDE the turn (/en-vivo's face-off and
    // weigh-in: youtube-facade.tsx), for as long as it plays: a blocker that
    // parks the visitor's player stops it. The turn's players and it do not
    // see each other (BACKLOG, task 8).
    addOutsider(stop: () => void): () => void {
      outsiders.add(stop);
      return () => {
        outsiders.delete(stop);
      };
    },

    // The visitor started one of those: what can give way does (the shorts
    // monitor closes, with its short), as in userStart.
    outsiderStarts() {
      for (const giveWay of [...blockers.values()]) giveWay?.();
    },

    // Hidden: the automatic player goes (decideTurn), the visitor's stays.
    setPageVisible(visible: boolean) {
      if (visible === pageVisible) return;
      pageVisible = visible;
      evaluate();
    },

    reducedMotionChanged() {
      evaluate();
    },

    // fullscreenchange: the hero short does not make way in full screen, so
    // its end decides again, on the page as it is NOW. Not on the last
    // ratios: WebKit puts back, on leaving, the scroll it had on entering,
    // after this event, and deciding here gave the turn away from a short
    // that was back in full view (measured on 21-oct-2026). A new observer
    // reports every player as it is, and that report decides.
    fullscreenChanged() {
      observe();
    },

    // focusin / focusout anywhere on the page: a poster that had the focus
    // may start on its own now. One task later, so the focus has settled (a
    // focusout runs before the next element gets it) and never inside
    // React's commit (a focused element that is removed may fire focusout).
    focusChanged() {
      later(evaluate, 0);
    },

    // window "blur": after this task, is the focus inside the holder's iframe?
    windowBlurred() {
      later(() => {
        if (noticeTouch()) commit();
      }, 0);
    },

    // A tap or click anywhere on the page, in the capture phase: it runs
    // BEFORE the focus leaves the iframe, so a player the visitor touched
    // with no window blur is already theirs when this tap opens the menu.
    pagePointerDown() {
      if (noticeTouch()) commit();
    },

    getView(id: string): PlayerView {
      return players.get(id)?.view ?? IDLE_VIEW;
    },

    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
