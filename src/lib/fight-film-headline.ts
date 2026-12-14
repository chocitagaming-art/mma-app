// h-8 (owner, 3-dic-2026): the headline over the fight's film, written from
// the data like every other band («Stirling conectó más del doble: 48 a 23»).
// It only reads the film's own final totals (live samples, ESPN), so it never
// mixes them with the official record printed further down.

export type FilmHeadline = {
  /** The words before the figures, ending in a colon. */
  lead: string;
  /** The bigger total, then the smaller one (equal when level). */
  hi: number;
  lo: number;
  /** Whose total `hi` is (red when level): each figure goes in its corner's colour (pel-3). */
  hiCorner: "red" | "blue";
};

export function filmHeadline(
  redLast: string,
  blueLast: string,
  red: number | null,
  blue: number | null,
): FilmHeadline | null {
  if (red == null || blue == null || (red <= 0 && blue <= 0)) {
    return null;
  }
  if (red === blue) {
    return { lead: "Igualados en golpes:", hi: red, lo: blue, hiCorner: "red" };
  }
  const [who, hi, lo] = red > blue ? [redLast, red, blue] : [blueLast, blue, red];
  // «El doble» of zero says nothing: against 0 it is just «más golpes».
  const lead =
    lo > 0 && hi === 2 * lo
      ? `${who} conectó el doble:`
      : lo > 0 && hi > 2 * lo
        ? `${who} conectó más del doble:`
        : `${who} conectó más golpes:`;
  return { lead, hi, lo, hiCorner: red > blue ? "red" : "blue" };
}
