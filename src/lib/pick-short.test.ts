import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { nextShortId, pickShort } from "@/lib/pick-short";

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

describe("ticker-shorts.tsx keeps the id, not a position", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../components/broadcast/ticker-shorts.tsx", import.meta.url)),
    "utf8",
  );

  it("picks with pickShort and moves on with nextShortId", () => {
    expect(source).toMatch(/pickShort\(shorts, /);
    expect(source).toMatch(/nextShortId\(shorts, /);
  });

  it("no position into the list (shorts[index % shorts.length]) is left", () => {
    expect(source).not.toMatch(/shorts\[index/);
    expect(source).not.toMatch(/setIndex/);
  });
});
