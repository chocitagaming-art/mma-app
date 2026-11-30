"use client";

import { useEffect, useState, type ComponentType } from "react";

// Vercel Analytics (cookieless), mounted right after hydration instead of with
// it (Lighthouse, 30-nov, plan goal 5: «0 KB of new JS in the root layout»).
// Its client code (~3.6 KB) was one of the root layout's entry chunks, which
// every page must download before it can hydrate; it paints nothing and only
// injects /_vercel/insights/script.js, which was deferred already. Now it is
// its own chunk, requested by this effect. The first page view is reported the
// moment it mounts, as before, and every client navigation after that.
//
// CSP: the chunk is loaded by Next's runtime (a script signed with the nonce),
// and 'strict-dynamic' extends that trust to what it inserts, the same as when
// <Analytics /> sat in the layout (see the comment there).
export function AnalyticsLazy() {
  const [Analytics, setAnalytics] = useState<ComponentType | null>(null);
  useEffect(() => {
    // A function in setState is an updater: wrap the component in one.
    void import("@vercel/analytics/next").then((m) => setAnalytics(() => m.Analytics));
  }, []);
  return Analytics ? <Analytics /> : null;
}
