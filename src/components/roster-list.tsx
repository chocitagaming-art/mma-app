"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { RosterItem, RosterPageResponse } from "@/app/api/fighters/roster/route";
import { FighterRosterCard } from "@/components/fighter-roster-card";
import { formatCount } from "@/lib/format";
import { freshItems, ROSTER_PAGE_SIZE, rosterApiHref, type RosterFilters } from "@/lib/roster-view";

// luchadores-a (the owner's option A, 7-dic-2026): «Cargar 24 más» is the way
// down /fighters, the pages are the plan B. The button asks
// /api/fighters/roster for the next page of THE SAME list (search, filters and
// order go in `filters`) and appends its cards to the grid without reloading:
// the focus stays on the button and nothing above moves, so the scroll does not
// jump. Under it «Mostrando N de 2.904 · o ve por páginas»: real ?page= links,
// folded in a <details> (works with no JavaScript, and crawlers read them).
//
// The count «Mostrando N de T» is said twice (the header's console and here):
// both read RosterCountContext, so they change together.
//
// Back from a profile: the App Router mounts the page again from its cache, so
// what was appended would be lost and the browser would give back a scroll the
// shorter page cannot reach. The appended pages are kept in sessionStorage
// under the list's URL, and THIS history entry is tagged (history.state, which
// Next keeps when we replaceState: it copies its own fields in). On mount, an
// entry with the tag gets them back BEFORE paint (useLayoutEffect); a fresh
// visit is a new entry, without the tag, and starts clean.
//
// Another search WITHOUT reloading (a filter, a chip, the order) keeps this
// component mounted: the App Router keeps the segment's state when only the
// search params change. So a «Cargar más» still on its way belongs to a list
// that is gone: changing the list aborts it, and an answer that arrives anyway
// is dropped (its list key is not the current one) — no cards, no count and no
// history tag from another search (Codex's review, 7-dic-2026).

type RosterCount = { shown: number; total: number };

const RosterCountContext = createContext<{
  count: RosterCount;
  setShown: (shown: number) => void;
} | null>(null);

export function RosterCountProvider({ shown, total, children }: { shown: number; total: number; children: ReactNode }) {
  const [current, setCurrent] = useState(shown);
  // A new list (other filters) arrives with new props: start from them.
  const [base, setBase] = useState({ shown, total });
  if (base.shown !== shown || base.total !== total) {
    setBase({ shown, total });
    setCurrent(shown);
  }
  return (
    <RosterCountContext.Provider value={{ count: { shown: current, total }, setShown: setCurrent }}>
      {children}
    </RosterCountContext.Provider>
  );
}

function useRosterCount() {
  const value = useContext(RosterCountContext);
  if (!value) throw new Error("RosterCount fuera de RosterCountProvider");
  return value;
}

/** «Mostrando <b>24</b> de <b>2.904</b> luchadores» of the header (aria-live). */
export function RosterShownCount() {
  const { count } = useRosterCount();
  return (
    <p className="count" aria-live="polite">
      Mostrando <b>{formatCount(count.shown)}</b> de <b>{formatCount(count.total)}</b> luchadores
    </p>
  );
}

const HISTORY_TAG = "mmaRoster";

function entryTag(): string | null {
  const state = window.history.state as Record<string, unknown> | null;
  const tag = state?.[HISTORY_TAG];
  return typeof tag === "string" ? tag : null;
}

function tagEntry(key: string) {
  try {
    window.history.replaceState({ ...(window.history.state ?? {}), [HISTORY_TAG]: key }, "");
  } catch {
    // a browser that refuses: only the way back forgets
  }
}

const storageKey = (apiBase: string) => `mma:roster:${apiBase}`;

type Saved = { lastPage: number; items: RosterItem[] };

function readSaved(apiBase: string): Saved | null {
  try {
    const raw = sessionStorage.getItem(storageKey(apiBase));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    return Array.isArray(saved.items) && Number.isInteger(saved.lastPage) ? saved : null;
  } catch {
    return null;
  }
}

function writeSaved(apiBase: string, saved: Saved | null) {
  try {
    if (saved) sessionStorage.setItem(storageKey(apiBase), JSON.stringify(saved));
    else sessionStorage.removeItem(storageKey(apiBase));
  } catch {
    // private mode or full: the button still works, only the way back forgets
  }
}

type RosterListProps = {
  /** The server-rendered cards of this page (<li>s). */
  children: ReactNode;
  /** The list's search, filters and order: the button asks for the same list. */
  filters: RosterFilters;
  page: number;
  totalPages: number;
  /** How many the list has in all (in the default view, without the champions). */
  listTotal: number;
  /** How many cards are on screen before the button (band + this page). */
  initialShown: number;
  /** The fighters already on screen (band + this page): a new page never repeats them. */
  initialIds: number[];
  /** The server-rendered pages (RosterPagination), folded behind «o ve por páginas». */
  pages: ReactNode;
};

export function RosterList({
  children,
  filters,
  page,
  totalPages,
  listTotal,
  initialShown,
  initialIds,
  pages,
}: RosterListProps) {
  const { count, setShown } = useRosterCount();
  // The list's identity (its params without the page): the storage key too.
  const apiBase = rosterApiHref(filters, 1);
  const [items, setItems] = useState<RosterItem[]>([]);
  const [lastPage, setLastPage] = useState(page);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const gridRef = useRef<HTMLOListElement>(null);
  const focusFirstNew = useRef<number | null>(null);
  // The list on screen (filters, order and first page) and the request in flight.
  const listKey = `${apiBase}#${page}`;
  const currentList = useRef(listKey);
  const inFlight = useRef<AbortController | null>(null);

  // The list changed (filters, order or page): start over.
  const [seenBase, setSeenBase] = useState(listKey);
  if (seenBase !== listKey) {
    setSeenBase(listKey);
    setItems([]);
    setLastPage(page);
    setError(false);
    setLoading(false);
  }

  // Before paint, so no answer can land in between: the request of the old
  // list is aborted (and on unmount too).
  useLayoutEffect(() => {
    currentList.current = listKey;
    return () => {
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [listKey]);

  useLayoutEffect(() => {
    const key = `${apiBase}&from=${page}`;
    const saved = entryTag() === key ? readSaved(key) : null;
    if (saved && saved.lastPage > page) {
      // What this history entry had appended lives in sessionStorage, which the
      // server never sees: there is nothing to render it from before the
      // effect, and a layout effect puts it back before the first paint (and
      // before the browser gives the scroll back), like use-live-now.ts.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setItems(saved.items);
      setLastPage(saved.lastPage);
      setShown(initialShown + saved.items.length);
    }
    setReady(true);
  }, [apiBase, page, initialShown, setShown]);

  useEffect(() => {
    const index = focusFirstNew.current;
    if (index == null) return;
    focusFirstNew.current = null;
    gridRef.current?.querySelectorAll<HTMLAnchorElement>(":scope > li > a")[index]?.focus();
  }, [items]);

  // What is left after the last page on screen.
  const remaining = Math.max(0, listTotal - lastPage * ROSTER_PAGE_SIZE);
  const hasMore = lastPage < totalPages && remaining > 0;
  const nextSize = Math.min(ROSTER_PAGE_SIZE, remaining);

  const loadMore = useCallback(async () => {
    if (loading) return;
    setLoading(true);
    setError(false);
    const controller = new AbortController();
    inFlight.current = controller;
    // An answer for a list that is no longer on screen is dropped.
    const stale = () => controller.signal.aborted || currentList.current !== listKey;
    try {
      const next = lastPage + 1;
      const response = await fetch(rosterApiHref(filters, next), { signal: controller.signal });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as RosterPageResponse;
      if (stale()) return;
      const grid = gridRef.current;
      const before = grid ? grid.children.length : 0;
      // OFFSET pages asked at different moments may repeat somebody: only the new ones.
      const added = freshItems(body.items, [...initialIds, ...items.map((item) => item.fighter.id)]);
      const nextItems = [...items, ...added];
      const nextLast = body.items.length ? next : totalPages;
      setItems(nextItems);
      setLastPage(nextLast);
      setShown(initialShown + nextItems.length);
      const key = `${apiBase}&from=${page}`;
      writeSaved(key, { lastPage: nextLast, items: nextItems });
      tagEntry(key);
      // The button goes away with the last page: the focus moves to the first new card.
      if (nextLast >= totalPages && added.length) focusFirstNew.current = before;
    } catch {
      if (!stale()) setError(true);
    } finally {
      // The new list already reset `loading`: only its own request touches it.
      if (inFlight.current === controller) {
        inFlight.current = null;
        setLoading(false);
      }
    }
  }, [loading, lastPage, apiBase, filters, items, initialIds, totalPages, setShown, initialShown, page, listKey]);

  return (
    <>
      <ol className="fcg" data-testid="roster-grid" ref={gridRef}>
        {children}
        {items.map((item, i) => (
          <FighterRosterCard
            key={item.fighter.id}
            fighter={item.fighter}
            ranking={item.ranking}
            title={item.title}
            index={i % ROSTER_PAGE_SIZE}
          />
        ))}
      </ol>
      <div className="more">
        {hasMore ? (
          <button
            type="button"
            className="more__btn"
            onClick={loadMore}
            // Disabled until hydrated: without JavaScript the pages below do the job.
            // While loading it is NOT disabled (a disabled button drops the focus):
            // aria-disabled, and loadMore ignores the second click.
            disabled={!ready}
            aria-disabled={loading || undefined}
            aria-busy={loading || undefined}
            data-testid="roster-more"
          >
            {loading ? "Cargando…" : `Cargar ${nextSize} más`}
          </button>
        ) : null}
        {error ? (
          <p className="more__err" role="alert">
            No se pudieron cargar más luchadores. Inténtalo de nuevo.
          </p>
        ) : null}
        <div className="more__line">
          <span className="more__count" data-testid="roster-more-count">
            Mostrando {formatCount(count.shown)} de {formatCount(count.total)}
          </span>
          {pages ? (
            <>
              <span className="more__count" aria-hidden="true">
                ·
              </span>
              <details className="more__pages" open={page > 1 || undefined}>
                <summary>o ve por páginas</summary>
                {pages}
              </details>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
