import type { ReactNode } from "react";

import { Rotulo } from "@/components/broadcast/rotulo";

// The head of the empty /enfrentamiento (enf-3), with the page's one h1. The
// page and its loading.tsx draw this same one; no "use client" here, so the
// skeleton stays out of the CSP trouble (src/app/loading-csp.test.ts).
export function EmptyMatchupHead({ count }: { count: ReactNode }) {
  return (
    <div className="wrap cara__head dh">
      <Rotulo
        title="Cara a cara"
        meta={
          count ? (
            <>
              <b>{count}</b> · cualquier pareja, de cualquier época
            </>
          ) : (
            "Cualquier pareja, de cualquier época"
          )
        }
        as="p"
      />
      <h1 className="dh__h" id="h1">
        Pon a dos luchadores frente a frente
      </h1>
      <p className="dh__sub">
        Récords, físico, golpeo y grappling al instante; después, la predicción del modelo y su porqué. Empieza por una
        esquina o prueba con un combate de verdad.
      </p>
    </div>
  );
}

/** The picker's small heading while there is no pair: the h1 is the one below. */
export function PickHead() {
  return <Rotulo title="Arma tu enfrentamiento" meta="Fija las dos esquinas y el cara a cara sale al instante" id="pick-t" />;
}
