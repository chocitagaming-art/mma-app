"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import { nextTabIndex } from "@/lib/tabs-keyboard";

export type P4PTabPanel = {
  /** Sufijo de los ids: `p4p-tab-<key>` / `p4p-panel-<key>`. */
  key: string;
  label: string;
  /** This tab's headline, written from its data on the SERVER (null: none). */
  headline: ReactNode;
  /** The rows, already rendered on the SERVER: here they are only shown or hidden. */
  content: ReactNode;
};

// «Masculino» / «Femenino» tabs of the home's pound for pound (final/v2/
// portada.html §7). Both lists arrive rendered from the server as `content`
// (Next's interleaving pattern: node_modules/next/dist/docs/01-app/
// 01-getting-started/05-server-and-client-components.md), so this island only
// keeps which tab is active, and swaps the headline above them.
//
// 🪤 Local state, no `?p4p=` in the URL: `useSearchParams` would force a
// <Suspense> around the home and lose its static render.
//
// The ink under the active tab slides with `transform` only (DESIGN §13): the
// tabs are equal columns, so it is 1/n wide and moves by whole widths, with no
// measuring. Keys: WAI-ARIA «tabs with automatic activation», in
// src/lib/tabs-keyboard.ts.
export function P4PTabs({
  label,
  panels,
  lede,
}: {
  label: string;
  panels: P4PTabPanel[];
  /** Static text under the headline (where the lists come from). */
  lede?: ReactNode;
}) {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = nextTabIndex(active, event.key, panels.length);
    if (next === null) {
      return;
    }
    event.preventDefault();
    setActive(next);
    tabRefs.current[next]?.focus();
  }

  const inkStyle = { "--p4p-i": active, "--p4p-n": panels.length } as CSSProperties;

  return (
    <>
      <P4PHeadline headline={panels[active]?.headline} lede={lede} />
      <div role="tablist" aria-label={label} className="p4tabs" style={inkStyle}>
        <span className="p4tabs__ink" aria-hidden="true" />
        {panels.map((panel, index) => {
          const selected = index === active;
          return (
            <button
              key={panel.key}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`p4p-tab-${panel.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`p4p-panel-${panel.key}`}
              // Roving tabindex: only the active tab is in the Tab order; the
              // arrows move between tabs.
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(index)}
              onKeyDown={onKeyDown}
            >
              {panel.label}
            </button>
          );
        })}
      </div>

      {panels.map((panel, index) => (
        <div
          key={panel.key}
          id={`p4p-panel-${panel.key}`}
          role="tabpanel"
          aria-labelledby={`p4p-tab-${panel.key}`}
          hidden={index !== active}
        >
          {panel.content}
        </div>
      ))}
    </>
  );
}

/** The headline of the tab on screen; polite, so a switch is read out. */
export function P4PHeadline({ headline, lede }: { headline: ReactNode; lede?: ReactNode }) {
  if (!headline && !lede) {
    return null;
  }
  return (
    <p className="titular titular--b" data-titular-p4p="" aria-live="polite">
      {headline}
      {lede ? <small>{lede}</small> : null}
    </p>
  );
}
