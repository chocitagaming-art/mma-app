import type { CSSProperties, ReactNode } from "react";

import { mirrorBars, type MirrorRow } from "@/lib/tale-tape";

// Mirrored rows (.mir, retransmision.css §20): one bar per corner, red on the
// left and blue on the right. Who takes the figure gets the full bar and the
// figure in ink; the other one a bar in proportion and the figure in ink-2.
// It replaces the two «tale of the tape» row lists (TaleRow / TaleStatRow) that
// /fights and /enfrentamiento drew under their face-offs.
export function MirrorTable({
  rows,
  redName,
  blueName,
  column,
  label,
}: {
  rows: MirrorRow[];
  /** The corners' names; a node so a «Gana» plate can ride along (event figures). */
  redName: ReactNode;
  blueName: ReactNode;
  /** Header of the middle column («Dato», «Por pelea», «Percentil»). */
  column: ReactNode;
  label: string;
}) {
  return (
    <div className="mir" role="table" aria-label={label}>
      <div className="mir__h" role="row">
        <span className="l" role="columnheader">
          {redName}
        </span>
        <span className="c" role="columnheader">
          {column}
        </span>
        <span className="r" role="columnheader">
          {blueName}
        </span>
      </div>
      {rows.map((row) => {
        const bars = mirrorBars(row.redNum, row.blueNum);
        const redAdv = bars.adv === "red" || bars.adv === "both";
        const blueAdv = bars.adv === "blue" || bars.adv === "both";
        return (
          <div className="mir__r" role="row" key={row.key}>
            <span
              className={redAdv ? "mir__bar l adv" : "mir__bar l"}
              style={{ "--w": bars.red } as CSSProperties}
              aria-hidden="true"
            >
              <i />
            </span>
            <span className={bars.adv === "red" ? "mir__v l adv" : "mir__v l"} role="cell">
              {row.red}
              {row.redSub ? <small>{row.redSub}</small> : null}
            </span>
            <span className="mir__k" role="rowheader">
              {row.label}
            </span>
            <span className={bars.adv === "blue" ? "mir__v r adv" : "mir__v r"} role="cell">
              {row.blue}
              {row.blueSub ? <small>{row.blueSub}</small> : null}
            </span>
            <span
              className={blueAdv ? "mir__bar r adv" : "mir__bar r"}
              style={{ "--w": bars.blue } as CSSProperties}
              aria-hidden="true"
            >
              <i />
            </span>
          </div>
        );
      })}
    </div>
  );
}
