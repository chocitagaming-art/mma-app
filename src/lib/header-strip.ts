// Which pages of the site header (components/site-header.tsx) go without the
// strip above the menu: the pages that already carry a results ticker under the
// header (owner decision 2, 27-nov: two strips, never three).
//
//   · The fighter page joined in batch 4 (s22).
//   · /en-vivo joined on 3-dic ([h-11], owner): it has carried its own ticker
//     (LiveTicker) in every state, and the strip's link («Próxima», «Ir al
//     directo») pointed at the very page the visitor was on. On a phone that was
//     48 px of header above the player saying nothing new.
//
// Decided from the pathname alone, never from the /api/live/now answer: the
// server and the first client render agree, so the page never jumps when the
// answer arrives (CLS), and /en-vivo's loading.tsx paints under the same header
// as the page it stands in for.

const TICKER_ROUTES: RegExp[] = [/^\/fighters\/\d+\/?$/, /^\/en-vivo(\/|$)/];

/** True on the live page and below it: its state links would lead to itself. */
export function isLivePage(pathname: string): boolean {
  return /^\/en-vivo(\/|$)/.test(pathname);
}

/** True when the header paints the strip (next card, clock) above the menu. */
export function headerHasStrip(pathname: string): boolean {
  return !TICKER_ROUTES.some((route) => route.test(pathname));
}
