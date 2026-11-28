"use client";

import Link from "next/link";
import { useEffect } from "react";

import { BroadcastLink } from "@/components/broadcast/broadcast-link";
import { RetryIcon, StatusScreen } from "@/components/broadcast/status-screen";

// Global error boundary: every route reads Neon live on each request, so a DB
// failure (or any render exception) would land on Next's default error screen.
// This replaces it with the brand's one, recoverable with reset(). It must be a
// Client Component and receives { error, reset } (App Router convention).
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Leaves a trace in the console; the natural hook for monitoring (Sentry) later.
    console.error(error);
  }, [error]);

  return (
    <StatusScreen
      kind="error"
      title="La transmisión se cortó"
      lead="No pudimos cargar los datos en este momento. Suele ser temporal, normalmente un hipo de la base de datos. Reintenta en unos segundos."
      bug="Corte de emisión"
      big={
        <>
          <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
            <path d="M3 12h5l2-5 4 10 2-5h5" />
          </svg>
          <small>Sin datos</small>
        </>
      }
      caption="Volvemos en unos segundos"
      label="Error: la transmisión se cortó"
    >
      <div className="est__act">
        <button className="btn btn--go" type="button" onClick={reset}>
          <RetryIcon />
          Reintentar
        </button>
        <BroadcastLink href="/" variant="line">
          Volver al inicio
        </BroadcastLink>
      </div>
      {/* Next only gives a digest for server errors: it is what lets us find it in the logs. */}
      {error.digest ? (
        <p className="digest">
          Si se repite, cuéntalo en <Link href="/contacto">Contacto</Link> con este código:{" "}
          <code>{error.digest}</code>
        </p>
      ) : null}
    </StatusScreen>
  );
}
