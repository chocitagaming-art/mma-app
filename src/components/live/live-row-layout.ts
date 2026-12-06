// The row's boxes, by class, on their own: loading.tsx imports them, and a
// skeleton must not reach live-bout-row.tsx (FighterHeadshot → next/image,
// whose chunk Next 16.2 writes without the CSP nonce; vs-glove.test.ts).
// No imports here, ever.

/**
 * The boxes of the row, by class. loading.tsx draws its skeleton rows with these
 * same classes, so the grid of directo-fila.css lays both out alike and the card
 * does not jump when the page arrives (loading.test.ts checks it).
 */
export const LIVE_ROW_LAYOUT = {
  board: "board board--dir",
  row: "fr",
  state: "fr__div fr__st",
  corner: { r: "fr__f fr__f--r", b: "fr__f fr__f--b" },
  /** The corner mark's fixed slot (● / ◆ or V/D): one width in every row, so faces and names line up. */
  mark: "fr__mk",
  face: "fr__av",
  name: "fr__n",
  vs: "fr__vs",
  info: "fr__info",
  method: "fr__m",
  time: "fr__t",
  pick: "fr__p",
} as const;
