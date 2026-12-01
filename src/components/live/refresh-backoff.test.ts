import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  FALLBACK_AFTER_FAILURES,
  MAX_DELAY_SECONDS,
  nextDelay,
  shouldFallBack,
} from "@/components/live/refresh-backoff";

// s3: a failed refresh of /en-vivo must not reload the page nor cut the video.
// The client retries with a growing wait (20 → 40 → 80 → 120 s) and, only
// when the tab is from an older deployment or the failures pile up, falls back
// ONCE to router.refresh().

describe("nextDelay", () => {
  it("live: 20, 40, 80, 120 and then stays at 120", () => {
    expect([0, 1, 2, 3, 4, 5].map((failures) => nextDelay(failures, 20))).toEqual([
      20, 40, 80, 120, 120, 120,
    ]);
  });

  it("after a success (0 failures) it is back to the base", () => {
    expect(nextDelay(0, 20)).toBe(20);
  });

  it("pre-event: the base is 90 and the cap is still 120", () => {
    expect([0, 1, 2].map((failures) => nextDelay(failures, 90))).toEqual([90, 120, 120]);
  });

  it("a base above the cap is never shortened", () => {
    expect(nextDelay(3, 300)).toBe(300);
  });

  it("nonsense input falls back to the base, never to 0 or NaN", () => {
    expect(nextDelay(-1, 20)).toBe(20);
    expect(nextDelay(Number.NaN, 20)).toBe(20);
    expect(MAX_DELAY_SECONDS).toBe(120);
  });
});

describe("shouldFallBack", () => {
  it("an unrecognized action (tab from an older deploy) falls back at once", () => {
    expect(shouldFallBack({ failures: 1, unrecognizedAction: true, alreadyFellBack: false })).toBe(true);
  });

  it(`a plain failure only after ${FALLBACK_AFTER_FAILURES} in a row`, () => {
    expect(
      shouldFallBack({ failures: FALLBACK_AFTER_FAILURES - 1, unrecognizedAction: false, alreadyFellBack: false }),
    ).toBe(false);
    expect(
      shouldFallBack({ failures: FALLBACK_AFTER_FAILURES, unrecognizedAction: false, alreadyFellBack: false }),
    ).toBe(true);
  });

  it("ONCE: never again after it already fell back", () => {
    expect(shouldFallBack({ failures: 99, unrecognizedAction: true, alreadyFellBack: true })).toBe(false);
  });
});

// Static guard on the client component: vitest runs in `node`, with no DOM,
// so the component is checked by its source, like the other *-callsites tests.
describe("auto-refresh.tsx · source guard", () => {
  const source = readFileSync(
    fileURLToPath(new URL("./auto-refresh.tsx", import.meta.url)),
    "utf8",
  );

  it("never reloads the page", () => {
    expect(source).not.toMatch(/location\.reload/);
    expect(source).not.toMatch(/window\.location\s*=/);
  });

  it("refreshes through the Server Action, not router.refresh()", () => {
    expect(source).toMatch(/from "@\/app\/en-vivo\/actions"/);
    expect(source).toMatch(/refrescarDirecto\(\)/);
  });

  it("router.refresh() appears exactly once: the one-time fallback", () => {
    expect(source.match(/router\.refresh\(/g) ?? []).toHaveLength(1);
    expect(source).toMatch(/shouldFallBack\(/);
  });

  it("keeps the pause with the tab hidden", () => {
    expect(source).toMatch(/visibilityState/);
    expect(source).toMatch(/visibilitychange/);
  });

  it("the notice is a status region with the retry countdown", () => {
    expect(source).toMatch(/role="status"/);
    expect(source).toMatch(/Sin conexión con los datos/);
    expect(source).toMatch(/reintento en/);
  });
});
