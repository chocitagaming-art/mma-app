"use client";

import { useEffect } from "react";

// Replaces the ROOT layout when the layout itself throws (headers(),
// SiteHeader, SiteFooter...): error.tsx cannot catch that, it lives inside the
// layout. Without this file Next paints its own screen, white unless the system
// asks for dark, the one case left where the site could look light (d-9: never).
// It brings its own <html>/<body> and does not load globals.css, so the look is
// inline and self-contained: no stylesheet, no font, nothing remote.
const C = { bg: "#0b0b0d", fg: "#f5f3ef", muted: "#c9c6c0", red: "#d8202a" };

export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="es" className="dark" style={{ colorScheme: "dark" }}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          background: C.bg,
          color: C.fg,
          fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <title>Error | MMA STATUS</title>
        <section style={{ maxWidth: "72rem", margin: "0 auto", padding: "3rem 1.25rem" }}>
          <h1
            style={{
              margin: 0,
              fontSize: "2.5rem",
              fontWeight: 800,
              lineHeight: 1,
              textTransform: "uppercase",
            }}
          >
            La transmisión se cortó
          </h1>
          <p style={{ maxWidth: "34rem", margin: "1rem 0 0", lineHeight: 1.6, color: C.muted }}>
            No pudimos cargar la página en este momento. Suele ser temporal. Reintenta en unos segundos.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", marginTop: "1.5rem" }}>
            <button
              type="button"
              onClick={() => unstable_retry()}
              style={{
                minHeight: 48,
                padding: ".75em 1.5em",
                border: 0,
                color: "#fff",
                background: C.red,
                font: "inherit",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: ".06em",
                cursor: "pointer",
              }}
            >
              Reintentar
            </button>
            {/* A plain <a>: the router may be what broke, so a full document load. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                display: "inline-flex",
                alignItems: "center",
                minHeight: 48,
                padding: "0 1.5em",
                color: C.fg,
                border: `1px solid ${C.muted}`,
                textDecoration: "none",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: ".06em",
              }}
            >
              Volver al inicio
            </a>
          </div>
          {error.digest ? (
            <p style={{ marginTop: "1.5rem", fontSize: ".875rem", color: C.muted }}>
              Si se repite, cuéntalo en Contacto con este código: <code>{error.digest}</code>
            </p>
          ) : null}
        </section>
      </body>
    </html>
  );
}
