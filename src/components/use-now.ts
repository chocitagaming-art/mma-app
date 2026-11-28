"use client";

import { useEffect, useState } from "react";

// The current time for clocks and countdowns, refreshed every `everyMs`.
// null on the server and on the first client render, so what the server sends
// and what hydrates are identical (no hydration mismatch); the real time
// arrives right after mounting.
export function useNow(everyMs: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
