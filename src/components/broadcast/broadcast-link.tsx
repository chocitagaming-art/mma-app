import Link from "next/link";
import type { ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";

// Button-looking link of the Retransmisión system: Saira Condensed, 12°
// parallelogram, arrow. One `go` (red) per screen: it is THE action.
export function BroadcastLink({
  href,
  variant,
  arrow = true,
  children,
}: {
  href: string;
  variant: "go" | "line" | "ink";
  arrow?: boolean;
  children: ReactNode;
}) {
  return (
    <Link className={`btn btn--${variant}`} href={href}>
      {children}
      {arrow ? <ArrowIcon /> : null}
    </Link>
  );
}
