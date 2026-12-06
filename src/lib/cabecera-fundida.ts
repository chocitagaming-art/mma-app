// Pages that already carry the results ticker under the header (owner decision 2,
// 27-nov: home, fighter page and live page). On them the header draws no strip
// above the bar and the bar wears the red line instead: two strips, never three.
// Each page joins this list in the batch that gives it the ticker; until then the
// strip shows everywhere.
//   · The fighter page joined in batch 4 (s22).
//   · The home joined on 6-dic-2026 ([portada], option 2 of
//     docs/experiments/2026-12-06-fallos-1105/directo-5-portada-movil.html): on
//     fight night the phone stacked the strip, the bar's chip, the old pink banner,
//     the ticker and the hero's «Ver en directo». It has carried the ticker since
//     batch 5; only this list was missing.
const TICKER_ROUTES: RegExp[] = [/^\/$/, /^\/fighters\/\d+\/?$/];

/** True when the page at `pathname` fuses the header with its results ticker. */
export function cabeceraFundida(pathname: string): boolean {
  return TICKER_ROUTES.some((route) => route.test(pathname));
}
