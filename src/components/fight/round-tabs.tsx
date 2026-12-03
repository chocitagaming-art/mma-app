"use client";

import { useState, type CSSProperties, type ReactNode } from "react";

// h-8, option B: on the phone one round at a time, chosen with buttons; on a
// wide screen (≥ 900 px, retransmision.css «Fight page h-8») every round side
// by side and the buttons hidden. The panels are rendered on the server.
//
// 🪤 Nothing here reads the route or the width: the first paint is the same on
// the server and in the browser (the selected round comes from the props), so
// it cannot clash with the HTML the service worker serves. Toggle buttons
// (aria-pressed) and not a WAI-ARIA tablist on purpose: on a wide screen the
// buttons are hidden and every panel shows, and a «tabpanel» without its tab
// would be a lie.
export function RoundTabs({
  tabs,
  initial,
  columns,
  idPrefix,
  children,
}: {
  tabs: { label: string; sub: string | null }[];
  initial: number;
  columns: number;
  idPrefix: string;
  children: ReactNode[];
}) {
  const [selected, setSelected] = useState(initial);
  const multiple = tabs.length > 1;
  return (
    <div className="rbr">
      {multiple ? (
        <div className="rbr__tabs" role="group" aria-label="Elige el asalto">
          {tabs.map((tab, i) => (
            <button
              key={tab.label}
              type="button"
              aria-pressed={i === selected}
              aria-controls={`${idPrefix}-${i}`}
              onClick={() => setSelected(i)}
            >
              {tab.label}
              {tab.sub ? <small>{tab.sub}</small> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="rbr__grid" style={{ "--cols": columns } as CSSProperties}>
        {children.map((panel, i) => (
          // 🪤 data-off and not `hidden`: Tailwind's preflight hides [hidden]
          // with !important in its base layer, which no rule can undo on the
          // wide screen. The phone hides [data-off] (retransmision.css), and
          // display:none takes it out of the accessibility tree too.
          <div
            key={tabs[i]?.label ?? i}
            id={`${idPrefix}-${i}`}
            className="rbr__panel"
            data-off={multiple && i !== selected ? "" : undefined}
          >
            {panel}
          </div>
        ))}
      </div>
    </div>
  );
}
