import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

// cache-60s (tanda 6b, B13; docs/CLAUDE.md §6): getEventDetail and
// getFightDetail are cached for 60 s ON PURPOSE. During a live event they are
// where every result shows up and nothing revalidates them by tag, so a longer
// TTL leaves the web mute in the middle of the night.
//
// Two halves:
// - the TTL itself, read from what the modules REALLY pass to unstable_cache
//   (next/cache is mocked to record each call; the base is never touched);
// - /en-vivo's server chain (snapshot, extras, view, page, refresh action)
//   neither wraps them in another cache nor bypasses them with the uncached
//   readers.

type CacheCall = {
  fn: (...args: unknown[]) => unknown;
  keyParts: string[] | undefined;
  options: { revalidate?: number | false; tags?: string[] } | undefined;
  invoked: unknown[][];
};

const recorded = vi.hoisted(() => ({ calls: [] as CacheCall[] }));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: CacheCall["fn"], keyParts?: string[], options?: CacheCall["options"]) => {
    const call: CacheCall = { fn, keyParts, options, invoked: [] };
    recorded.calls.push(call);
    return async (...args: unknown[]) => {
      call.invoked.push(args);
      return null;
    };
  },
  revalidateTag: () => {},
  revalidatePath: () => {},
}));

vi.mock("@/lib/db", () => ({
  sql: async () => {
    throw new Error("cache-60s must never reach the base");
  },
}));

const events = await import("@/lib/queries/events");
const fights = await import("@/lib/queries/fights");

function cacheCall(key: string): CacheCall {
  const found = recorded.calls.filter((call) => call.keyParts?.join("|") === key);
  expect(found, `unstable_cache(…, ["${key}"]) should be called exactly once`).toHaveLength(1);
  return found[0];
}

describe("cache-60s: the TTL of the event and fight detail", () => {
  beforeEach(() => {
    for (const call of recorded.calls) call.invoked.length = 0;
  });

  it("getEventDetailCached: unstable_cache(getEventDetailUncached, [\"event-detail\"], { revalidate: 60, tags: [\"events\"] })", () => {
    const call = cacheCall("event-detail");
    expect(call.options?.revalidate).toBe(60);
    expect(call.options?.tags).toEqual(["events"]);
    expect(call.fn.name).toBe("getEventDetailUncached");
  });

  it("getFightDetailCached: unstable_cache(getFightDetailUncached, [\"fight-detail\"], { revalidate: 60, tags: [\"fights\"] })", () => {
    const call = cacheCall("fight-detail");
    expect(call.options?.revalidate).toBe(60);
    expect(call.options?.tags).toEqual(["fights"]);
    expect(call.fn.name).toBe("getFightDetailUncached");
  });

  it("getEventDetail and getFightDetail go THROUGH those 60 s caches", async () => {
    await events.getEventDetail(1100);
    await fights.getFightDetail(18724);
    expect(cacheCall("event-detail").invoked).toEqual([[1100]]);
    expect(cacheCall("fight-detail").invoked).toEqual([[18724]]);
  });
});

// [seg-5] unstable_cache does not join those who arrive as the entry expires:
// with 5,000 people, 596 reads of the event's page in 25 s instead of one.
describe("cache-60s: when they expire, one read for everybody", () => {
  it.each([
    ["lib/queries/events.ts", "getEventDetailUncached", "event-detail"],
    ["lib/queries/live.ts", "getLiveEventCandidateUncached", "live-event-candidate"],
  ])("🔴 %s: unstable_cache(sharedRead(0, %s), [\"%s\"])", (path, reader, key) => {
    expect(code(path).replace(/\s+/g, "")).toContain(`unstable_cache(sharedRead(0,${reader}),["${key}"]`);
  });
});

// ── /en-vivo's server chain ────────────────────────────────────────────────

const SRC = fileURLToPath(new URL("..", import.meta.url));

function source(path: string): string {
  return readFileSync(`${SRC}${path}`, "utf8");
}

// Only code: a comment may explain the rule («🪤 The 60 s cache … is NOT wrapped»).
function code(path: string): string {
  return source(path)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

const CHAIN = [
  "lib/live-snapshot.ts",
  "lib/live-extras.ts",
  "lib/live-view.ts",
  "app/en-vivo/page.tsx",
  "app/en-vivo/actions.ts",
];

describe("cache-60s: /en-vivo neither wraps nor bypasses them", () => {
  it.each(CHAIN)("%s: no unstable_cache, no «use cache», no cacheLife", (path) => {
    const text = code(path);
    expect(text).not.toMatch(/\bunstable_cache\b/);
    expect(text).not.toMatch(/["']use cache["']/);
    expect(text).not.toMatch(/\bcacheLife\b|\bcacheTag\b/);
  });

  it.each(CHAIN)("%s: never the uncached readers (getEventDetailUncached / getFightDetailUncached)", (path) => {
    expect(code(path)).not.toMatch(/get(Event|Fight)DetailUncached/);
  });

  it("loadLiveSnapshot reads the event through getEventDetail from @/lib/queries/events", () => {
    const text = code("lib/live-snapshot.ts");
    expect(text).toMatch(/import\s*\{[^}]*\bgetEventDetail\b[^}]*\}\s*from\s*["']@\/lib\/queries\/events["']/);
    expect(text).toMatch(/\bgetEventDetail\(candidate\.id\)/);
  });
});
