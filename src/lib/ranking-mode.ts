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

// [dat-1] The direct link (owner, 15-dic): /clasificacion#meta opens the Meta,
// and #meta-<a division's anchor> (#meta-peso-ligero) its card in the Meta.
// The journalists' ranking has no hash of its own: it is the page's default.
const META_HASH = "meta";

/** The hash the switch leaves in the address: «#meta», «#meta-peso-ligero», or none for the journalists'. */
export function rankingModeHash(mode: RankingModeKey, anchor?: string | null): string {
  if (mode !== "meta") return "";
  return anchor ? `#${META_HASH}-${anchor}` : `#${META_HASH}`;
}

/**
 * What goes before a card's anchor in the address when the jump bar of that
 * ranking jumps to it: «#» in the journalists' (#peso-ligero), «#meta-» in the
 * Meta (#meta-peso-ligero). 🪤 Codex (15-dic): the Meta's bar left
 * #peso-ligero, and that link, shared, opened the JOURNALISTS' lightweight for
 * anyone without the Meta's cookie.
 */
export function rankingAnchorPrefix(mode: RankingModeKey): string {
  return mode === "meta" ? `#${META_HASH}-` : "#";
}

export type RankingHashTarget = { mode: RankingModeKey; anchor: string | null };

/**
 * What a /clasificacion#… asks of the switch, or null for nothing.
 *   · #meta, #meta-<anchor>: the Meta (at that anchor if the Meta has it).
 *   · An anchor the ranking on screen lacks but the other has (#libra-por-libra
 *     with the Meta on screen: it has no pound for pound): that other ranking,
 *     at the anchor.
 *   · An anchor on screen already, or anything else: null (the browser's own jump).
 * 🪤 Compared as it comes, never decoded: the ids are plain ASCII, and
 * decodeURIComponent throws on a broken escape («#%»; ranking-jump-bar.tsx).
 */
export function rankingHashTarget(
  hash: string,
  anchors: Record<RankingModeKey, readonly string[]>,
  current: RankingModeKey,
): RankingHashTarget | null {
  const id = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!id) return null;
  if (id === META_HASH) return { mode: "meta", anchor: null };
  if (id.startsWith(`${META_HASH}-`)) {
    const anchor = id.slice(META_HASH.length + 1);
    return { mode: "meta", anchor: anchors.meta.includes(anchor) ? anchor : null };
  }
  if (anchors[current].includes(id)) return null;
  const other: RankingModeKey = current === "meta" ? "media" : "meta";
  return anchors[other].includes(id) ? { mode: other, anchor: id } : null;
}
