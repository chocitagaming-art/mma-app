import type { ReactNode } from "react";

import { BackLink } from "@/components/broadcast/back-link";
import { DetailHeaderBody } from "@/components/broadcast/detail-header-body";

// Detail header (.dh): evento, pelea, enfrentamiento, ¿Hay UFC hoy?. Always in this
// order: back link · TV heading with meta · h1 · subtitle (all optional but the h1).
// ⚠️ Not from a loading.tsx: BackLink is "use client". There, DetailHeaderBody.
export function DetailHeader({
  back,
  kicker,
  meta,
  title,
  sub,
}: {
  back?: { href: string; label: string };
  kicker?: ReactNode;
  meta?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <DetailHeaderBody
      back={back ? <BackLink href={back.href} label={back.label} /> : null}
      kicker={kicker}
      meta={meta}
      title={title}
      sub={sub}
    />
  );
}
