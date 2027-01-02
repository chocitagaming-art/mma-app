// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// [p-5] cameBackHere(): Back, Forward and a reload against a new arrival (review
// of 14-dic-2026). In the browser: e2e/atras-almohadilla.spec.ts.

type NavHistory = typeof import("./nav-history");
let nav: NavHistory;

const loadAs = (type: string) =>
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type } as unknown as PerformanceEntry]);
/** A link: the router pushes the entry and the page shows. */
const link = (path: string) => {
  window.history.pushState({}, "", path);
  nav.trackVisit(new URL(path, window.location.href).pathname);
};
/** Back/Forward up to the moment the router shows the page. */
const pop = (path: string) => {
  window.history.replaceState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
};

beforeEach(async () => {
  vi.resetModules();
  sessionStorage.clear();
  window.history.replaceState({}, "", "/como-predecimos");
  nav = await import("./nav-history");
});
afterEach(() => vi.restoreAllMocks());

describe("arrivedFromTheSite", () => {
  it("not for the page the document loaded, nor for a jump inside it; yes after a link", () => {
    loadAs("navigate");
    expect(nav.arrivedFromTheSite()).toBe(false);
    nav.trackVisit("/como-predecimos");
    pop("/como-predecimos#punto-8");
    nav.trackVisit("/como-predecimos");
    expect(nav.arrivedFromTheSite()).toBe(false);
    link("/eventos/1105#historial");
    expect(nav.arrivedFromTheSite()).toBe(true);
  });
});

describe("cameBackHere", () => {
  it("a link → a new arrival; Back to it → came back", () => {
    loadAs("navigate");
    nav.trackVisit("/como-predecimos");
    expect(nav.cameBackHere()).toBe(false);
    link("/eventos/1105#historial");
    expect(nav.cameBackHere()).toBe(false);
    link("/");
    pop("/eventos/1105#historial");
    nav.trackVisit("/eventos/1105");
    expect(nav.cameBackHere()).toBe(true);
  });

  it("the same link again after a Back → a new arrival again", () => {
    loadAs("navigate");
    nav.trackVisit("/eventos/1105");
    link("/como-predecimos");
    pop("/eventos/1105");
    nav.trackVisit("/eventos/1105");
    pop("/como-predecimos");
    nav.trackVisit("/como-predecimos");
    link("/eventos/1105#historial");
    expect(nav.cameBackHere()).toBe(false);
  });

  it("a jump to a #… of the page (it fires popstate too), then a link → a new arrival", () => {
    loadAs("navigate");
    nav.trackVisit("/como-predecimos");
    pop("/como-predecimos#punto-8");
    link("/eventos/1105#historial");
    expect(nav.cameBackHere()).toBe(false);
  });

  it.each([
    ["navigate", false],
    ["reload", true],
    ["back_forward", true],
  ])("a full page load of type %s → %s, also before the header has run", (type, expected) => {
    loadAs(type);
    expect(nav.cameBackHere()).toBe(expected);
    nav.trackVisit("/eventos/1105");
    expect(nav.cameBackHere()).toBe(expected);
    link("/");
    expect(nav.cameBackHere()).toBe(false);
  });
});
