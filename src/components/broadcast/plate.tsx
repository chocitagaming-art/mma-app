import type { ReactNode } from "react";

// «Placa»: a lower-third piece of the Retransmisión system (retransmision.css §4).
// The red one (tally) only means red corner, live or result (DESIGN rule 3).
export type PlateVariant = "tally" | "blue" | "gold" | "dim" | "line";

export function Plate({ variant, children }: { variant?: PlateVariant; children: ReactNode }) {
  return <span className={variant ? `plate plate--${variant}` : "plate"}>{children}</span>;
}
