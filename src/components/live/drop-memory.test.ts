import { describe, expect, it } from "vitest";

import {
  DROP_MEMORY_KEY,
  PLAYER_SELECTOR,
  type DropNode,
  type DropRoot,
  type DropStorage,
  type SeenRow,
  decideDrop,
  dropTargets,
  markDrops,
  planDrop,
  readSeen,
  rememberAndDrop,
} from "./drop-memory";

// «Lo que cae» (tanda 6b, piece B11). A result only falls for a visitor who SAW
// the fight on (live) or sealing: never on a cold load (critica-plan-t6 P0-4).

/** An in-memory sessionStorage. */
function memoryStorage(initial: Record<string, string> = {}): DropStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
  };
}

const throwing: DropStorage = {
  getItem: () => {
    throw new Error("SecurityError: storage is disabled");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("decideDrop: does this result fall for this visitor?", () => {
  it("live → finished: it falls", () => {
    expect(decideDrop("live", "finished")).toBe(true);
  });

  it("sealing → finished: it falls", () => {
    expect(decideDrop("sealing", "finished")).toBe(true);
  });

  it("no memory → finished: it does not fall (a cold load never animates)", () => {
    expect(decideDrop(undefined, "finished")).toBe(false);
  });

  it("finished → finished: it does not fall again", () => {
    expect(decideDrop("finished", "finished")).toBe(false);
  });

  it("pending or next → finished: not seen on, so it does not fall", () => {
    expect(decideDrop("pending", "finished")).toBe(false);
    expect(decideDrop("next", "finished")).toBe(false);
  });

  it("anything that is not finished does not fall", () => {
    expect(decideDrop("live", "sealing")).toBe(false);
    expect(decideDrop("live", "live")).toBe(false);
    expect(decideDrop("sealing", "sealing")).toBe(false);
  });
});

describe("rememberAndDrop: memory in sessionStorage", () => {
  it("the first visit remembers what it saw and drops nothing", () => {
    const s = memoryStorage();
    expect(
      rememberAndDrop(s, [
        { fightId: 1, state: "finished" },
        { fightId: 2, state: "live" },
      ]),
    ).toEqual([]);
    expect(JSON.parse(s.data[DROP_MEMORY_KEY])).toEqual({ "1": "finished", "2": "live" });
  });

  it("combate → sellando → resultado: the fight falls once, and only once", () => {
    const s = memoryStorage();
    expect(rememberAndDrop(s, [{ fightId: 7, state: "live" }])).toEqual([]);
    expect(rememberAndDrop(s, [{ fightId: 7, state: "sealing" }])).toEqual([]);
    expect(rememberAndDrop(s, [{ fightId: 7, state: "finished" }])).toEqual([7]);
    expect(rememberAndDrop(s, [{ fightId: 7, state: "finished" }])).toEqual([]);
  });

  it("only the fight that ended falls, not the ones that were already over", () => {
    const s = memoryStorage({ [DROP_MEMORY_KEY]: JSON.stringify({ "1": "finished", "2": "live", "3": "next" }) });
    expect(
      rememberAndDrop(s, [
        { fightId: 1, state: "finished" },
        { fightId: 2, state: "finished" },
        { fightId: 3, state: "live" },
      ]),
    ).toEqual([2]);
  });

  it("storage throws: nothing falls and nothing breaks", () => {
    expect(() => rememberAndDrop(throwing, [{ fightId: 7, state: "finished" }])).not.toThrow();
    expect(rememberAndDrop(throwing, [{ fightId: 7, state: "finished" }])).toEqual([]);
  });

  it("no storage at all (private mode, SSR): nothing falls", () => {
    expect(rememberAndDrop(null, [{ fightId: 7, state: "finished" }])).toEqual([]);
  });

  it("reading throws but writing works: nothing falls, the new memory is written", () => {
    const s = memoryStorage();
    const readFails: DropStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: s.setItem,
    };
    expect(rememberAndDrop(readFails, [{ fightId: 7, state: "finished" }])).toEqual([]);
    expect(JSON.parse(s.data[DROP_MEMORY_KEY])).toEqual({ "7": "finished" });
  });

  it("garbage in the memory is ignored, never trusted", () => {
    for (const raw of ["{", "null", "[]", '"x"', JSON.stringify({ "7": "flying", "8": 3 })]) {
      const s = memoryStorage({ [DROP_MEMORY_KEY]: raw });
      expect(readSeen(s)).toEqual({});
      expect(rememberAndDrop(s, [{ fightId: 7, state: "finished" }, { fightId: 8, state: "finished" }])).toEqual([]);
    }
  });

  it("the memory keeps only tonight's fights (it never grows without end)", () => {
    const s = memoryStorage({ [DROP_MEMORY_KEY]: JSON.stringify({ "99": "finished", "7": "live" }) });
    rememberAndDrop(s, [{ fightId: 7, state: "finished" }]);
    expect(JSON.parse(s.data[DROP_MEMORY_KEY])).toEqual({ "7": "finished" });
  });
});

// ---------------------------------------------------------------- the targets

type FakeNode = DropNode & { name: string; contains: string[] };

/** A node that `matches` its own selectors and «contains» descendants by selector. */
function node(name: string, opts: { is?: string[]; contains?: string[] } = {}): FakeNode {
  return {
    name,
    contains: opts.contains ?? [],
    matches: (sel: string) => sel.split(",").some((s: string) => (opts.is ?? []).includes(s.trim())),
    querySelector: (sel: string) =>
      sel.split(",").some((s: string) => (opts.contains ?? []).includes(s.trim())) ? node("child") : null,
    setAttribute: () => {},
    removeAttribute: () => {},
  };
}

function root(map: Record<string, FakeNode>): DropRoot & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    querySelector: (sel) => {
      asked.push(sel);
      return map[sel] ?? null;
    },
  };
}

describe("dropTargets: data-cae goes on the duel and the row, never on the player", () => {
  const ROW = 'li[data-fight="7"] > .fr';

  it("a fight that falls in the duel: the row and the duel", () => {
    const fr = node("fr");
    const duel = node("duel");
    const r = root({ [ROW]: fr, ".duel": duel });
    expect(dropTargets(r, 7, true).map((n) => (n as FakeNode).name)).toEqual(["fr", "duel"]);
  });

  it("a fight that is not the one in the duel: only its row", () => {
    const r = root({ [ROW]: node("fr"), ".duel": node("duel") });
    expect(dropTargets(r, 7, false).map((n) => (n as FakeNode).name)).toEqual(["fr"]);
    expect(r.asked).not.toContain(".duel");
  });

  it("an element that holds the video (an ancestor of the player) is never marked", () => {
    const r = root({ [ROW]: node("fr"), ".duel": node("duel", { contains: ["iframe"] }) });
    expect(dropTargets(r, 7, true).map((n) => (n as FakeNode).name)).toEqual(["fr"]);
    for (const token of ["[data-turn]", "[data-live-slot]", "video"]) {
      const r2 = root({ [ROW]: node("fr", { contains: [token] }) });
      expect(dropTargets(r2, 7, false)).toEqual([]);
    }
  });

  it("the player itself is never marked", () => {
    const r = root({ [ROW]: node("fr", { is: ["[data-turn]"] }), ".duel": node("duel", { is: ["[data-live-slot]"] }) });
    expect(dropTargets(r, 7, true)).toEqual([]);
  });

  it("the player selector covers the turn, the live slot and the media", () => {
    expect(PLAYER_SELECTOR.split(",").map((s) => s.trim())).toEqual(
      expect.arrayContaining(["[data-turn]", "[data-live-slot]", "iframe", "video"]),
    );
  });

  it("nothing on the page: nothing to mark", () => {
    expect(dropTargets(root({}), 7, true)).toEqual([]);
  });
});

// ------------------------------------------------- one pass of the island
// ResultDrop's layout effect is planDrop (decide, with its cache) + markDrops
// (the DOM). Every re-run of the effect is a call here: a new set of states, a
// new focus, or StrictMode's dev double-run.

describe("planDrop: one pass of ResultDrop's effect", () => {
  const seen = (m: Record<string, string>) => memoryStorage({ [DROP_MEMORY_KEY]: JSON.stringify(m) });

  it("same states and another focus (resultado → entre after RESULT_MAX_MS): nothing falls again", () => {
    // 7 is the last prelim, 8 the next one, still «next» until ESPN confirms it
    const s = memoryStorage();
    const live = planDrop(null, [{ fightId: 7, state: "live" }, { fightId: 8, state: "next" }], 7, s, false);
    expect(live.marks).toEqual([]);
    const rows: SeenRow[] = [{ fightId: 7, state: "finished" }, { fightId: 8, state: "next" }];
    const fell = planDrop(live.cache, rows, 7, s, false);
    expect(fell.marks).toEqual([{ fightId: 7, inDuel: true }]);
    // ~5 min later (D9b: resultUntil) the page turns to «entre» on 8: no state changed, only the focus
    const entre = planDrop(fell.cache, rows, 8, s, false);
    expect(entre.marks).toEqual([]);
  });

  it("reduced motion: it remembers, but marks nothing", () => {
    const s = seen({ "7": "live" });
    const pass = planDrop(null, [{ fightId: 7, state: "finished" }], 7, s, true);
    expect(pass.marks).toEqual([]);
    expect(JSON.parse(s.data[DROP_MEMORY_KEY])).toEqual({ "7": "finished" });
  });

  it("the duel only for the fight in focus; the other rows fall on their own", () => {
    const s = seen({ "7": "live", "8": "sealing" });
    const pass = planDrop(null, [{ fightId: 7, state: "finished" }, { fightId: 8, state: "finished" }], 8, s, false);
    expect(pass.marks).toEqual([
      { fightId: 7, inDuel: false },
      { fightId: 8, inDuel: true },
    ]);
  });

  it("no focus: rows only, never the duel", () => {
    const s = seen({ "7": "live" });
    expect(planDrop(null, [{ fightId: 7, state: "finished" }], null, s, false).marks).toEqual([
      { fightId: 7, inDuel: false },
    ]);
  });

  it("StrictMode's double run with the same states and focus marks again (it does not see «already remembered»)", () => {
    const s = seen({ "7": "live" });
    const rows: SeenRow[] = [{ fightId: 7, state: "finished" }];
    const first = planDrop(null, rows, 7, s, false);
    const second = planDrop(first.cache, rows, 7, s, false);
    expect(first.marks).toEqual([{ fightId: 7, inDuel: true }]);
    expect(second.marks).toEqual(first.marks);
  });

  it("a new set of states is decided anew, from the memory", () => {
    const s = seen({ "7": "live" });
    const first = planDrop(null, [{ fightId: 7, state: "finished" }, { fightId: 8, state: "next" }], 7, s, false);
    const next = planDrop(first.cache, [{ fightId: 7, state: "finished" }, { fightId: 8, state: "live" }], 7, s, false);
    expect(next.marks).toEqual([]);
  });
});

/** A node that records its data-cae. */
function recording(name: string): FakeNode & { attrs: Record<string, string> } {
  const attrs: Record<string, string> = {};
  return {
    ...node(name),
    attrs,
    setAttribute: (k: string, v: string) => {
      attrs[k] = v;
    },
    removeAttribute: (k: string) => {
      delete attrs[k];
    },
  };
}

describe("markDrops: data-cae on, and off again", () => {
  it("marks the row of each fight and the duel of the one in focus, and off() takes it all away", () => {
    const fr7 = recording("fr7");
    const fr8 = recording("fr8");
    const duel = recording("duel");
    const r = root({ 'li[data-fight="7"] > .fr': fr7, 'li[data-fight="8"] > .fr': fr8, ".duel": duel });
    const off = markDrops(r, [
      { fightId: 7, inDuel: false },
      { fightId: 8, inDuel: true },
    ]);
    expect(fr7.attrs["data-cae"]).toBe("7");
    expect(fr8.attrs["data-cae"]).toBe("8");
    expect(duel.attrs["data-cae"]).toBe("8");
    off();
    expect([fr7.attrs, fr8.attrs, duel.attrs]).toEqual([{}, {}, {}]);
  });

  it("never the player: a duel that holds the video stays unmarked", () => {
    const fr = recording("fr");
    const duel = { ...recording("duel"), querySelector: (sel: string) => (sel.includes("iframe") ? node("iframe") : null) };
    const r = root({ 'li[data-fight="7"] > .fr': fr, ".duel": duel });
    markDrops(r, [{ fightId: 7, inDuel: true }]);
    expect(fr.attrs["data-cae"]).toBe("7");
    expect(duel.attrs).toEqual({});
  });

  it("nothing to mark: off() is harmless", () => {
    const off = markDrops(root({}), []);
    expect(() => off()).not.toThrow();
  });
});
