// [dat-1] The date of ufc.com's «Meta» ranking, as ufc.com gives it: its page
// says «Last updated: Saturday, Dec. 12» (the scraper keeps that line in
// rankings_meta.ufc_updated_text), with no year. 🪤 The page used to show
// snapshot_date, the day WE collected it (15-dic), three days off.
//
// The month and the day come from the text (English, abbreviated or not, with
// or without the dot: «Dec. 12», «Dec 12», «December 12», «Sept. 5»); the year
// is the snapshot's, or the one before when that day would fall after the
// snapshot («Dec. 30» collected on 2-jan). Anything it cannot read (no text, a
// month it does not know, a day that does not exist): the snapshot's date, as
// before.

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const MONTH_DAY = /\b([A-Za-z]+)\.?\s+(\d{1,2})\b/g;

function isoDay(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  // Feb. 30 rolls over to March: not a real day.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/** ufc.com's «Last updated» day as YYYY-MM-DD, or `snapshotDate` (YYYY-MM-DD) when it cannot be read. */
export function ufcUpdatedDate(text: string | null | undefined, snapshotDate: string): string {
  if (!text) return snapshotDate;
  const year = Number(snapshotDate.slice(0, 4));
  if (!Number.isInteger(year)) return snapshotDate;
  for (const [, word, digits] of text.matchAll(MONTH_DAY)) {
    const month = MONTHS[word.toLowerCase()];
    if (!month) continue;
    const day = Number(digits);
    const sameYear = isoDay(year, month, day);
    // ISO dates compare as strings.
    if (sameYear && sameYear <= snapshotDate) return sameYear;
    const yearBefore = isoDay(year - 1, month, day);
    if (yearBefore) return yearBefore;
    return snapshotDate;
  }
  return snapshotDate;
}
