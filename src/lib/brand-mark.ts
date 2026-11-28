// Brand mark «Piloto y placa» (remodelación s22, chosen by the owner 28-nov:
// logos-mma-status.html, option «A + C», icon variant 6). The live-light dot of A,
// «MMA» in the ink colour and «STATUS» on the leaning red plate of C.
//
// The letters are OUTLINES, not <text>: the mark looks the same with or without
// the web font (the /offline screen paints with zero requests), and the PNG icons
// render the same on any machine. Outlines taken once from Saira Black Italic
// (OFL, Google Fonts) with opentype.js, at the positions of the mock-up.
//
// One source for the header (components/broadcast/brand-logo.tsx) and for the
// icon generator (scripts/generate-brand-icons.mjs, run with plain node: this file
// must stay import-free and use erasable TypeScript only).

export const BRAND_RED = "#e1141c";
export const BRAND_BLACK = "#08080a";
export const BRAND_WHITE = "#ffffff";

/** Wordmark box (520 × 110). */
export const WORDMARK_VIEWBOX = "0 0 520 110";
export const WORDMARK_WIDTH = 520;
export const WORDMARK_HEIGHT = 110;

export const PILOT = { cx: 30, cy: 55, r: 19, ringR: 27, ringWidth: 5, ringOpacity: 0.35 } as const;
export const MMA_PATH =
  "M82.7 77L69.7 77L78.5 35.7L97.7 35.7L98.1 55.1L98.7 55.1L107.4 35.7L126.5 35.7L117.7 77L104.3 77L109.3 53.8L108.6 53.8L98.1 77L88.8 77L88.3 53.8L87.6 53.8L82.7 77ZM136.6 77L123.6 77L132.4 35.7L151.6 35.7L152.1 55.1L152.6 55.1L161.3 35.7L180.5 35.7L171.6 77L158.3 77L163.2 53.8L162.6 53.8L152.1 77L142.8 77L142.2 53.8L141.6 53.8L136.6 77ZM188.3 77L174.3 77L194.6 35.7L214.1 35.7L216.7 77L203.2 77L203.0 70.8L191.1 70.8L188.3 77ZM201.8 47L195.4 61.2L202.7 61.2L202.4 47L201.8 47Z";
export const STATUS_PLATE_PATH = "M232 20h284l-12 70H220z";
export const STATUS_PATH =
  "M276.7 76.4L276.7 76.4Q274.3 76.4 271.5 76.3Q268.8 76.2 266.3 75.9Q263.8 75.7 262.0 75.4L262.0 75.4L263.8 66.5Q265.8 66.7 267.8 66.8Q269.8 67.0 271.5 67.0Q273.3 67.1 274.5 67.1L274.5 67.1Q276.0 67.1 277.0 67.1Q278.0 67.0 278.6 66.9Q279.2 66.8 279.5 66.6L279.5 66.6Q279.7 66.5 279.8 66.3Q280 66.1 280.1 65.8Q280.3 65.5 280.4 65.2Q280.5 64.8 280.6 64.4Q280.6 64.0 280.6 63.6L280.6 63.6Q280.6 63.1 280.4 62.9Q280.2 62.6 279.2 62.4Q278.3 62.2 276.0 61.8L276.0 61.8L269.7 60.7Q267.5 60.3 266.6 58.8Q265.7 57.3 265.7 54.7L265.7 54.7Q265.7 53.4 265.9 51.8Q266.1 50.2 266.4 48.4L266.4 48.4Q267.3 44.7 268.8 42.5Q270.3 40.2 272.5 39.0Q274.7 37.9 277.7 37.4Q280.6 37.0 284.2 37.0L284.2 37.0Q286.6 37.0 289.0 37.2Q291.5 37.4 293.6 37.6Q295.8 37.9 297.2 38.2L297.2 38.2L295.3 47.0Q293.9 46.8 292.1 46.7Q290.2 46.5 288.2 46.5Q286.2 46.4 284.4 46.4L284.4 46.4Q283.3 46.4 282.6 46.4Q281.8 46.5 281.3 46.6Q280.8 46.7 280.5 47.0L280.5 47.0Q280.2 47.2 280 47.5Q279.8 47.8 279.7 48.1Q279.6 48.4 279.5 48.8Q279.4 49.2 279.4 49.7L279.4 49.7Q279.4 50.4 280.0 50.6Q280.6 50.8 282.2 51.1L282.2 51.1L287.9 52.0Q289.5 52.3 291.0 52.8Q292.5 53.4 293.4 54.8Q294.4 56.2 294.4 59.0L294.4 59.0Q294.4 59.7 294.3 60.5Q294.3 61.3 294.1 62.2Q294 63.1 293.8 64.2L293.8 64.2Q292.8 68.3 291.3 70.8Q289.9 73.3 287.8 74.5Q285.7 75.7 283.0 76.1Q280.2 76.4 276.7 76.4ZM315.4 76L302.3 76L308.4 47.3L299.0 47.3L301.2 37.5L333.1 37.5L331.0 47.3L321.6 47.3L315.4 76ZM335.3 76L322.3 76L341.2 37.5L359.4 37.5L361.8 76L349.2 76L349.0 70.2L337.9 70.2L335.3 76ZM347.9 48L341.9 61.3L348.8 61.3L348.4 48L347.9 48ZM381.8 76L368.6 76L374.8 47.3L365.3 47.3L367.5 37.5L399.4 37.5L397.3 47.3L387.9 47.3L381.8 76ZM410.6 76.4L410.6 76.4Q405.1 76.4 402.1 75.6Q399 74.8 397.8 73.0Q396.6 71.1 396.6 68.1L396.6 68.1Q396.6 66.3 396.9 63.8Q397.3 61.3 397.9 58.3L397.9 58.3L402.3 37.5L415.4 37.5L410.5 60.4Q410.1 62.3 409.9 63.5Q409.7 64.7 409.7 65.4L409.7 65.4Q409.7 66.1 409.9 66.4Q410.2 66.8 410.7 66.8Q411.3 66.9 412.1 66.9L412.1 66.9Q413.2 66.9 413.8 66.8Q414.5 66.6 414.8 66.0Q415.2 65.4 415.6 64.0Q415.9 62.7 416.4 60.4L416.4 60.4L421.3 37.5L434.4 37.5L430.0 58.3Q429.0 62.8 428.2 65.9Q427.4 69.1 426.2 71.1Q425.1 73.2 423.2 74.3Q421.3 75.5 418.3 76.0Q415.3 76.4 410.6 76.4ZM447.2 76.4L447.2 76.4Q444.8 76.4 442.1 76.3Q439.3 76.2 436.8 75.9Q434.3 75.7 432.5 75.4L432.5 75.4L434.3 66.5Q436.4 66.7 438.3 66.8Q440.3 67.0 442.1 67.0Q443.8 67.1 445.0 67.1L445.0 67.1Q446.5 67.1 447.5 67.1Q448.5 67.0 449.1 66.9Q449.7 66.8 450.0 66.6L450.0 66.6Q450.2 66.5 450.4 66.3Q450.5 66.1 450.7 65.8Q450.8 65.5 450.9 65.2Q451.0 64.8 451.1 64.4Q451.1 64.0 451.1 63.6L451.1 63.6Q451.1 63.1 450.9 62.9Q450.7 62.6 449.7 62.4Q448.8 62.2 446.5 61.8L446.5 61.8L440.2 60.7Q438.0 60.3 437.1 58.8Q436.2 57.3 436.2 54.7L436.2 54.7Q436.2 53.4 436.4 51.8Q436.6 50.2 437.0 48.4L437.0 48.4Q437.8 44.7 439.3 42.5Q440.8 40.2 443.0 39.0Q445.3 37.9 448.2 37.4Q451.1 37.0 454.7 37.0L454.7 37.0Q457.1 37.0 459.5 37.2Q462 37.4 464.2 37.6Q466.3 37.9 467.7 38.2L467.7 38.2L465.8 47.0Q464.5 46.8 462.6 46.7Q460.7 46.5 458.7 46.5Q456.7 46.4 454.9 46.4L454.9 46.4Q453.8 46.4 453.1 46.4Q452.4 46.5 451.9 46.6Q451.4 46.7 451.0 47.0L451.0 47.0Q450.7 47.2 450.5 47.5Q450.3 47.8 450.2 48.1Q450.1 48.4 450.0 48.8Q450.0 49.2 450.0 49.7L450.0 49.7Q450.0 50.4 450.5 50.6Q451.1 50.8 452.7 51.1L452.7 51.1L458.4 52.0Q460.0 52.3 461.5 52.8Q463.0 53.4 464.0 54.8Q464.9 56.2 464.9 59.0L464.9 59.0Q464.9 59.7 464.9 60.5Q464.8 61.3 464.7 62.2Q464.5 63.1 464.3 64.2L464.3 64.2Q463.3 68.3 461.9 70.8Q460.4 73.3 458.3 74.5Q456.2 75.7 453.5 76.1Q450.7 76.4 447.2 76.4Z";

/** Square icon box (64 × 64): the «S» on the leaning red plate. */
export const ICON_PLATE_PATH = "M18 12h36l-8 40H10z";
export const ICON_S_PATH =
  "M30.7 45.3L30.7 45.3Q29.1 45.3 27.4 45.2Q25.6 45.1 24.0 45.0Q22.4 44.8 21.3 44.6L21.3 44.6L22.4 38.9Q23.7 39.0 25.0 39.1Q26.3 39.2 27.4 39.2Q28.5 39.3 29.3 39.3L29.3 39.3Q30.3 39.3 30.9 39.3Q31.5 39.2 31.9 39.2Q32.3 39.1 32.5 39.0L32.5 39.0Q32.6 38.9 32.7 38.8Q32.8 38.6 32.9 38.4Q33.0 38.3 33.1 38.0Q33.1 37.8 33.2 37.5Q33.2 37.3 33.2 37.0L33.2 37.0Q33.2 36.7 33.1 36.6Q32.9 36.4 32.3 36.3Q31.7 36.1 30.3 35.9L30.3 35.9L26.2 35.2Q24.7 34.9 24.2 33.9Q23.6 33.0 23.6 31.3L23.6 31.3Q23.6 30.5 23.7 29.4Q23.8 28.4 24.1 27.3L24.1 27.3Q24.6 24.9 25.6 23.4Q26.6 22.0 28.0 21.2Q29.4 20.5 31.3 20.2Q33.2 19.9 35.5 19.9L35.5 19.9Q37.0 19.9 38.6 20.1Q40.2 20.2 41.6 20.3Q43.0 20.5 43.9 20.7L43.9 20.7L42.6 26.4Q41.8 26.2 40.6 26.2Q39.4 26.1 38.1 26.0Q36.8 26.0 35.6 26.0L35.6 26.0Q34.9 26.0 34.5 26.0Q34.0 26.0 33.7 26.1Q33.3 26.2 33.1 26.4L33.1 26.4Q33.0 26.5 32.8 26.7Q32.7 26.9 32.6 27.1Q32.5 27.3 32.5 27.5Q32.4 27.8 32.4 28.1L32.4 28.1Q32.4 28.5 32.8 28.7Q33.2 28.8 34.2 29.0L34.2 29.0L37.9 29.6Q38.9 29.7 39.9 30.1Q40.8 30.5 41.5 31.4Q42.1 32.3 42.1 34.1L42.1 34.1Q42.1 34.5 42.0 35.0Q42.0 35.6 41.9 36.1Q41.8 36.7 41.7 37.4L41.7 37.4Q41.1 40.1 40.1 41.7Q39.1 43.2 37.8 44.0Q36.5 44.8 34.7 45.0Q33.0 45.3 30.7 45.3Z";

/** The wordmark shapes for a 520 × 110 box («MMA» in `ink`). */
export function wordmarkBody(ink: string): string {
  const { cx, cy, r, ringR, ringWidth, ringOpacity } = PILOT;
  return (
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${BRAND_RED}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${ringR}" fill="none" stroke="${BRAND_RED}" stroke-opacity="${ringOpacity}" stroke-width="${ringWidth}"/>` +
    `<path d="${MMA_PATH}" fill="${ink}"/>` +
    `<path d="${STATUS_PLATE_PATH}" fill="${BRAND_RED}"/>` +
    `<path d="${STATUS_PATH}" fill="${BRAND_WHITE}"/>`
  );
}

/** The wordmark as a standalone SVG document («MMA» in `ink`). */
export function wordmarkSvg(ink: string = BRAND_WHITE, height: number = WORDMARK_HEIGHT): string {
  const width = Math.round((WORDMARK_WIDTH * height) / WORDMARK_HEIGHT);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${WORDMARK_VIEWBOX}" width="${width}" height="${height}">${wordmarkBody(ink)}</svg>`;
}

/**
 * The square app icon at `size` px. Maskable: the plate and the «S» shrink to 80 %
 * around the centre so they stay inside the safe zone (the circle of radius 40 %
 * that every launcher shape keeps); the black fills the whole square.
 */
export function iconSvg(size: number, { maskable = false }: { maskable?: boolean } = {}): string {
  const mark = `<path d="${ICON_PLATE_PATH}" fill="${BRAND_RED}"/><path d="${ICON_S_PATH}" fill="${BRAND_WHITE}"/>`;
  const body = maskable ? `<g transform="translate(32 32) scale(.8) translate(-32 -32)">${mark}</g>` : mark;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}"><rect width="64" height="64" fill="${BRAND_BLACK}"/>${body}</svg>`;
}
