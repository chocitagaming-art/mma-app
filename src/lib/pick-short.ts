// [c-t6] The ticker's «▶ Shorts» (components/broadcast/ticker-shorts.tsx)
// keeps the OPEN short by its id, never by its position in the list. The list
// is the server's (getUfcShorts) and comes again with every refresh of the
// page (/en-vivo re-renders every 20 s): a new upload arrives first, and a
// position would move the monitor to another short, cutting the one playing
// (its player is keyed by the short's id). Pure, so vitest can pin it
// (pick-short.test.ts).

export type PickableShort = { id: string };

/**
 * The short the monitor shows: the one with `currentId` if it is still in the
 * list, else the first one (a short that left the list takes its player with
 * it: the first one shows its poster). `shorts` must not be empty (the ticker
 * draws no «▶ Shorts» without shorts).
 */
export function pickShort<T extends PickableShort>(shorts: T[], currentId: string | null): { short: T; index: number } {
  const found = currentId == null ? -1 : shorts.findIndex((one) => one.id === currentId);
  const index = found >= 0 ? found : 0;
  return { short: shorts[index], index };
}

/** «Siguiente»: the id of the short after the one shown, back to the first after the last. */
export function nextShortId<T extends PickableShort>(shorts: T[], currentId: string | null): string {
  const { index } = pickShort(shorts, currentId);
  return shorts[(index + 1) % shorts.length].id;
}

/**
 * Is the monitor on screen? Only open AND with a short to show. Review of c-t6
 * (Codex, 9-dic): a refresh that brought an empty list with the monitor open
 * hid it, but left `open` true and the blocker of the turn manager up, and
 * /en-vivo's broadcast stayed on its poster with nothing on screen to close.
 */
export function monitorShown(shorts: PickableShort[], open: boolean): boolean {
  return open && shorts.length > 0;
}

/**
 * The id the monitor keeps. Closed: whatever it had (opening pins the short
 * on show). Open: the short it SHOWS. When the pinned short leaves the list
 * the first one shows, and that one becomes the pinned one: otherwise the old
 * id, coming back in a later refresh (another instance's list, a filter that
 * lets it through again), would take the monitor back to it and cut the short
 * the visitor put on meanwhile (review of c-t6).
 */
export function pinnedShortId<T extends PickableShort>(shorts: T[], currentId: string | null, open: boolean): string | null {
  if (!open || shorts.length === 0) return currentId;
  return pickShort(shorts, currentId).short.id;
}

/**
 * A refresh that brings NO shorts takes the button and the monitor away. The
 * monitor must also forget it was open: otherwise, when shorts come back in a
 * later refresh, it would reappear open on its own (Codex, 11-dic). Returns
 * the state to keep: closed and unpinned when the list is empty, as is if not.
 */
export function monitorAfterRefresh(
  count: number,
  open: boolean,
  currentId: string | null,
): { open: boolean; currentId: string | null } {
  if (count > 0) return { open, currentId };
  return { open: false, currentId: null };
}
