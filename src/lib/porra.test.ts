import { describe, expect, it } from "vitest";

import {
  EMPTY_PORRA,
  isPorraClosed,
  parsePorra,
  pickCorner,
  porraKey,
  porraResult,
  porraSyncKey,
  porraTally,
  porraText,
  porraVerdict,
  readPorraRaw,
  withModelNow,
  withPick,
  writePorra,
  type PorraBout,
  type PorraCorner,
  type PorraResultBout,
  type PorraState,
  type PorraStorage,
} from "@/lib/porra";

// [d-20] The porra «Tú contra el modelo» (maqueta-envivo, Friday pane): its
// storage (one key per event, validated whole), when it closes, the Friday
// score line and Sunday's comparison against the real winners.

function fakeStorage(init: Record<string, string> = {}): PorraStorage & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

const throwing: PorraStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

// Shorthand: a corner per fight, the fighter unknown (null): scored by the corner, as before v2.
const byCorner = (m: Record<string, PorraCorner>) =>
  Object.fromEntries(Object.entries(m).map(([id, corner]) => [id, { corner, fighter: null }])) as PorraState["picks"];
const state = (picks: Record<string, PorraCorner>, model: Record<string, PorraCorner> = {}): PorraState => ({
  v: 2,
  picks: byCorner(picks),
  model: byCorner(model),
});

describe("porra · storage", () => {
  it("one key per event: mmastatus:porra:<eventId>", () => {
    expect(porraKey(1097)).toBe("mmastatus:porra:1097");
  });

  it("a valid stored porra is read back as is", () => {
    const s = state({ "11": "red", "12": "blue" }, { "11": "red" });
    expect(parsePorra(JSON.stringify(s))).toEqual(s);
  });

  it("nothing stored → the empty porra", () => {
    expect(parsePorra(null)).toEqual(EMPTY_PORRA);
    expect(parsePorra("")).toEqual(EMPTY_PORRA);
  });

  it("corrupt JSON → the empty porra, never a throw", () => {
    expect(parsePorra("{picks:")).toEqual(EMPTY_PORRA);
    expect(parsePorra("null")).toEqual(EMPTY_PORRA);
    expect(parsePorra("[1,2]")).toEqual(EMPTY_PORRA);
  });

  it("another version, a corner that is not red/blue or an id that is not a number → dropped whole", () => {
    expect(parsePorra(JSON.stringify({ v: 3, picks: {}, model: {} }))).toEqual(EMPTY_PORRA);
    // v2 holds a pick object: a bare corner, an unknown corner or a fighter id that is not a positive integer is odd
    expect(parsePorra(JSON.stringify({ v: 2, picks: { "1": "red" }, model: {} }))).toEqual(EMPTY_PORRA);
    expect(parsePorra(JSON.stringify({ v: 2, picks: { "1": { corner: "green", fighter: 5 } }, model: {} }))).toEqual(EMPTY_PORRA);
    expect(parsePorra(JSON.stringify({ v: 2, picks: { "1": { corner: "red", fighter: "5" } }, model: {} }))).toEqual(EMPTY_PORRA);
    expect(parsePorra(JSON.stringify({ v: 2, picks: { "1": { corner: "red", fighter: -1 } }, model: {} }))).toEqual(EMPTY_PORRA);
    expect(parsePorra(JSON.stringify({ v: 1, picks: { "1": "red", "2": "green" }, model: {} }))).toEqual(EMPTY_PORRA);
    expect(parsePorra(JSON.stringify({ v: 1, picks: { abc: "red" }, model: {} }))).toEqual(EMPTY_PORRA);
    expect(parsePorra(JSON.stringify({ v: 1, picks: {}, model: { "1": 0.6 } }))).toEqual(EMPTY_PORRA);
  });

  it("another event's porra is not this one's", () => {
    const st = fakeStorage({ [porraKey(1096)]: JSON.stringify(state({ "5": "red" })) });
    expect(readPorraRaw(st, 1097)).toBeNull();
    expect(parsePorra(readPorraRaw(st, 1097))).toEqual(EMPTY_PORRA);
    expect(parsePorra(readPorraRaw(st, 1096)).picks).toEqual({ "5": { corner: "red", fighter: null } });
  });

  it("write then read: survives a reload (the same storage, a new parse)", () => {
    const st = fakeStorage();
    const s = withPick(EMPTY_PORRA, { fightId: 7 }, "blue", "red");
    expect(writePorra(st, 1097, s)).toBe(true);
    expect(parsePorra(readPorraRaw(st, 1097))).toEqual(s);
  });

  it("a storage that throws (Safari private mode) or none at all: null on read, false on write, never a throw", () => {
    expect(readPorraRaw(throwing, 1)).toBeNull();
    expect(writePorra(throwing, 1, EMPTY_PORRA)).toBe(false);
    expect(readPorraRaw(null, 1)).toBeNull();
    expect(writePorra(undefined, 1, EMPTY_PORRA)).toBe(false);
  });
});

describe("porra · a pick", () => {
  it("keeps the model's pick as it was when chosen, beside the visitor's", () => {
    const s = withPick(EMPTY_PORRA, { fightId: 11 }, "blue", "red");
    expect(s).toEqual(state({ "11": "blue" }, { "11": "red" }));
    // the old state is not touched
    expect(EMPTY_PORRA.picks).toEqual({});
  });

  it("choosing again replaces the pick and refreshes the model's", () => {
    const s = withPick(withPick(EMPTY_PORRA, { fightId: 11 }, "blue", "red"), { fightId: 11 }, "red", "blue");
    expect(s).toEqual(state({ "11": "red" }, { "11": "blue" }));
  });

  it("no model pick now (no forecast, «a la par»): an older one is dropped, never compared on Sunday", () => {
    const s = withPick(withPick(EMPTY_PORRA, { fightId: 11 }, "blue", "red"), { fightId: 11 }, "blue", null);
    expect(s.model).toEqual({});
  });
});

describe("porra · closing at its deadline", () => {
  const at = "2026-12-12T22:00:00.000Z";
  it("open before, closed at and after the start", () => {
    expect(isPorraClosed(Date.parse(at) - 1, at)).toBe(false);
    expect(isPorraClosed(Date.parse(at), at)).toBe(true);
    expect(isPorraClosed(Date.parse(at) + 60_000, at)).toBe(true);
  });
  it("no time known (or a broken one): never closed by the clock", () => {
    expect(isPorraClosed(Date.now(), null)).toBe(false);
    expect(isPorraClosed(Date.now(), "pronto")).toBe(false);
  });
});

const bouts: PorraBout[] = [
  { fightId: 1, red: "Oliveira", blue: "Lopes", label: "Estelar · Peso Ligero", main: true, model: "blue" },
  { fightId: 2, red: "Pereira", blue: "Pavlovich", label: "Peso Pesado", main: false, model: "blue" },
  { fightId: 3, red: "Moreno", blue: "Johnson", label: "Peso Mosca", main: false, model: "red" },
  { fightId: 4, red: "Pinas", blue: "Ewert", label: "Peso Semipesado", main: false, model: null },
];

describe("porra · the Friday score line", () => {
  it("none chosen: the invitation, word for word", () => {
    const t = porraTally(EMPTY_PORRA, bouts);
    expect(t).toEqual({ picked: 0, total: 4, comparable: 0, same: 0 });
    expect(porraText(t, false)).toBe(
      "Elige un ganador en cada combate. El domingo, la sala te dice quién acertó más: tú o el modelo.",
    );
  });

  it("some against the model: «Coincides con el modelo en X de N. En Y vas contra él…»", () => {
    const t = porraTally(state({ "1": "red", "2": "blue", "3": "blue", "4": "red" }), bouts);
    expect(t).toEqual({ picked: 4, total: 4, comparable: 3, same: 1 });
    expect(porraText(t, false)).toBe("Coincides con el modelo en 1 de 3. En 2 vas contra él: ahí se decide la porra.");
  });

  it("all with the model: «De momento, vais juntos.»", () => {
    const t = porraTally(state({ "1": "blue", "3": "red" }), bouts);
    expect(porraText(t, false)).toBe("Coincides con el modelo en 2 de 2. De momento, vais juntos.");
  });

  it("only fights with no model favourite picked: no made-up comparison", () => {
    const t = porraTally(state({ "4": "red" }), bouts);
    expect(porraText(t, false)).toContain("El modelo aún no tiene favorito");
  });

  it("closed: says so, with or without picks", () => {
    expect(porraText(porraTally(EMPTY_PORRA, bouts), true)).toBe("La porra ya está cerrada.");
    expect(porraText(porraTally(state({ "1": "red" }), bouts), true)).toMatch(/^Porra cerrada: elegiste 1 de 4\./);
  });

  it("picks of fights no longer on the card are not counted", () => {
    expect(porraTally(state({ "99": "red" }), bouts).picked).toBe(0);
  });
});

// [d-20] review: the favourite moved after the pick (this morning's preview →
// the frozen forecast). Friday's line uses the board's favourite and Sunday
// the stored one: withModelNow keeps them the same while the porra is open.
describe("porra · the stored model pick follows the board's favourite (one source for Friday and Sunday)", () => {
  it("stored red, the board now says blue: refreshed to blue, so Friday and Sunday agree", () => {
    const s = state({ "1": "blue" }, { "1": "red" });
    const fresh = withModelNow(s, bouts)!;
    expect(fresh).toEqual(state({ "1": "blue" }, { "1": "blue" }));
    // Friday: «vais juntos» on fight 1…
    expect(porraTally(fresh, bouts)).toMatchObject({ comparable: 1, same: 1 });
    // …and Sunday says the same: fight 1 is not «contra el modelo»
    expect(porraResult(fresh, [{ fightId: 1, red: "Oliveira", blue: "Lopes", outcome: "red" }])!.against).toEqual([]);
  });

  it("picked with no forecast, the model has a favourite now: it is added (Sunday gets a verdict)", () => {
    const fresh = withModelNow(state({ "3": "blue" }), bouts)!;
    expect(fresh.model).toEqual(byCorner({ "3": "red" }));
    const r = porraResult(fresh, [{ fightId: 3, red: "Moreno", blue: "Johnson", outcome: "red" }])!;
    expect(porraVerdict(r)).toBe("Esta vez ganó el modelo.");
  });

  it("the favourite went away («a la par», no forecast): the stored one is dropped", () => {
    expect(withModelNow(state({ "4": "red" }, { "4": "blue" }), bouts)!.model).toEqual({});
  });

  it("nothing changed, or only unpicked fights: null (nothing is written)", () => {
    expect(withModelNow(state({ "1": "red", "3": "red" }, { "1": "blue", "3": "red" }), bouts)).toBeNull();
    expect(withModelNow(EMPTY_PORRA, bouts)).toBeNull();
    expect(withModelNow(state({ "4": "red" }), bouts)).toBeNull();
  });

  it("does not mutate the stored state", () => {
    const s = state({ "1": "blue" }, { "1": "red" });
    withModelNow(s, bouts);
    expect(s.model).toEqual(byCorner({ "1": "red" }));
  });
});

const results: PorraResultBout[] = [
  { fightId: 1, red: "Oliveira", blue: "Lopes", outcome: "blue" },
  { fightId: 2, red: "Pereira", blue: "Pavlovich", outcome: "red" },
  { fightId: 3, red: "Moreno", blue: "Johnson", outcome: "draw" },
  { fightId: 4, red: "Pinas", blue: "Ewert", outcome: "nc" },
  { fightId: 5, red: "Phillips", blue: "Ewing", outcome: null },
  { fightId: 6, red: "Hooper", blue: "Padilla", outcome: "blue" },
];

describe("porra · Sunday: you against the model", () => {
  it("no pick for this night → null (the band draws nothing)", () => {
    expect(porraResult(EMPTY_PORRA, results)).toBeNull();
    expect(porraResult(state({ "77": "red" }), results)).toBeNull();
  });

  it("only fights with a winner count; draws and no contests are out and counted apart; no result yet is left out", () => {
    const s = state(
      { "1": "blue", "2": "blue", "3": "red", "4": "red", "5": "red", "6": "blue" },
      { "1": "red", "2": "red", "3": "red", "4": "red", "5": "red", "6": "blue" },
    );
    const r = porraResult(s, results)!;
    expect(r.you).toEqual({ ok: 2, n: 3 });
    expect(r.model).toEqual({ ok: 2, n: 3 });
    expect(r.excluded).toBe(2);
    expect(porraVerdict(r)).toBe("Empate con el modelo.");
  });

  it("«Dónde ibas contra el modelo»: each differing pick with its winner and who was right", () => {
    const s = state({ "1": "blue", "2": "blue", "6": "blue" }, { "1": "red", "2": "red", "6": "blue" });
    const r = porraResult(s, results)!;
    expect(r.against).toEqual([
      { fightId: 1, red: "Oliveira", blue: "Lopes", winner: "Lopes", you: "blue", model: "red", right: "you" },
      { fightId: 2, red: "Pereira", blue: "Pavlovich", winner: "Pereira", you: "blue", model: "red", right: "model" },
    ]);
  });

  it("a pick made with no model favourite counts for you, not for the model, and no verdict on uneven ground", () => {
    const s = state({ "1": "blue", "6": "blue" }, { "1": "red" });
    const r = porraResult(s, results)!;
    expect(r.you).toEqual({ ok: 2, n: 2 });
    expect(r.model).toEqual({ ok: 0, n: 1 });
    expect(porraVerdict(r)).toBeNull();
  });

  it("the verdict when both were counted on the same fights", () => {
    expect(porraVerdict(porraResult(state({ "1": "blue" }, { "1": "red" }), results)!)).toBe("Le ganaste al modelo.");
    expect(porraVerdict(porraResult(state({ "1": "red" }, { "1": "blue" }), results)!)).toBe("Esta vez ganó el modelo.");
  });
});

// [d-20] Codex review: a pick is the FIGHTER. A data correction that swaps the
// corners of a fight (same fightId) must not flip the visitor's score.
describe("porra · v2: the pick is the fighter, not the corner", () => {
  const friday = { fightId: 1, redId: 101, blueId: 202 };
  // Sunday: the same fight, its corners corrected (202 now in red), and 202 won.
  const sunday: PorraResultBout[] = [{ fightId: 1, redId: 202, blueId: 101, red: "Lopes", blue: "Oliveira", outcome: "red" }];

  it("a pick and the model's favourite carry their fighter", () => {
    const s = withPick(EMPTY_PORRA, friday, "blue", "red");
    expect(s).toEqual({ v: 2, picks: { "1": { corner: "blue", fighter: 202 } }, model: { "1": { corner: "red", fighter: 101 } } });
  });

  it("the corners swap after the pick: the visitor who picked 202 still won, the model that backed 101 still lost", () => {
    const s = withPick(EMPTY_PORRA, friday, "blue", "red");
    const r = porraResult(s, sunday)!;
    expect(r.you).toEqual({ ok: 1, n: 1 });
    expect(r.model).toEqual({ ok: 0, n: 1 });
    expect(r.against).toEqual([{ fightId: 1, red: "Lopes", blue: "Oliveira", winner: "Lopes", you: "red", model: "blue", right: "you" }]);
    expect(porraVerdict(r)).toBe("Le ganaste al modelo.");
  });

  it("the Friday board follows the fighter too (its button and the score line)", () => {
    const s = withPick(EMPTY_PORRA, friday, "blue", null);
    const swapped: PorraBout = { fightId: 1, redId: 202, blueId: 101, red: "Lopes", blue: "Oliveira", label: "", main: true, model: "red" };
    expect(pickCorner(s.picks["1"], swapped)).toBe("red");
    expect(porraTally(s, [swapped])).toMatchObject({ picked: 1, comparable: 1, same: 1 });
  });

  it("the picked fighter is no longer in the fight (a replacement): the pick is not counted", () => {
    const s = withPick(EMPTY_PORRA, friday, "blue", "red");
    const r = porraResult(s, [{ fightId: 1, redId: 101, blueId: 303, red: "Oliveira", blue: "Nuevo", outcome: "blue" }])!;
    expect(r.you).toEqual({ ok: 0, n: 0 });
  });

  it("fighter ids unknown on the card: scored by the corner, as before", () => {
    const s = withPick(EMPTY_PORRA, { fightId: 1, redId: null, blueId: null }, "red", null);
    expect(s.picks["1"]).toEqual({ corner: "red", fighter: null });
    expect(porraResult(s, [{ fightId: 1, red: "A", blue: "B", outcome: "red" }])!.you).toEqual({ ok: 1, n: 1 });
  });

  it("a stored v1 porra (corners only) is migrated at load with the current bouts: nobody loses their picks", () => {
    const v1 = JSON.stringify({ v: 1, picks: { "1": "blue", "9": "red" }, model: { "1": "red" } });
    const s = parsePorra(v1, [friday]);
    expect(s).toEqual({
      v: 2,
      picks: { "1": { corner: "blue", fighter: 202 }, "9": { corner: "red", fighter: null } },
      model: { "1": { corner: "red", fighter: 101 } },
    });
    // …and from then on it is scored by the fighter: the corner swap does not flip it
    expect(porraResult(s, sunday)!.you).toEqual({ ok: 1, n: 1 });
    // with no bouts at hand the corners are kept (fighter unknown), never dropped
    expect(parsePorra(v1).picks["1"]).toEqual({ corner: "blue", fighter: null });
    // a broken v1 is still dropped whole
    expect(parsePorra(JSON.stringify({ v: 1, picks: { "1": "green" }, model: {} }))).toEqual(EMPTY_PORRA);
  });

  it("a v2 porra round-trips through the storage", () => {
    const st = fakeStorage();
    const s = withPick(EMPTY_PORRA, friday, "blue", "red");
    writePorra(st, 1097, s);
    expect(parsePorra(readPorraRaw(st, 1097))).toEqual(s);
  });
});

// [d-20] Codex review: two tabs of the same visitor, one with the card loaded
// before the frozen forecast (the model backs red), the other after it (blue).
// LivePorra syncs the stored model with withModelNow; keyed by the STORED STATE
// each tab wrote its favourite back on the other's storage event, for ever.
// Keyed by its own card data (porraSyncKey) a tab writes once per card it loads.
describe("porra · two tabs never ping-pong their model writes", () => {
  type Tab = { bouts: PorraBout[]; lastKey: string | null };
  const card = (model: PorraBout["model"]): PorraBout[] => [
    { fightId: 1, redId: 101, blueId: 202, red: "Oliveira", blue: "Lopes", label: "", main: true, model },
  ];

  /** React's effect rule, by hand: the sync runs when its key changes; each write fires a storage event in the OTHER tab. */
  function simulate(keyBy: "card" | "state"): number {
    const st = fakeStorage();
    writePorra(st, 1097, withPick(EMPTY_PORRA, { fightId: 1, redId: 101, blueId: 202 }, "blue", "red"));
    const tabs: Tab[] = [
      { bouts: card("red"), lastKey: null },
      { bouts: card("blue"), lastKey: null },
    ];
    let writes = 0;
    const queue: number[] = [0, 1]; // both tabs load
    while (queue.length > 0 && writes < 50) {
      const i = queue.shift()!;
      const tab = tabs[i];
      const raw = readPorraRaw(st, 1097);
      const key = keyBy === "card" ? porraSyncKey(1097, tab.bouts, false) : `${raw}`;
      if (key === tab.lastKey) continue;
      tab.lastKey = key;
      const fresh = withModelNow(parsePorra(raw, tab.bouts), tab.bouts);
      if (!fresh) continue;
      writePorra(st, 1097, fresh);
      writes++;
      // The writing tab re-renders too (savePorra notifies its own listeners): its effect, re-run, finds nothing to change.
      if (keyBy === "state") tab.lastKey = `${readPorraRaw(st, 1097)}`;
      queue.push(1 - i); // the storage event reaches the other tab, which re-renders
    }
    return writes;
  }

  it("keyed by the stored state (the old effect): the tabs never stop writing", () => {
    expect(simulate("state")).toBe(50);
  });

  it("keyed by the tab's own card data: at most one write per tab, then quiet", () => {
    expect(simulate("card")).toBeLessThanOrEqual(2);
  });

  it("the key is by content: the same card data in a new array (a refresh) is the same key", () => {
    expect(porraSyncKey(1, card("red"), false)).toBe(porraSyncKey(1, card("red"), false));
    expect(porraSyncKey(1, card("red"), false)).not.toBe(porraSyncKey(1, card("blue"), false));
    expect(porraSyncKey(1, card("red"), false)).not.toBe(porraSyncKey(1, card("red"), true));
  });
});
