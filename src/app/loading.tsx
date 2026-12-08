// The ROOT loading UI: the first Suspense fallback of EVERY route. Next 16
// sends it as the first boundary of <main> even on routes that have their own
// loading.tsx (theirs goes inside and replaces it as soon as it streams), and
// React 19.2 holds a fallback on screen up to 300 ms before revealing what
// streamed in. So it must not look like any page: no text that names one, no
// skeleton shapes, just the house's dark background over a whole screen (the
// footer stays below the fold, nothing jumps) and a generic status for screen
// readers. [d-9] Until then it was the home's skeleton, and /fights/[id] or
// /en-vivo opened cold showed «Cargando la portada…» for 300-500 ms; the
// home's skeleton now lives in app/(portada)/loading.tsx.
//
// aria-busy on purpose: e2e specs wait for `main [aria-busy="true"]` to go.

export default function RootLoading() {
  return (
    <div className="min-h-screen bg-background" aria-busy="true">
      <p className="sr" role="status">
        Cargando…
      </p>
    </div>
  );
}
