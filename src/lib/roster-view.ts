// What /fighters (and its «Cargar 24 más», /api/fighters/roster) read from the
// URL. Pure: no Next, no database, so both share it and it is tested alone.
//
// luchadores-a (the owner's option A, 7-dic-2026): in the DEFAULT view — no
// search, no filters, the default order — the current champions get their own
// band over the cage and «La plantilla» lists everybody else, page after page.
// With a search, a filter or another order the list is the plain one, the
// champions in their place with their gold plate.

import { parsePageParam } from "@/lib/route-params";

export type RosterSort = "relevance" | "name" | "wins" | "losses";

export type RosterFilters = {
  q: string;
  weightClass: string;
  stance: string;
  nationality: string;
  sort: RosterSort;
};

export type RosterParams = {
  page: number;
  filters: RosterFilters;
  /** A search or a filter (not the order alone): the headline counts the matches. */
  filtered: boolean;
  /** The default view: champions in their band, «La plantilla» without them. */
  bandView: boolean;
};

export const ROSTER_PAGE_SIZE = 24;

type RawParams = Record<string, string | string[] | undefined> | URLSearchParams;

function single(raw: RawParams, key: string): string {
  if (raw instanceof URLSearchParams) return raw.get(key) ?? "";
  const value = raw[key];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export function parseRosterParams(raw: RawParams): RosterParams {
  const rawSort = single(raw, "sort");
  const sort: RosterSort = rawSort === "name" || rawSort === "wins" || rawSort === "losses" ? rawSort : "relevance";
  const filters: RosterFilters = {
    q: single(raw, "q").trim(),
    weightClass: single(raw, "weightClass"),
    stance: single(raw, "stance"),
    nationality: single(raw, "nationality"),
    sort,
  };
  const filtered = Boolean(filters.q || filters.weightClass || filters.stance || filters.nationality);
  return {
    page: parsePageParam(single(raw, "page") || undefined),
    filters,
    filtered,
    bandView: !filtered && sort === "relevance",
  };
}

function rosterQuery(filters: RosterFilters, page: number, alwaysPage: boolean) {
  const next = new URLSearchParams();
  if (filters.q) next.set("q", filters.q);
  if (filters.weightClass) next.set("weightClass", filters.weightClass);
  if (filters.stance) next.set("stance", filters.stance);
  if (filters.nationality) next.set("nationality", filters.nationality);
  if (filters.sort && filters.sort !== "relevance") next.set("sort", filters.sort);
  if (alwaysPage || page > 1) next.set("page", String(page));
  return next.toString();
}

/** The page's own URL: /fighters, with the filters and the page (none on page 1). */
export function rosterHref(filters: RosterFilters, page = 1): string {
  const query = rosterQuery(filters, page, false);
  return `/fighters${query ? `?${query}` : ""}`;
}

/** The JSON of one page of the same list, for «Cargar 24 más». */
export function rosterApiHref(filters: RosterFilters, page: number): string {
  return `/api/fighters/roster?${rosterQuery(filters, page, true)}`;
}

/**
 * The fighters of a «Cargar 24 más» page that are not on screen yet. The pages
 * are glued with OFFSET and asked at different moments: if the list moved in
 * between (a new champion, new ranks), the next page can repeat somebody.
 */
export function freshItems<T extends { fighter: { id: number } }>(incoming: T[], onScreen: Iterable<number>): T[] {
  const seen = new Set(onScreen);
  return incoming.filter((item) => {
    if (seen.has(item.fighter.id)) return false;
    seen.add(item.fighter.id);
    return true;
  });
}

/**
 * How many visits to /fighters keep their loaded pages in sessionStorage (one
 * key per history entry). A page of 24 is ~30 KB: ten visits stay far from the
 * ~5 MB the browser gives the whole site (second review, 7-dic-2026: they were
 * never removed, and a full sessionStorage breaks every setItem of the site).
 */
export const ROSTER_SAVED_VISITS = 10;

/**
 * The saved visits to remove so that only the `keep` most recent stay. `at` is
 * when each was last written; those saved before it existed count as 0, the
 * oldest.
 */
export function rosterEntriesToDrop(entries: { key: string; at: number }[], keep: number): string[] {
  return [...entries]
    .sort((a, b) => b.at - a.at)
    .slice(Math.max(0, keep))
    .map((entry) => entry.key);
}
