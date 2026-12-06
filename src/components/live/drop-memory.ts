import type { BoutLiveState } from "@/lib/live-event";

// «LO QUE CAE» (tanda 6b, piece B11; plan-t6 F8, critica-plan-t6 P0-4).
//
// A result only falls (the duel's seal drops, the row pops) for a visitor who
// SAW that fight on (`live`) or sealing in this tab. A cold load of a finished
// fight never animates: the page just shows the final frame.
//
// The memory lives in sessionStorage (per tab, gone when the tab closes), and
// every access is wrapped: private mode, blocked site data or a full quota
// mean «nothing falls», never an error on the live page.
//
// Dependency-free on purpose (a type-only import): ResultDrop is a client
// island and must not drag lib/format.ts or brand code into the bundle. No DOM
// globals either: the DOM part takes its root as an argument, so it is tested
// in node with fakes (vitest has no DOM here).

/** What this visitor last saw of a fight. */
export type SeenState = BoutLiveState;

/** One fight as ResultDrop gets it from the server: its id and its state now. */
export type SeenRow = { fightId: number; state: BoutLiveState };

export const DROP_MEMORY_KEY = "mma:en-vivo:visto";

/**
 * How long data-cae stays on: the longest beat of directo-cae.css (the row's
 * fade, 900 ms of delay + 560 ms; the seal's third plate, 820 + 620 ms) plus
 * margin. Then it goes, so a later re-insertion of the node cannot replay it.
 */
export const DROP_MS = 2000;

/** The player and the media: data-cae never goes on them nor on anything that holds them. */
export const PLAYER_SELECTOR = "[data-turn],[data-live-slot],.tvw,.screen,iframe,video";

const STATES: ReadonlySet<string> = new Set<BoutLiveState>(["finished", "sealing", "live", "next", "pending"]);

/** Does this result fall for this visitor? Only when it ends under their eyes. */
export function decideDrop(prev: SeenState | undefined, now: BoutLiveState): boolean {
  return now === "finished" && (prev === "live" || prev === "sealing");
}

export type DropStorage = Pick<Storage, "getItem" | "setItem">;

/** The memory, validated: anything odd (bad JSON, unknown states) is dropped, never trusted. */
export function readSeen(storage: DropStorage | null | undefined): Record<string, SeenState> {
  if (!storage) return {};
  let raw: string | null;
  try {
    raw = storage.getItem(DROP_MEMORY_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
  const out: Record<string, SeenState> = {};
  let bad = false;
  for (const [id, state] of Object.entries(parsed)) {
    if (typeof state === "string" && STATES.has(state)) out[id] = state as SeenState;
    else bad = true;
  }
  // a memory with anything odd in it is not trusted at all
  return bad ? {} : out;
}

/**
 * Reads what this visitor saw, decides which fights fall now, and remembers
 * tonight's states (only these fights: the memory never grows without end).
 * Returns the ids that fall. Never throws.
 */
export function rememberAndDrop(storage: DropStorage | null | undefined, rows: readonly SeenRow[]): number[] {
  const seen = readSeen(storage);
  const drops = rows.filter((r) => decideDrop(seen[String(r.fightId)], r.state)).map((r) => r.fightId);
  if (storage) {
    const next: Record<string, SeenState> = {};
    for (const r of rows) next[String(r.fightId)] = r.state;
    try {
      storage.setItem(DROP_MEMORY_KEY, JSON.stringify(next));
    } catch {
      // full or blocked: next time nothing falls, which is the safe side
    }
  }
  return drops;
}

// ---------------------------------------------------------------- the targets

/** The little of an Element that marking needs (a fake in the tests). */
export type DropNode = Pick<Element, "matches" | "querySelector" | "setAttribute" | "removeAttribute">;
export type DropRoot = { querySelector(selector: string): DropNode | null };

/** On the player, or holding it (an ancestor of the video): never marked. */
function touchesPlayer(el: DropNode): boolean {
  return el.matches(PLAYER_SELECTOR) || el.querySelector(PLAYER_SELECTOR) != null;
}

/**
 * Where data-cae goes for a fight that falls: its row (LiveBoutRow's `.fr`,
 * inside `li[data-fight]`), and the duel when the fight is the one in focus.
 * Never the player nor an ancestor of it.
 */
export function dropTargets(root: DropRoot, fightId: number, inDuel: boolean): DropNode[] {
  const found = [root.querySelector(`li[data-fight="${fightId}"] > .fr`)];
  if (inDuel) found.push(root.querySelector(".duel"));
  return found.filter((el): el is DropNode => el != null && !touchesPlayer(el));
}

/** Data-cae on the targets of each fight that falls; returns what takes it off again. */
export function markDrops(root: DropRoot, marks: readonly DropMark[]): () => void {
  const marked: DropNode[] = [];
  for (const { fightId, inDuel } of marks) {
    for (const el of dropTargets(root, fightId, inDuel)) {
      el.setAttribute("data-cae", String(fightId));
      marked.push(el);
    }
  }
  return () => {
    for (const el of marked) el.removeAttribute("data-cae");
  };
}

// ------------------------------------------------- one pass of the island

/** One string per set of states: ResultDrop's effect dependency. */
export const rowsKey = (rows: readonly SeenRow[]): string => rows.map((r) => `${r.fightId}:${r.state}`).join(",");

/** The rows back from rowsKey (so the effect depends on a string, not on a fresh array). */
export function rowsFromKey(key: string): SeenRow[] {
  if (!key) return [];
  return key.split(",").map((part) => {
    const [id, state] = part.split(":");
    return { fightId: Number(id), state: state as BoutLiveState };
  });
}

/** What the last pass decided, and for which inputs (the states AND the focus). */
export type DropCache = { key: string; drops: number[] };
/** One fight to mark: its row, and the duel too when it is the one in focus. */
export type DropMark = { fightId: number; inDuel: boolean };

/**
 * One pass of ResultDrop's layout effect, without the DOM: decides (or reuses
 * the decision of the previous pass with the same inputs) and says what to mark.
 */
export function planDrop(
  prev: DropCache | null,
  rows: readonly SeenRow[],
  focusId: number | null,
  storage: DropStorage | null | undefined,
  reduced: boolean,
): { cache: DropCache; marks: DropMark[] } {
  // The focus is part of the key: a new focus over the same states (resultado →
  // entre at resultUntil, D9b: ~5 min) asks the memory again, which says finished →
  // finished, so nothing replays. StrictMode's double run keeps the same key.
  const key = `${rowsKey(rows)}|${focusId ?? ""}`;
  const cache = prev?.key === key ? prev : { key, drops: rememberAndDrop(storage, rows) };
  const marks = reduced ? [] : cache.drops.map((fightId) => ({ fightId, inDuel: fightId === focusId }));
  return { cache, marks };
}
