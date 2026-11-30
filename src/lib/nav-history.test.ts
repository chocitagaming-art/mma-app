import { describe, expect, it } from "vitest";

import { canGoBack, recordVisit } from "./nav-history";

// r-2 (owner's review, 30-nov-2026): installed as an app (PWA) there is no
// browser back button, so the page's own «Volver» is the only way back. It must
// go back to where the reader came from (Salón → ficha → Volver → Salón), and
// only fall back to its fixed parent when there is no in-site page behind.

describe("recordVisit", () => {
  it("a fresh tab starts with the page it opened", () => {
    expect(recordVisit([], "/fighters/1", { firstLoad: true, externalReferrer: false })).toEqual(["/fighters/1"]);
  });

  it("an in-site navigation pushes the new page", () => {
    expect(recordVisit(["/salon-de-la-fama"], "/fighters/1", { firstLoad: false, externalReferrer: false })).toEqual([
      "/salon-de-la-fama",
      "/fighters/1",
    ]);
  });

  it("going back to the previous page pops instead of pushing", () => {
    expect(
      recordVisit(["/salon-de-la-fama", "/fighters/1"], "/salon-de-la-fama", { firstLoad: false, externalReferrer: false }),
    ).toEqual(["/salon-de-la-fama"]);
  });

  it("a reload of the same page changes nothing", () => {
    expect(recordVisit(["/a", "/b"], "/b", { firstLoad: true, externalReferrer: false })).toEqual(["/a", "/b"]);
  });

  it("arriving from another site (Google, a shared link) starts over", () => {
    expect(recordVisit(["/a", "/b"], "/fighters/1", { firstLoad: true, externalReferrer: true })).toEqual(["/fighters/1"]);
  });

  it("never grows without limit", () => {
    let stack: string[] = [];
    for (let i = 0; i < 200; i++) stack = recordVisit(stack, `/p/${i}`, { firstLoad: false, externalReferrer: false });
    expect(stack.length).toBeLessThanOrEqual(50);
    expect(stack.at(-1)).toBe("/p/199");
  });
});

describe("canGoBack", () => {
  it("is false with only the current page", () => {
    expect(canGoBack(["/fighters/1"])).toBe(false);
    expect(canGoBack([])).toBe(false);
  });

  it("is true with an in-site page behind", () => {
    expect(canGoBack(["/salon-de-la-fama", "/fighters/1"])).toBe(true);
  });
});
