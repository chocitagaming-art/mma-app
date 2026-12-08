import { firstSegmentStart, LIVE_EARLY_MARGIN_MS, PRE_WINDOW_MS, type LiveEventTimes } from "@/lib/live-event";

// [d-20] /en-vivo with no event («La sala») refreshes itself, cheaply
// (inventory of 8-dic-2026, finding 4). Pure arithmetic here; the client
// island is components/live/idle-refresh.tsx. Nothing of the live night uses
// this: from the previa on, LiveHead's AutoRefresh (20 s / 90 s) takes over.

/** While the tab is visible, one refresh every five minutes: the room changes by the day, not by the second. */
export const IDLE_REFRESH_MS = 5 * 60_000;

/** A wake-up is aimed a few seconds past its instant, so the server already sees the new phase. */
export const WAKE_SLACK_MS = 5_000;

/**
 * The next instant the page changes by itself (lib/live-event.ts,
 * resolveLivePhase): the previa opens PRE_WINDOW_MS before the first block,
 * the live LIVE_EARLY_MARGIN_MS before it. null when both have passed or the
 * card has no time yet.
 */
export function idleWakeAt(times: LiveEventTimes | null, nowMs: number): number | null {
  const first = times ? firstSegmentStart(times) : null;
  if (!first) return null;
  const next = [first.getTime() - PRE_WINDOW_MS, first.getTime() - LIVE_EARLY_MARGIN_MS].find((t) => t > nowMs);
  return next ?? null;
}

/**
 * Milliseconds until the next refresh: the period since the last one, or just
 * after a wake-up if it comes sooner; 0 when overdue, or when a wake-up has
 * passed since the last refresh (the tab was hidden through it).
 */
export function idleRefreshDelay(nowMs: number, lastMs: number, wakeAt: number | null): number {
  if (wakeAt != null && wakeAt > lastMs && wakeAt <= nowMs) return 0;
  const byPeriod = lastMs + IDLE_REFRESH_MS - nowMs;
  const byWake = wakeAt != null && wakeAt > nowMs ? wakeAt - nowMs + WAKE_SLACK_MS : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(byPeriod, byWake));
}
