// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ArriveAtHash } from "./arrive-at-hash";

// crece-3 (2-ene-2027): the link of /como-predecimos left the reader halfway down
// the event half of the times. In the browser: e2e/como-predecimos.spec.ts.

const nav = vi.hoisted(() => ({ arrivedFromTheSite: vi.fn(), cameBackHere: vi.fn() }));
vi.mock("@/lib/nav-history", () => nav);

const jump = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  jump.mockClear();
  document.body.innerHTML = '<section id="historial"></section><div id="root"></div>';
  document.getElementById("historial")!.scrollIntoView = jump;
});
afterEach(() => vi.restoreAllMocks());

it.each([
  { from: "another page, its scroll still on", site: true, back: false, y: 7683, hash: "#historial", jumps: 1 },
  { from: "another page, at the top", site: true, back: false, y: 107, hash: "#historial", jumps: 1 },
  { from: "its address, at the top", site: false, back: false, y: 0, hash: "#historial", jumps: 1 },
  { from: "its address, already further down", site: false, back: false, y: 7683, hash: "#historial", jumps: 0 },
  { from: "Back", site: true, back: true, y: 300, hash: "#historial", jumps: 0 },
  { from: "another page, with no hash", site: true, back: false, y: 0, hash: "", jumps: 0 },
])("arriving from $from → $jumps jump(s)", async ({ site, back, y, hash, jumps }) => {
  nav.arrivedFromTheSite.mockReturnValue(site);
  nav.cameBackHere.mockReturnValue(back);
  window.history.replaceState({}, "", `/eventos/1105${hash}`);
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  const root = createRoot(document.getElementById("root")!);
  await act(async () => root.render(<ArriveAtHash id="historial" />));
  expect(jump).toHaveBeenCalledTimes(jumps);
  await act(async () => root.unmount());
});
