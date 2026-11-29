// The detail of a fighter's next bout, for the face-off of his page (s22).
// Chained to the list of announced bouts so it runs inside the page's
// Promise.all, and never throws: on failure the page draws the next bout in the
// UpcomingBouts list, as it did before the face-off.
export function nextBoutDetail<T>(
  bouts: Promise<{ fightId: number }[]>,
  getDetail: (fightId: number) => Promise<T>,
): Promise<T | null> {
  return bouts
    .then((list) => (list[0] ? getDetail(list[0].fightId) : null))
    .catch((error: unknown) => {
      console.error("next bout detail failed, the page falls back to the list:", error);
      return null;
    });
}
