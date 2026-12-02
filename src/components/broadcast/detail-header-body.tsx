import type { ReactNode } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";

// The detail header (.dh) WITHOUT its back link, and without any "use client"
// import. A loading.tsx draws this one: Next 16.2 writes the <script> of a
// client chunk that a loading.tsx pulls in WITHOUT the CSP nonce (the
// /enfrentamiento skeleton loaded BackLink this way, 2-dic-2026). The page
// itself uses DetailHeader, which passes the BackLink in `back`.
// src/app/loading-csp.test.ts keeps every loading.tsx away from "use client".
export function DetailHeaderBody({
  back,
  kicker,
  meta,
  title,
  sub,
}: {
  /** The already drawn back link (DetailHeader's BackLink), or nothing. */
  back?: ReactNode;
  kicker?: ReactNode;
  meta?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div className="wrap dh">
      {back ?? null}
      {kicker ? <Rotulo title={kicker} meta={meta} as="p" /> : null}
      <h1 className="dh__h" id="h1">
        {title}
      </h1>
      {sub ? <p className="dh__sub">{sub}</p> : null}
    </div>
  );
}
