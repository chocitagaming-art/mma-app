"use server";

import { refresh } from "next/cache";

import { loadLiveSnapshot } from "@/lib/live-snapshot";

// s3: AutoRefresh's refresh of /en-vivo. Before, it was router.refresh(), and
// when that RSC request failed (network down, a 504 HTML from Vercel, a new
// deployment) Next 16 fell back to a FULL page load: the YouTube iframe was
// destroyed, and offline the service worker served /offline.
//
// From a Server Action a failure is a rejected promise or { ok: false } the
// client can catch: no fallback to a page load. And the page is only
// re-rendered (refresh()) when the strict load works, base probe and the
// uncached live queries included, so a hiccup never paints a page that goes
// backwards nor lands in error.tsx.
export async function refrescarDirecto(): Promise<{ ok: boolean }> {
  try {
    await loadLiveSnapshot(new Date(), { strict: true });
  } catch (error) {
    console.error("refrescarDirecto: strict load failed, page not refreshed:", error);
    return { ok: false };
  }
  refresh();
  return { ok: true };
}
