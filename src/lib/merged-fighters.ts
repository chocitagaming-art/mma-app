// u-i6b/u-i6c (2-dic-2026): duplicate profiles of ONE person, merged in the
// base into the profile that stays (mma-ingesta scripts/fusionar_fichas.py).
// The removed ids are indexed and linked from outside: next.config.ts turns
// each one into a permanent 308 to the profile that stays, instead of a 404.
//
// 🛑 DEPLOY ONLY AFTER THE MERGE. These 308s ship with the deploy, whatever the
// base says. If a source profile still exists, its page can no longer be
// opened: the redirect wins. On 1-dic-2026 the five still existed, and the
// fight of Saturday 5-dic (21251, event 1105) has fighter_red_id = 9152, so the
// card, /fights/21251 and the live page link to /fighters/9152. Before
// deploying, in a READ ONLY transaction:
//   select id from fighters where id in (9152, 7250, 9133, 3653, 7247);
// It must return NO rows. Any id that comes back (its merge was postponed or
// failed): remove its pair from MERGED_FIGHTERS first, above all 9152. The
// merge script does not run on Friday or Saturday.
//
// ⚠️ No imports here: next.config.ts loads this file, and the config is
// compiled without the `@/` alias.
//
// 2-dic-2026: only u-i6b (Bruno Silva, 9152 → 1807) was merged. Delgado
// (7250 → 6358), Kropschot (9133 → 9150), Madsen (3653 → 7279) and Ruchała
// (7247 → 9065) still exist in the base: their pairs come back here only after
// their merge, checked with the query above.
//
// NOT here, on purpose: Bruno Silva «Blindado» (7007) is a different person
// with the same name as 1807 (a real homonym, see fighter-display-name.ts), and
// José Montanha (9110/9115) and the Quinones were never duplicates (u-i6d).

export type MergedFighter = {
  /** The removed duplicate. */
  from: number;
  /** The profile that stays. */
  to: number;
  /** Who it is, for whoever reads this list. */
  name: string;
};

export const MERGED_FIGHTERS: readonly MergedFighter[] = [
  { from: 9152, to: 1807, name: "Bruno Silva" },
];

/** The entries for `redirects()` in next.config.ts: an exact path, a real 308. */
export function mergedFighterRedirects(): {
  source: string;
  destination: string;
  permanent: true;
}[] {
  return MERGED_FIGHTERS.map(({ from, to }) => ({
    source: `/fighters/${from}`,
    destination: `/fighters/${to}`,
    permanent: true,
  }));
}
