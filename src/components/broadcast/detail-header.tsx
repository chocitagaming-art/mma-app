import Link from "next/link";
import type { ReactNode } from "react";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";

// Detail header (.dh): evento, pelea, enfrentamiento, ¿Hay UFC hoy?. Always in this
// order: back link · TV heading with meta · h1 · subtitle (all optional but the h1).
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
    <div className="wrap dh">
      {back ? (
        <Link className="back" href={back.href}>
          <ArrowIcon />
          {back.label}
        </Link>
      ) : null}
      {kicker ? <Rotulo title={kicker} meta={meta} as="p" /> : null}
      <h1 className="dh__h" id="h1">
        {title}
      </h1>
      {sub ? <p className="dh__sub">{sub}</p> : null}
    </div>
  );
}
