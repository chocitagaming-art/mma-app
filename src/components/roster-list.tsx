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
import { RosterPagination } from "@/components/roster-pagination";
import { formatCount } from "@/lib/format";
import {
  freshItems,
  ROSTER_PAGE_SIZE,
  ROSTER_SAVED_VISITS,
  rosterApiHref,
  rosterEntriesToDrop,
  rosterHref,
  type RosterFilters,
} from "@/lib/roster-view";

// luchadores-a (the owner's option A, 7-dic-2026): «Cargar 24 más» is the way
// down /fighters, the pages are the plan B. The button asks
// /api/fighters/roster for the next page of THE SAME list (search, filters and
// order go in `filters`) and appends its cards to the grid without reloading:
// nothing above moves, so the scroll does not jump, and the focus goes to the
// first new card (see `focusAfter`). Under it «Mostrando N de 2.904 · o ve por páginas»: real ?page= links,
// folded in a <details>; they are in the server's HTML, so crawlers read them.
// ⚠️ With JavaScript off nobody can USE them: like every route with a
// loading.tsx, /fighters stays on its skeleton (the content streams into a
// hidden <div> only a script moves in; production too, measured 7-dic-2026).
// That is the whole site's streaming, not this list's.
//
// The count «Mostrando N de T» is said twice (the header's console and here):
// both read RosterCountContext, so they change together.
//
// Back from a profile: the App Router mounts the page again from its cache, so
// what was appended would be lost and the browser would give back a scroll the
// shorter page cannot reach. THIS history entry is tagged (history.state, which
// Next keeps when we replaceState: it copies its own fields in) with the list's
// key and an id of its own, and the appended pages are kept in sessionStorage
// under that id. On mount, an entry whose tag is for this list gets them back
// BEFORE paint (useLayoutEffect); a fresh visit is a new entry, without the
// tag, and starts clean. The id is per ENTRY, not per URL: two visits to the
// same /fighters each get back what THEY loaded (Codex's review, 7-dic-2026).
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

export function RosterCountProvider({
  shown,
  total,
  list,
  children,
}: {
  shown: number;
  total: number;
  /** The list's URL (search, filters, order, page): another list starts over. */
  list: string;
  children: ReactNode;
}) {
  const [current, setCurrent] = useState(shown);
  // A new list arrives with new props: start from them. By its URL, not only by
  // its numbers: «Victorias» and «Derrotas» have the same 24 and the same total,
  // and the 48 loaded in one were kept in the other (Codex's review, 7-dic-2026).
  const [base, setBase] = useState({ shown, total, list });
  if (base.shown !== shown || base.total !== total || base.list !== list) {
    setBase({ shown, total, list });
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

/** The tag of a history entry: which list it showed, and its own id. */
type EntryTag = { list: string; entry: string };

function entryTag(): EntryTag | null {
  const state = window.history.state as Record<string, unknown> | null;
  const tag = state?.[HISTORY_TAG] as Partial<EntryTag> | undefined;
  return typeof tag?.list === "string" && typeof tag.entry === "string" ? { list: tag.list, entry: tag.entry } : null;
}

function tagEntry(tag: EntryTag) {
  try {
    window.history.replaceState({ ...(window.history.state ?? {}), [HISTORY_TAG]: tag }, "");
  } catch {
    // a browser that refuses: only the way back forgets
  }
}

function newEntryId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

const STORAGE_PREFIX = "mma:roster:";
const storageKey = (entry: string) => `${STORAGE_PREFIX}${entry}`;

/** `at`: when it was written, to keep only the latest visits (none before 7-dic-2026). */
type Saved = { lastPage: number; items: RosterItem[]; at?: number };

function readSaved(entry: string): Saved | null {
  try {
    const raw = sessionStorage.getItem(storageKey(entry));
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    return Array.isArray(saved.items) && Number.isInteger(saved.lastPage) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Removes the saved visits beyond the latest `keep` (this one never: it is
 * written right after). One key per visit and nothing removed them: a busy tab
 * would fill sessionStorage, and then every setItem of the site fails (second
 * review, 7-dic-2026).
 */
function pruneSaved(current: string, keep: number) {
  const others: { key: string; at: number }[] = [];
  for (let i = 0; i < sessionStorage.length; i++) {
    const key = sessionStorage.key(i);
    if (!key?.startsWith(STORAGE_PREFIX) || key === storageKey(current)) continue;
    let at = 0;
    try {
      const value = (JSON.parse(sessionStorage.getItem(key) ?? "null") as Saved | null)?.at;
      if (typeof value === "number" && Number.isFinite(value)) at = value;
    } catch {
      // unreadable: the oldest
    }
    others.push({ key, at });
  }
  for (const key of rosterEntriesToDrop(others, keep)) sessionStorage.removeItem(key);
}

function writeSaved(entry: string, saved: Saved) {
  const value = JSON.stringify({ ...saved, at: Date.now() });
  try {
    pruneSaved(entry, ROSTER_SAVED_VISITS - 1);
    sessionStorage.setItem(storageKey(entry), value);
  } catch {
    // Full: the other visits go, this one is the one the reader is on.
    try {
      pruneSaved(entry, 0);
      sessionStorage.setItem(storageKey(entry), value);
    } catch {
      // private mode or still full: the button still works, only the way back forgets
    }
  }
}

/**
 * The new cards go where the button was, so the page should stay still. But
 * with the reader at the end of the page the button is at the top of the screen
 * and no card is in view: Chrome anchors the scroll to the first thing it sees,
 * the button's own block, and follows it 24 cards down (2,198 px at 1440x900,
 * the focus on a card out of sight; second review, 7-dic-2026). Scroll
 * anchoring is off for the frame that inserts them: nothing above the screen
 * changes, so there is nothing for it to keep in place.
 */
function holdScrollAnchor() {
  const style = document.documentElement.style;
  const before = style.overflowAnchor;
  style.overflowAnchor = "none";
  requestAnimationFrame(() => requestAnimationFrame(() => (style.overflowAnchor = before)));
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
};

export function RosterList({
  children,
  filters,
  page,
  totalPages,
  listTotal,
  initialShown,
  initialIds,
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
  const countRef = useRef<HTMLSpanElement>(null);
  // Where the focus goes after a load (Codex's review, 7-dic-2026). The new
  // cards land BEFORE the button: with the focus left on it, Tab went on to the
  // pages and skipped them. So it moves to the first new card — it sits where
  // the button was, in view, and preventScroll keeps the page still; a screen
  // reader reads its name and Tab goes on through the new ones, back to the
  // button. With nothing new and no button any more (an empty page: the list
  // shrank), to the count «Mostrando N de T», never to the void.
  const focusAfter = useRef<number | "count" | null>(null);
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
    const tag = entryTag();
    const saved = tag?.list === listKey ? readSaved(tag.entry) : null;
    if (saved && saved.lastPage > page) {
      // What this history entry had appended lives in sessionStorage, which the
      // server never sees: there is nothing to render it from before the
      // effect, and a layout effect puts it back before the first paint (and
      // before the browser gives the scroll back), like use-live-now.ts.
      // The first page came fresh from the server and the saved ones are from
      // another moment: if the list moved in between, they may repeat somebody
      // already on it (second review, 7-dic-2026).
      const restored = freshItems(saved.items, initialIds);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setItems(restored);
      setLastPage(saved.lastPage);
      setShown(initialShown + restored.length);
    }
    setReady(true);
  }, [listKey, page, initialShown, initialIds, setShown]);

  useEffect(() => {
    const target = focusAfter.current;
    if (target == null) return;
    focusAfter.current = null;
    const el =
      target === "count"
        ? countRef.current
        : gridRef.current?.querySelectorAll<HTMLAnchorElement>(":scope > li > a")[target];
    el?.focus({ preventScroll: true });
  }, [items, lastPage]);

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
      holdScrollAnchor();
      setItems(nextItems);
      setLastPage(nextLast);
      setShown(initialShown + nextItems.length);
      // This entry's own id (made on its first load): another visit to the same URL has another.
      const tag = entryTag();
      const entry = tag?.list === listKey ? tag.entry : newEntryId();
      writeSaved(entry, { lastPage: nextLast, items: nextItems });
      tagEntry({ list: listKey, entry });
      if (added.length) focusAfter.current = before;
      else if (nextLast >= totalPages) focusAfter.current = "count";
    } catch {
      if (!stale()) setError(true);
    } finally {
      // The new list already reset `loading`: only its own request touches it.
      if (inFlight.current === controller) {
        inFlight.current = null;
        setLoading(false);
      }
    }
  }, [loading, lastPage, filters, items, initialIds, totalPages, setShown, initialShown, listKey]);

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
            // Disabled until hydrated: before that a click would do nothing.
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
          <span className="more__count" data-testid="roster-more-count" ref={countRef} tabIndex={-1}>
            Mostrando {formatCount(count.shown)} de {formatCount(count.total)}
          </span>
          {totalPages > 1 ? (
            <>
              <span className="more__count" aria-hidden="true">
                ·
              </span>
              <details className="more__pages" open={page > 1 || undefined}>
                <summary>o ve por páginas</summary>
                {/* From the LAST page on screen: after two loads «Siguiente» is
                    page 4, not a page 2 already in view (Codex's review). The
                    server renders it with the first page: the same links. */}
                <RosterPagination
                  page={lastPage}
                  totalPages={totalPages}
                  createHref={(next) => rosterHref(filters, next)}
                />
              </details>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
