"use client";

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { ListHeader } from "@/components/broadcast/list-header";
import { RankingJumpBar } from "@/components/ranking-jump-bar";
import {
  parseRankingMode,
  RANKING_MODE_COOKIE,
  rankingAnchorPrefix,
  rankingHashTarget,
  rankingModeHash,
  type RankingHashTarget,
  type RankingModeKey,
} from "@/lib/ranking-mode";
import type { DivisionJump } from "@/lib/ranking-jumps";
import { nextTabIndex } from "@/lib/tabs-keyboard";

// [dat-1] /clasificacion with two rankings (maqueta-pub/a.html, option A,
// chosen by the owner 15-dic): a «Periodistas | Meta» switch under the heading
// changes the WHOLE page: the date line, the switch's one-line explanation,
// the headline, the jump bar and every card. The Meta has no pound for pound,
// so its band and its two chips are simply not there.
//
// Both views arrive rendered from the server (Next's interleaving pattern, as
// home/p4p-tabs.tsx); this island only keeps which one is on and mounts THAT
// one. Not both with one hidden, as the mock-up did: the two would share every
// id (#peso-ligero, the lists' -l), and the jump bar and the shared links go
// by id. It only exists when there is a Meta (page.tsx): without one the page
// is the server's, exactly as before.
//
// The choice is kept in a session cookie (lib/ranking-mode.ts) and the server
// reads it (page.tsx → `initial`): a visitor who chose the Meta and reloads,
// or types /clasificacion again, gets the Meta in the HTML itself.
// 🪤 Juez de R2 (15-dic): it was kept in the tab's sessionStorage, which the
// server cannot see, so a reload painted the journalists' (pound for pound
// included) and the whole page jumped to the Meta when it hydrated.
// In this page's lifetime the last click also stays in memory: Back from a
// fighter finds the Meta even with cookies blocked, and another tab's choice
// (the cookie is the browser's, not the tab's) does not flip this one under
// the visitor's eyes.

//
// The address (owner, 15-dic): /clasificacion#meta opens the Meta and
// #meta-peso-ligero its lightweight card; with the Meta on screen, a link to
// #libra-por-libra goes back to «Periodistas» and lands there
// (lib/ranking-mode.ts, rankingHashTarget). The server never sees a hash, so
// this happens once hydrated: the page first paints the remembered ranking.
// The switch keeps the address in step (replaceState: no jump, no history).
// And in «Periodistas», a notice in the heading, under the switch, when the Meta has another #1
// (page.tsx builds it; he fears nobody presses the switch), whose «Ver» opens
// the Meta at that division.

export type { RankingModeKey } from "@/lib/ranking-mode";

/** The line at the top of a view that sends to another ranking («Ver»). */
export type RankingModeNotice = {
  body: ReactNode;
  to: RankingModeKey;
  /** The card to land on there, or null for the top. */
  anchor: string | null;
  /** «Ver»'s accessible name: it must start with «Ver» (WCAG 2.5.3). */
  label: string;
};

export type RankingModeView = {
  /** Only in «Periodistas»: the Meta's #1 news. */
  notice?: RankingModeNotice;
  key: RankingModeKey;
  /** The tab's label: «Periodistas», «Meta». */
  tab: string;
  /** The date line under the h1. */
  rotuloMeta: ReactNode;
  /** One line under the switch: what this ranking is. */
  about: ReactNode;
  headline: ReactNode;
  lede?: ReactNode;
  jumps: DivisionJump[];
  /** The bands with the cards, rendered on the server. */
  body: ReactNode;
};

const listeners = new Set<() => void>();
let chosen: RankingModeKey | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readCookie(): RankingModeKey | null {
  try {
    for (const part of document.cookie.split(";")) {
      const [name, value] = part.trim().split("=");
      if (name === RANKING_MODE_COOKIE) return parseRankingMode(value);
    }
  } catch {
    // No cookies here: the memory alone.
  }
  return null;
}

function readMode(): RankingModeKey | null {
  return chosen ?? readCookie();
}

function writeMode(key: RankingModeKey): void {
  chosen = key;
  try {
    // No expiry: a session cookie. Only /clasificacion sends it.
    document.cookie = `${RANKING_MODE_COOKIE}=${key}; path=/clasificacion; SameSite=Lax`;
  } catch {
    // Cookies blocked: the switch still works, it just is not remembered on a reload.
  }
  for (const listener of listeners) listener();
}

// The document's first mount is the page's arrival, which lands a #meta-… card
// (or not, on a reload the browser restores). A later mount is a client
// navigation, and there it depends on which one: Back or Forward (Back from a
// fighter), where the browser restores the visitor's position and nothing here
// may drag them to the card again; or a NEW link (Next's <Link>, same
// document) to /clasificacion#meta-peso-ligero, which must land: the card has
// no id «meta-peso-ligero», so Next's own hash scroll finds nothing there.
// 🪤 Codex (15-dic): with `landed` alone, every later mount was taken for a
// Back, and that link switched to the Meta but stayed at the top.
// Which one is told by the last of two events, heard by the whole document
// from when this module loads: a popstate is a Back/Forward; a click on a link
// (mouse or Enter: both «click») starts a new one. 🪤 Not the Navigation
// Timing entry: it is the document's first load, «navigate» for good.
let landed = false;
let traversed = false;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    traversed = true;
  });
  document.addEventListener(
    "click",
    (event) => {
      if (event.target instanceof Element && event.target.closest("a[href]")) traversed = false;
    },
    true,
  );
}
// The hash last acted on (or written by the switch): a «hashchange» that finds
// the address still saying it is not news. 🪤 happy-dom fires one, late, even
// for replaceState, which browsers never do; a browser never fires it twice.
let handledHash = "";

/** Tests only: forget the click kept in memory and the arrival (a new page load). */
export function forgetRankingModeForTests(): void {
  chosen = null;
  landed = false;
  traversed = false;
  handledHash = "";
}

// replaceState with the current state: it carries Next's __NA mark, so the
// router lets it through untouched (as the jump bar does).
function setHash(hash: string): void {
  try {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + hash);
    handledHash = window.location.hash;
  } catch {
    // An address that cannot change: the switch still works.
  }
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Landing = { mode: RankingModeKey; anchor: string; smooth: boolean; focus: boolean };

// The card's top under the sticky bars (its scroll-margin-top, as the jump
// bar's jumps); with `focus`, its heading takes the focus, as after a jump.
function land({ anchor, smooth, focus }: Landing): void {
  const target = document.getElementById(anchor);
  if (!target) return;
  target.scrollIntoView({ behavior: smooth && !reducedMotion() ? "smooth" : "auto", block: "start" });
  if (focus) target.querySelector<HTMLElement>("[data-jump-heading]")?.focus({ preventScroll: true });
}

export function RankingModes({
  views,
  initial = "media",
}: {
  views: RankingModeView[];
  /** The ranking the server painted: the cookie's (page.tsx). */
  initial?: RankingModeKey;
}) {
  // Hydrating, the server's choice (the HTML matches); then the memory or the
  // cookie, which on a load are that same choice, so nothing moves.
  const mode = useSyncExternalStore(subscribe, () => readMode() ?? initial, () => initial);
  const active = Math.max(
    0,
    views.findIndex((view) => view.key === mode),
  );
  const view = views[active];
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // A card to land on once its ranking is on screen (a #meta-… link, «Ver»).
  // 🪤 Declared BEFORE the effect that sets it: on the mount both run, and
  // this one must not take a card of the ranking still on screen for the
  // other's (#peso-ligero is in both).
  const pending = useRef<Landing | null>(null);
  useEffect(() => {
    const next = pending.current;
    if (!next || next.mode !== view.key) return;
    pending.current = null;
    land(next);
  }, [view.key]);

  function go(target: RankingHashTarget, how: { scroll: boolean; smooth: boolean; focus: boolean }) {
    const current = readMode() ?? initial;
    writeMode(target.mode);
    if (!target.anchor || !how.scroll) return;
    const landing = { mode: target.mode, anchor: target.anchor, smooth: how.smooth, focus: how.focus };
    if (target.mode === current) land(landing);
    else pending.current = landing;
  }
  // The latest `go` for the effect below, which runs once per set of anchors.
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });

  // Each ranking's anchors, as one string so the effect below does not rerun
  // on every render: «media:libra-por-libra,peso-ligero|meta:peso-ligero».
  const mountedRef = useRef(false);
  const anchorKey = views.map((v) => `${v.key}:${v.jumps.map((j) => j.anchor).join(",")}`).join("|");
  useEffect(() => {
    const anchors: Record<RankingModeKey, string[]> = { media: [], meta: [] };
    for (const part of anchorKey.split("|")) {
      const [key, list] = part.split(":");
      const mode = parseRankingMode(key);
      if (mode) anchors[mode] = list ? list.split(",") : [];
    }
    const apply = (scroll: boolean) => {
      handledHash = window.location.hash;
      const target = rankingHashTarget(window.location.hash, anchors, readMode() ?? initial);
      if (target) goRef.current(target, { scroll, smooth: false, focus: false });
    };
    // Only this instance's mount may land: a rerun (new anchors from a
    // refresh) finds the visitor reading and leaves them there.
    const mounting = !mountedRef.current;
    mountedRef.current = true;
    const first = !landed;
    landed = true;
    const back = traversed;
    if (mounting) traversed = false;
    // A shared link lands; a reload keeps the position the browser restores,
    // unless it is still at the top (as the jump bar). Later, a new link lands
    // and a Back does not (above, `traversed`).
    const arrival = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const fresh = (arrival?.type ?? "navigate") === "navigate";
    apply(mounting && (first ? fresh || window.scrollY < 1 : !back));
    // A hash typed later in the address bar.
    const onHash = () => {
      if (window.location.hash !== handledHash) apply(true);
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("hashchange", onHash);
      // Leaving (or rerunning): a popstate seen while here is not the next mount's.
      traversed = false;
    };
  }, [anchorKey, initial]);

  function select(index: number) {
    const next = views[index];
    if (!next) return;
    writeMode(next.key);
    setHash(rankingModeHash(next.key));
  }

  function onNotice(event: MouseEvent<HTMLAnchorElement>, notice: RankingModeNotice) {
    // A new tab, a modified click: the browser's own, untouched.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setHash(rankingModeHash(notice.to, notice.anchor));
    go({ mode: notice.to, anchor: notice.anchor }, { scroll: true, smooth: true, focus: true });
    // No card to go to: the focus to the switch, not lost with the notice.
    if (!notice.anchor) tabRefs.current[views.findIndex((v) => v.key === notice.to)]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabIndex(active, event.key, views.length);
    if (next === null) return;
    event.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  }

  const inkStyle = { "--p4p-i": active, "--p4p-n": views.length } as CSSProperties;

  return (
    <div className="clasif no-watermark" data-modo={view.key}>
      <ListHeader
        title="Clasificación"
        meta={view.rotuloMeta}
        headline={view.headline}
        lede={view.lede}
        beforeHeadline={
          <>
            <div role="tablist" aria-label="Qué ranking ver" className="p4tabs meta-sw" style={inkStyle}>
              <span className="p4tabs__ink" aria-hidden="true" />
              {views.map((item, index) => {
                const selected = index === active;
                return (
                  <button
                    key={item.key}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`clasif-tab-${item.key}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={selected ? `clasif-panel-${item.key}` : undefined}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => select(index)}
                    onKeyDown={onKeyDown}
                  >
                    {item.tab}
                  </button>
                );
              })}
            </div>
            <p className="meta-que">{view.about}</p>
            {/* 🪤 Juez de R2b (15-dic): BELOW the switch, never above it. Above,
                it pushed the switch 59 px down in «Periodistas» and let it rise
                again in «Meta», under the finger that had just pressed it. */}
            {view.notice ? (
              <aside className="meta-aviso" aria-label="Novedad en el ranking Meta">
                <p className="meta-aviso__lbl">Novedad</p>
                <p className="meta-aviso__txt">{view.notice.body}</p>
                <a
                  className="meta-aviso__ver"
                  href={rankingModeHash(view.notice.to, view.notice.anchor) || "#"}
                  aria-label={view.notice.label}
                  onClick={(event) => onNotice(event, view.notice!)}
                >
                  Ver <ArrowIcon />
                </a>
              </aside>
            ) : null}
          </>
        }
      />

      {/* Its own instance per ranking: the cards it watches are other elements.
          🪤 Keys distinct from the panel's: they are siblings, and two equal
          keys left the journalists' bar mounted next to the Meta's. */}
      {/* [dat-1] Its jumps write the ranking's own address (#meta-peso-ligero
          in the Meta: shared, it opens the Meta), and moving on leaves #meta. */}
      <RankingJumpBar
        key={`bar-${view.key}`}
        jumps={view.jumps}
        anchorPrefix={rankingAnchorPrefix(view.key)}
        restHash={rankingModeHash(view.key)}
      />

      <div key={`panel-${view.key}`} id={`clasif-panel-${view.key}`} role="tabpanel" aria-labelledby={`clasif-tab-${view.key}`}>
        {view.body}
      </div>
    </div>
  );
}
