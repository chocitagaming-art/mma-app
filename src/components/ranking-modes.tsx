"use client";

import { useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import { ListHeader } from "@/components/broadcast/list-header";
import { RankingJumpBar } from "@/components/ranking-jump-bar";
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
// The choice is kept for the tab's session (sessionStorage): a visitor reading
// the Meta who opens a fighter and comes Back finds the Meta, where they were.
// The server always renders the journalists' (the default; the server
// snapshot below), so a page that loads with the Meta remembered switches
// right after hydrating, without a hydration mismatch.

export type RankingModeKey = "media" | "meta";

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

export const RANKING_MODE_KEY = "clasificacion:ranking";

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readMode(): string | null {
  try {
    return window.sessionStorage.getItem(RANKING_MODE_KEY);
  } catch {
    return null;
  }
}

function writeMode(key: RankingModeKey): void {
  try {
    window.sessionStorage.setItem(RANKING_MODE_KEY, key);
  } catch {
    // Private mode without storage: the switch still works, it just is not remembered.
  }
  for (const listener of listeners) listener();
}

export function RankingModes({ views }: { views: RankingModeView[] }) {
  const stored = useSyncExternalStore(subscribe, readMode, () => null);
  const active = Math.max(
    0,
    views.findIndex((view) => view.key === stored),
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
