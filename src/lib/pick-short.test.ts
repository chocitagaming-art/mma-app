import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { monitorAfterRefresh, monitorShown, nextShortId, pickShort, pinnedShortId } from "@/lib/pick-short";

// [c-t6] The ticker's «▶ Shorts» picks its short BY ID, not by position. The
// list comes from the server (getUfcShorts) and comes again with every refresh
// of the page (/en-vivo re-renders every 20 s): when the UFC uploads a new
// short it arrives FIRST, and a monitor that kept a position (index 0, «the
// one after the first») would jump to another short under the visitor's eyes,
// and cut the one playing (the player is keyed by the short's id).

type Short = { id: string; title: string; thumbnail: string };
const short = (id: string): Short => ({ id, title: `Short ${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/hq.jpg` });

const A = short("aaaaaaaaaaa");
const B = short("bbbbbbbbbbb");
const C = short("ccccccccccc");
const NEW = short("nnnnnnnnnnn");

// Review of c-t6 (Codex, 9-dic): with the monitor open, a refresh that
// brought an empty list hid the button, the dialog and the short, but left
// `open` true and the blocker of the turn manager up: /en-vivo's broadcast
// stayed on its poster with no monitor on screen and nothing to close.
describe("monitorShown: the monitor is on screen only while open AND with a short", () => {
  it("open with shorts → shown", () => {
    expect(monitorShown([A, B], true)).toBe(true);
  });

  it("open, and the list comes back EMPTY → not shown (no blocker, no open state)", () => {
    expect(monitorShown([], true)).toBe(false);
  });

  it("closed → not shown, with or without shorts", () => {
    expect(monitorShown([A], false)).toBe(false);
    expect(monitorShown([], false)).toBe(false);
  });
});

describe("pickShort: the monitor's short, by its id", () => {
  it("no short chosen yet → the first one", () => {
    expect(pickShort([A, B, C], null)).toEqual({ short: A, index: 0 });
  });

  it("the chosen one is in the list → that one, wherever it is", () => {
    expect(pickShort([A, B, C], B.id)).toEqual({ short: B, index: 1 });
  });

  it("lista reordenada (llega uno nuevo delante) → el short abierto sigue siendo el mismo id", () => {
    // The visitor had B open (index 1). The refresh brings a new short in front.
    const before = pickShort([A, B, C], B.id);
    const after = pickShort([NEW, A, B, C], before.short.id);
    expect(after.short.id).toBe(B.id);
    expect(after.index).toBe(2);
  });

  it("el short abierto desaparece de la lista → el primero (its own id: the player goes, its poster shows)", () => {
    const picked = pickShort([NEW, A, C], B.id);
    expect(picked).toEqual({ short: NEW, index: 0 });
    // A different id than the open one: the player keyed by it unmounts.
    expect(picked.short.id).not.toBe(B.id);
  });
});

describe("nextShortId: «Siguiente», from the open short's id", () => {
  it("Siguiente con el id → el que va detrás", () => {
    expect(nextShortId([A, B, C], A.id)).toBe(B.id);
    expect(nextShortId([A, B, C], B.id)).toBe(C.id);
  });

  it("en el último → vuelta al primero", () => {
    expect(nextShortId([A, B, C], C.id)).toBe(A.id);
  });

  it("with a new short arrived in front, the one after the OPEN one (not after its old position)", () => {
    expect(nextShortId([NEW, A, B, C], A.id)).toBe(B.id);
  });

  it("nothing chosen yet → the second one (the first is the one shown)", () => {
    expect(nextShortId([A, B, C], null)).toBe(B.id);
  });

  it("the open one is gone → the one after the first (the first is the one shown now)", () => {
    expect(nextShortId([NEW, A], B.id)).toBe(A.id);
  });
});

describe("pinnedShortId: the id the monitor keeps (review of c-t6)", () => {
  it("closed → whatever it had (opening pins the one shown)", () => {
    expect(pinnedShortId([NEW, A, C], B.id, false)).toBe(B.id);
    expect(pinnedShortId([A, B], null, false)).toBeNull();
  });

  it("open, the pinned one still in the list → the same id", () => {
    expect(pinnedShortId([NEW, A, B, C], B.id, true)).toBe(B.id);
  });

  it("open, the pinned one gone → the one SHOWN (the first) becomes the pinned one", () => {
    expect(pinnedShortId([NEW, A, C], B.id, true)).toBe(NEW.id);
  });

  it("B fijado, B desaparece (se enseña el primero), B vuelve → se sigue enseñando el primero", () => {
    // As the component does on every render while the monitor is open:
    // show pickShort, then keep pinnedShortId.
    let pinned: string | null = B.id;
    const shown = (list: Short[]) => {
      const { short } = pickShort(list, pinned);
      pinned = pinnedShortId(list, pinned, true);
      return short.id;
    };
    expect(shown([A, B, C])).toBe(B.id);
    // A refresh without B: the first one shows (the visitor may press its ▶).
    expect(shown([NEW, A, C])).toBe(NEW.id);
    // B comes back (another instance's list, a filter that lets it through
    // again): the monitor stays on NEW, its player is not cut.
    expect(shown([NEW, A, B, C])).toBe(NEW.id);
    expect(shown([B, NEW, A, C])).toBe(NEW.id);
  });
});

describe("monitorAfterRefresh: an empty refresh (Codex, 11-dic)", () => {
  it("abierto en B, llega [] → cerrado y sin fijar; luego llega [N, B] → no se abre solo", () => {
    const afterEmpty = monitorAfterRefresh(0, true, B.id);
    expect(afterEmpty).toEqual({ open: false, currentId: null });
    // Shorts come back: nothing reopens it, and the next opening pins the first one shown.
    const N = short("nnnnnnnnnnn");
    expect(monitorAfterRefresh(2, afterEmpty.open, afterEmpty.currentId)).toEqual({ open: false, currentId: null });
    expect(pickShort([N, B], afterEmpty.currentId).short).toBe(N);
  });

  it("with shorts, the state is kept as is (open or closed)", () => {
    expect(monitorAfterRefresh(3, true, B.id)).toEqual({ open: true, currentId: B.id });
    expect(monitorAfterRefresh(1, false, null)).toEqual({ open: false, currentId: null });
  });
});

describe("ticker-shorts.tsx keeps the id, not a position", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../components/broadcast/ticker-shorts.tsx", import.meta.url)),
    "utf8",
  );

  it("picks with pickShort and moves on with nextShortId", () => {
    expect(source).toMatch(/pickShort\(shorts, /);
    expect(source).toMatch(/nextShortId\(shorts, /);
  });

  it("while open, it keeps the short it SHOWS (pinnedShortId), so a pinned short that leaves and comes back cuts nothing", () => {
    expect(source).toMatch(/pinnedShortId\(shorts, currentId, open\)/);
    expect(source).toMatch(/if \(pinned !== currentId\) setCurrentId\(pinned\)/);
  });

  it("an empty refresh closes and unpins the monitor (monitorAfterRefresh), before drawing nothing", () => {
    const empty = source.indexOf("if (shorts.length === 0) {");
    expect(empty, "the empty list must be handled in a block").toBeGreaterThanOrEqual(0);
    const block = source.slice(empty, source.indexOf("return null;", empty));
    expect(block).toMatch(/monitorAfterRefresh\(shorts\.length, open, currentId\)/);
    expect(block).toMatch(/setOpen\(after\.open\)/);
    expect(block).toMatch(/setCurrentId\(after\.currentId\)/);
  });

  it("the blocker hangs on a monitor ON SCREEN (monitorShown), not on `open` alone", () => {
    expect(source).toMatch(/const shown = monitorShown\(shorts, open\);/);
    expect(source).toMatch(/useTurnBlocker\(SHORTS_BLOCKER, coversPlayers && shown, \{ parksVisitor: true, giveWay: /);
    expect(source).not.toMatch(/coversPlayers && open\b/);
  });

  it("no position into the list (shorts[index % shorts.length]) is left", () => {
    expect(source).not.toMatch(/shorts\[index/);
    expect(source).not.toMatch(/setIndex/);
  });
});
