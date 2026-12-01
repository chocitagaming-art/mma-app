// s3: how AutoRefresh (/en-vivo) waits after a failed refresh. Pure on
// purpose: vitest runs in `node`, so the client's policy is tested here.

export const MAX_DELAY_SECONDS = 120;

// Consecutive plain failures (network down, 504, base down) before falling
// back ONCE to router.refresh(): 20 + 40 + 80 + 120 + 120 s ≈ 6,5 min.
export const FALLBACK_AFTER_FAILURES = 5;

// Seconds until the next attempt: the base after a success, then doubling up
// to MAX_DELAY_SECONDS (never below the base: the pre-event's 90 s base gives
// 90, 120, 120…).
export function nextDelay(failures: number, baseSeconds: number): number {
  if (!Number.isFinite(failures) || failures <= 0) {
    return baseSeconds;
  }
  const grown = baseSeconds * 2 ** Math.min(failures, 10);
  return Math.max(baseSeconds, Math.min(grown, MAX_DELAY_SECONDS));
}

// When to give up on the Server Action and use router.refresh() once:
//   · UnrecognizedActionError: the tab is from an older deployment and its
//     action no longer exists; retrying it would say «Sin conexión» all night.
//     router.refresh() brings the new deployment (Next does a full load when
//     the build changed), which is the cure for that.
//   · FALLBACK_AFTER_FAILURES in a row, in case the action itself is the
//     broken piece. Only once: if that also fails, Next may reload the page,
//     and doing it in a loop is exactly the bug s3 fixes.
export function shouldFallBack({
  failures,
  unrecognizedAction,
  alreadyFellBack,
}: {
  failures: number;
  unrecognizedAction: boolean;
  alreadyFellBack: boolean;
}): boolean {
  if (alreadyFellBack) {
    return false;
  }
  return unrecognizedAction || failures >= FALLBACK_AFTER_FAILURES;
}
