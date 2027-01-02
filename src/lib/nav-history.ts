// In-site navigation history of this tab (r-2, owner's review of 30-nov-2026).
//
// Installed as an app (PWA) the site has no browser back button: the page's own
// «Volver» is the only way back, so it must return to where the reader came
// from, not to a fixed parent. The browser does not tell a page whether the
// entry behind it belongs to this site, so the site keeps its own list of the
// pages visited in this tab (sessionStorage: per tab, survives a reload).
//
// The «Volver» link keeps its fixed href (direct entry, no JS, open in a new
// tab): it only turns into a real «back» when canGoBack() says there is an
// in-site page behind.

export const NAV_HISTORY_KEY = "mma:nav-history";
const MAX_ENTRIES = 50;

type VisitContext = {
  // The first render of a full page load (typed URL, reload, link from outside).
  firstLoad: boolean;
  // That full load came from another site: what is behind is not ours.
  externalReferrer: boolean;
};

export function recordVisit(stack: readonly string[], path: string, ctx: VisitContext): string[] {
  if (ctx.firstLoad && ctx.externalReferrer) return [path];
  if (stack.at(-1) === path) return [...stack];
  // Back to the page right behind (browser back, or our own «Volver»): pop.
  if (stack.at(-2) === path) return stack.slice(0, -1);
  if (ctx.firstLoad && stack.length === 0) return [path];
  return [...stack, path].slice(-MAX_ENTRIES);
}

export function canGoBack(stack: readonly string[]): boolean {
  return stack.length > 1;
}

// ── The tab's store (client only) ───────────────────────────────────────────

let current: string[] = [];
let loaded = false;
const listeners = new Set<() => void>();
// [p-5] Back and Forward: the pathname the browser's history asked for (null: no
// traversal on its way), and whether the page on screen came that way.
let poppedTo: string | null = null;
let cameBack = false;
// The page on screen was reached from another page of the site, without loading the document.
let inSite = false;

/** This full page load is a reload, or a back/forward that reloaded the document. */
function loadedAgain(): boolean {
  const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return entry?.type === "reload" || entry?.type === "back_forward";
}

// A jump to a #… of the same page fires «popstate» too, and changes no page: it
// must not pass for a Back when the next link is followed.
function onPopState() {
  poppedTo = window.location.pathname === current.at(-1) ? null : window.location.pathname;
}

/**
 * Did the reader come back to this page (Back, Forward or a reload) instead of
 * arriving at it? Then the browser gives him his place back, and the page must
 * not move him (components/evento/arrive-at-hash.tsx).
 */
export function cameBackHere(): boolean {
  return loaded ? cameBack : loadedAgain();
}

/**
 * Did the reader get here from another page of the site? Then the scroll a page
 * finds when it mounts can still be the other page's, and says nothing about
 * where he is in this one.
 */
export function arrivedFromTheSite(): boolean {
  return inSite;
}

function read(): string[] {
  try {
    const raw = sessionStorage.getItem(NAV_HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function write(stack: string[]) {
  try {
    sessionStorage.setItem(NAV_HISTORY_KEY, JSON.stringify(stack));
  } catch {
    // Private mode or storage blocked: the list still lives in memory.
  }
}

// Called by the header on every pathname change.
export function trackVisit(path: string) {
  const firstLoad = !loaded;
  if (!loaded) {
    current = read();
    loaded = true;
    window.addEventListener("popstate", onPopState);
  }
  let externalReferrer = false;
  if (firstLoad) {
    // A reload, or a back/forward that reloaded the document, keeps the tab's
    // list: document.referrer still names whatever opened the tab long ago.
    const kept = loadedAgain();
    cameBack = kept;
    try {
      externalReferrer =
        !kept && (document.referrer === "" || new URL(document.referrer).origin !== location.origin);
    } catch {
      externalReferrer = !kept;
    }
  } else if (path !== current.at(-1)) {
    inSite = true;
    cameBack = poppedTo === path;
    poppedTo = null;
  }
  const next = recordVisit(current, path, { firstLoad, externalReferrer });
  current = next;
  write(next);
  listeners.forEach((l) => l());
}

export function subscribeNavHistory(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canGoBackNow(): boolean {
  return canGoBack(current);
}
