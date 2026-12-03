import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { stopOnFold } from "@/lib/stop-on-fold";

// Codex (3-dic, night): /en-vivo folds the weigh-in into a <details> from the
// fight on (s22, WEIGH_IN_OPEN). Someone plays the weigh-in video, then folds
// it (or the night moves to «combate» and the page closes it): a closed
// <details> only HIDES its content, so the YouTube iframe stayed mounted and
// kept SOUNDING, out of sight. Folding must take the facade back to its poster.
//
// No DOM in this project's vitest (environment "node", no jsdom): the wiring
// is a pure helper over EventTarget, which Node has, and the facade is read as
// source to prove it calls it (the repo's *-callsites pattern).

/** A <details> stand-in: an EventTarget with `open`, as the browser's. */
class FakeDetails extends EventTarget {
  constructor(public open: boolean) {
    super();
  }
  /** The browser fires «toggle» after `open` changes (by the user or by React). */
  fold() {
    this.open = false;
    this.dispatchEvent(new Event("toggle"));
  }
  unfold() {
    this.open = true;
    this.dispatchEvent(new Event("toggle"));
  }
}

/** The iframe: what matters is its closest <details>. */
const iframeIn = (details: FakeDetails | null) =>
  ({ closest: (sel: string) => (sel === "details" ? details : null) }) as unknown as Element;

describe("stopOnFold: a folded <details> stops the in-place player", () => {
  it("open and playing → fold → the player is told to stop (no iframe stays mounted)", () => {
    const details = new FakeDetails(true);
    let playing = true;
    stopOnFold(iframeIn(details), () => {
      playing = false;
    });
    expect(playing).toBe(true);
    details.fold();
    expect(playing).toBe(false);
  });

  it("opening again does not stop it (only folding does)", () => {
    const details = new FakeDetails(true);
    let stops = 0;
    stopOnFold(iframeIn(details), () => stops++);
    details.unfold();
    expect(stops).toBe(0);
  });

  // Codex (3-dic, tarde): if the <details> is ALREADY folded when the listener
  // is registered, its «toggle» has already fired and nothing would ever stop
  // the iframe. A folded <details> at start means: stop now.
  it("already folded when it starts listening → it stops at once", () => {
    const details = new FakeDetails(false);
    let stops = 0;
    stopOnFold(iframeIn(details), () => stops++);
    expect(stops).toBe(1);
  });

  it("the page closing it (previa → combate, React sets open=false) stops it too", () => {
    const details = new FakeDetails(true);
    let stops = 0;
    stopOnFold(iframeIn(details), () => stops++);
    details.open = false;
    details.dispatchEvent(new Event("toggle"));
    expect(stops).toBe(1);
  });

  it("the cleanup removes the listener (the player already stopped, or unmounted)", () => {
    const details = new FakeDetails(true);
    let stops = 0;
    const cleanup = stopOnFold(iframeIn(details), () => stops++);
    cleanup();
    details.fold();
    expect(stops).toBe(0);
  });

  it("outside any <details> (the event page, a fight page) it does nothing", () => {
    let stops = 0;
    const cleanup = stopOnFold(iframeIn(null), () => stops++);
    expect(stops).toBe(0);
    expect(() => cleanup()).not.toThrow();
    expect(() => stopOnFold(null, () => stops++)()).not.toThrow();
  });
});

describe("YouTubeFacade wires it on the in-place iframe", () => {
  const src = readFileSync(fileURLToPath(new URL("../components/youtube-facade.tsx", import.meta.url)), "utf8");

  it("imports stopOnFold and calls it on the iframe, resetting `playing`", () => {
    expect(src).toMatch(/import \{ stopOnFold \} from "@\/lib\/stop-on-fold";/);
    expect(src).toMatch(/stopOnFold\(iframeRef\.current, \(\) => setPlaying\(false\)\)/);
  });
});
