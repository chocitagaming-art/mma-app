// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { HashHistory } from "./hash-history";

// [p-5] Which click lends its history state to the next «hashchange» (second
// review of 14-dic-2026). In the browser: e2e/atras-almohadilla.spec.ts.

const ORIGIN = { __NA: true, tree: "como-predecimos" };

function click(href: string) {
  const a = document.createElement("a");
  a.href = href;
  // As next/link does: the native jump is cancelled, the router navigates.
  a.addEventListener("click", (e) => e.preventDefault());
  document.body.append(a);
  a.click();
  a.remove();
}

/** The entry the browser makes by itself: new address, no state. */
function nativeEntry(href: string) {
  window.history.replaceState(null, "", href);
  window.dispatchEvent(new Event("hashchange"));
}

beforeEach(() => {
  window.history.replaceState(ORIGIN, "", "/como-predecimos");
  render(<HashHistory />);
});
afterEach(cleanup);

describe("HashHistory", () => {
  it("a jump inside the page: the new entry gets the state of this page", () => {
    click("/como-predecimos#punto-8");
    nativeEntry("/como-predecimos#punto-8");
    expect(window.history.state).toEqual(ORIGIN);
  });

  it("a link to a #… of ANOTHER page never lends this page's state to it", () => {
    click("/eventos/1105#historial");
    // The router got there; later the reader types the same #… by hand.
    window.history.replaceState({ __NA: true, tree: "evento" }, "", "/eventos/1105");
    nativeEntry("/eventos/1105#historial");
    expect(window.history.state).not.toEqual(ORIGIN);
  });
});
