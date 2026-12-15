// [dat-1] Which ranking /clasificacion shows: «Periodistas» (media) or «Meta».
// A plain module, not the switch's ("use client"): the page (a server
// component) reads the same cookie name, and a constant imported from a client
// module arrives there as a client reference, not as the string.

export type RankingModeKey = "media" | "meta";

/** The session cookie with the visitor's last choice (no expiry: it goes when the browser closes). */
export const RANKING_MODE_COOKIE = "clasif_ranking";

/** Only the two known values; anything else (an old or hand-made cookie) is no choice. */
export function parseRankingMode(value: string | null | undefined): RankingModeKey | null {
  return value === "media" || value === "meta" ? value : null;
}
