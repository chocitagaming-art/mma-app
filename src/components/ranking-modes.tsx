"use client";

import { useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import { ListHeader } from "@/components/broadcast/list-header";
import { RankingJumpBar } from "@/components/ranking-jump-bar";
import { parseRankingMode, RANKING_MODE_COOKIE, type RankingModeKey } from "@/lib/ranking-mode";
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

export type { RankingModeKey } from "@/lib/ranking-mode";

export type RankingModeView = {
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

/** Tests only: forget the click kept in memory (a new page load). */
export function forgetRankingModeForTests(): void {
  chosen = null;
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

  function select(index: number) {
    const next = views[index];
    if (next) writeMode(next.key);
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
          </>
        }
      />

      {/* Its own instance per ranking: the cards it watches are other elements.
          🪤 Keys distinct from the panel's: they are siblings, and two equal
          keys left the journalists' bar mounted next to the Meta's. */}
      <RankingJumpBar key={`bar-${view.key}`} jumps={view.jumps} />

      <div key={`panel-${view.key}`} id={`clasif-panel-${view.key}`} role="tabpanel" aria-labelledby={`clasif-tab-${view.key}`}>
        {view.body}
      </div>
    </div>
  );
}
