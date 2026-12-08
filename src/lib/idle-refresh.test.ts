import { describe, expect, it } from "vitest";

import { IDLE_REFRESH_MS, idleRefreshDelay, idleWakeAt, WAKE_SLACK_MS } from "@/lib/idle-refresh";
import { LIVE_EARLY_MARGIN_MS, PRE_WINDOW_MS } from "@/lib/live-event";

// [d-20] Inventory of 8-dic-2026, finding 4: /en-vivo with no event never
// refreshed itself (AutoRefresh only lives inside LiveHead), so «se enciende
// sola» was only true after a reload. Now, cheaply: every IDLE_REFRESH_MS while
// the tab is visible, at once on coming back to it if that is due, and at the
// exact instants the page changes by itself (the previa, 24 h before the first
// block; the live, 30 min before).

const first = Date.parse("2026-12-12T22:00:00Z");
const times = { eventDate: "2026-12-12", earlyPrelimsTime: "2026-12-12 22:00:00+00", prelimsTime: null, startTime: "2026-12-13 02:00:00+00" };

describe("idleWakeAt", () => {
  it("a week before: the previa's instant (24 h before the first block)", () => {
    expect(idleWakeAt(times, first - 7 * 86_400_000)).toBe(first - PRE_WINDOW_MS);
  });
  it("inside the previa's day: the live's instant (30 min before)", () => {
    expect(idleWakeAt(times, first - 3_600_000)).toBe(first - LIVE_EARLY_MARGIN_MS);
  });
  it("both passed, or no time, or no event: null", () => {
    expect(idleWakeAt(times, first)).toBeNull();
    expect(idleWakeAt({ ...times, earlyPrelimsTime: null, startTime: null }, first - 86_400_000)).toBeNull();
    expect(idleWakeAt(null, first)).toBeNull();
  });
});

describe("idleRefreshDelay", () => {
  const now = 1_000_000_000;
  it("every few minutes, never more often", () => {
    expect(IDLE_REFRESH_MS).toBe(5 * 60_000);
    expect(idleRefreshDelay(now, now, null)).toBe(IDLE_REFRESH_MS);
    expect(idleRefreshDelay(now, now - 60_000, null)).toBe(IDLE_REFRESH_MS - 60_000);
  });
  it("overdue (the tab was hidden): now", () => {
    expect(idleRefreshDelay(now, now - IDLE_REFRESH_MS - 1, null)).toBe(0);
  });
  it("a wake-up sooner than the period: just after it", () => {
    expect(idleRefreshDelay(now, now, now + 30_000)).toBe(30_000 + WAKE_SLACK_MS);
  });
  it("a wake-up later than the period does not stretch it", () => {
    expect(idleRefreshDelay(now, now, now + 3_600_000)).toBe(IDLE_REFRESH_MS);
  });
  it("a wake-up passed since the last refresh: now", () => {
    expect(idleRefreshDelay(now, now - 60_000, now - 30_000)).toBe(0);
  });
  it("a wake-up passed before the last refresh changes nothing", () => {
    expect(idleRefreshDelay(now, now - 60_000, now - 90_000)).toBe(IDLE_REFRESH_MS - 60_000);
  });
});

describe("wiring", () => {
  it("/en-vivo mounts IdleRefresh only in the «sin» branch, beside LiveIdle", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/en-vivo/page.tsx", "utf8");
    const sin = src.slice(src.indexOf('if (view.state === "sin"'), src.indexOf("// The main event fell"));
    expect(sin).toContain("<IdleRefresh");
    expect(src.match(/<IdleRefresh/g)).toHaveLength(1);
  });
  it("IdleRefresh refreshes on a visible tab only, and on coming back to it", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/live/idle-refresh.tsx", "utf8");
    expect(src).toContain('"use client"');
    expect(src).toContain("visibilitychange");
    expect(src).toContain('document.visibilityState === "visible"');
    expect(src).toContain("router.refresh()");
  });
});
