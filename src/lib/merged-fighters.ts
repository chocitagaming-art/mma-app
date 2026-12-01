// u-i6b/u-i6c (2-dic-2026): duplicate profiles of ONE person, merged in the
// base into the profile that stays (mma-ingesta scripts/fusionar_fichas.py).
// The removed ids are indexed and linked from outside: next.config.ts turns
// each one into a permanent 308 to the profile that stays, instead of a 404.
//
// ⚠️ No imports here: next.config.ts loads this file, and the config is
// compiled without the `@/` alias.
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
  { from: 7250, to: 6358, name: "Jose Miguel Delgado" },
  { from: 9133, to: 9150, name: "Joseph Kropschot" },
  { from: 3653, to: 7279, name: "Mark Madsen" },
  { from: 7247, to: 9065, name: "Robert Ruchala" },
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
