import type { ReactNode } from "react";

import { PRO_GATE_ENABLED, PRO_NOTICE } from "@/lib/pro";

/**
 * [pro] The «extra» behind the Pro switch (lib/pro.ts). Off: the children,
 * with no wrapper (the HTML is byte for byte the same as without it). On:
 * the children are not rendered, and a short notice goes in their place (a
 * <span>, so it fits inside a line as well as in a paragraph).
 * `enabled` overrides the switch (tests).
 */
export function ProOnly({ children, enabled = PRO_GATE_ENABLED }: { children?: ReactNode; enabled?: boolean }) {
  if (!enabled) return <>{children}</>;
  return <span className="pro-lock">{PRO_NOTICE}</span>;
}
