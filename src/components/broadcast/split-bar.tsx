import type { CSSProperties, ReactNode } from "react";

// The red/blue % bar (retransmision.css `.pred__bar`): red left, blue right,
// adding up to 100. ONE piece for every bar of the site: the odds («Favorito
// de las casas», CasasPred) and the model («Predicción del modelo»). Until
// 29-nov it was written twice (fight-face-off.tsx and
// market-model-comparison.tsx), each with its own rounding and aria-label.

/** Red's share, 0-1, as the two whole percentages the bar draws. */
export function splitPercents(red: number): { red: number; blue: number } {
  const r = Math.round(Math.min(1, Math.max(0, red)) * 100);
  return { red: r, blue: 100 - r };
}

export function SplitBar({
  red,
  label,
}: {
  /** Red's share, 0-1. */
  red: number;
  /** The bar's accessible name from the two percentages. */
  label: (redPct: number, bluePct: number) => string;
}) {
  const pct = splitPercents(red);
  return (
    <div className="pred__bar" role="img" aria-label={label(pct.red, pct.blue)}>
      <span className="pred__r" style={{ "--w": `${pct.red}%` } as CSSProperties}>
        <b>{pct.red} %</b>
      </span>
      <span className="pred__b" style={{ "--w": `${pct.blue}%` } as CSSProperties}>
        <b>{pct.blue} %</b>
      </span>
    </div>
  );
}

export const CASAS_NOTE = "Probabilidad de las cuotas, sin el margen de la casa. Es el mercado, no el modelo.";

/**
 * «Favorito de las casas» (plan rule `rotulo-casas`): the odds without the
 * bookmaker's margin. Every % bar that comes from the odds is this one.
 */
export function CasasPred({
  redImplied,
  redName,
  blueName,
  aside,
  note = true,
}: {
  redImplied: number;
  redName: string;
  blueName: string;
  /** The small label on the right («sin margen», the division…). */
  aside?: ReactNode;
  note?: boolean;
}) {
  return (
    <div className="pred">
      <div className="pred__h">
        <span className="lbl">Favorito de las casas</span>
        {aside ? <span className="lbl">{aside}</span> : null}
      </div>
      <SplitBar
        red={redImplied}
        label={(r, b) => `Las casas de apuestas dan a ${redName} un ${r} % y a ${blueName} un ${b} %`}
      />
      {note ? <p className="pred__nota">{CASAS_NOTE}</p> : null}
    </div>
  );
}
