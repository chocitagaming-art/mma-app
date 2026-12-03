import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LiveSnapshot } from "@/lib/live-snapshot";
import type { LivePageState, LiveView } from "@/lib/live-view-types";
import type { WinnerBody } from "@/lib/queries/event-form";
import type { LastEventResults, NextEventHero } from "@/lib/types";

// T6b, B2: what /en-vivo shows besides the card (the duel's body photos, the
// next event and the last one when there is no event). It never throws: an
// extra that fails is drawn without it, never with error.tsx (it would
// unmount the video, as the weigh-ins did before s3).

const calls: string[] = [];
const fail = { body: false, hero: false, last: false };
const bodies = new Map<number, WinnerBody | null>();

vi.mock("@/lib/queries/event-form", () => ({
  getFighterBody: async (id: number) => {
    calls.push(`body:${id}`);
    if (fail.body) {
      throw new Error("fighters timeout");
    }
    return bodies.has(id) ? bodies.get(id) : BODY;
  },
}));

vi.mock("@/lib/queries/events", () => ({
  getNextEventHero: async () => {
    calls.push("hero");
    if (fail.hero) {
      throw new Error("events timeout");
    }
    return HERO;
  },
  getLastEventResults: async () => {
    calls.push("last");
    if (fail.last) {
      throw new Error("events timeout");
    }
    return lastEvent;
  },
}));

const BODY: WinnerBody = {
  fullBodyUrl: "https://example.test/full.png",
  standingBodyUrl: null,
  standingBodyUrlL: null,
  standingBodyUrlR: null,
};
const HERO = { id: 1106, name: "UFC 333", mainEvent: null } as unknown as NextEventHero;
/** The last event's main event (bout_order 1): 4411 beat 4412. */
const MAIN_BOUT = { fightId: 30001, boutOrder: 1, winnerId: 4411, red: { id: 4411 }, blue: { id: 4412 } };
const LAST = { id: 1100, name: "UFC Fight Night", bouts: [MAIN_BOUT] } as unknown as LastEventResults;
let lastEvent: LastEventResults = LAST;

const { loadLiveExtras } = await import("@/lib/live-extras");
const { lastEventWinner } = await import("@/lib/event-card");

const NOW = new Date("2026-12-05T23:30:00Z");

function view(state: LivePageState, focus: { red: number | null; blue: number | null } | null): LiveView {
  return {
    state,
    focus: focus
      ? ({ bout: { fightId: 18724, red: { id: focus.red }, blue: { id: focus.blue } } } as unknown as LiveView["focus"])
      : null,
    rows: [],
    resolved: 0,
    total: 0,
    tally: null,
    headline: { lead: "", strong: null, small: null },
    srMessage: "",
    refreshSeconds: null,
  };
}

function snap(fixture: LiveSnapshot["fixture"] = null): LiveSnapshot {
  return {
    fixture,
    now: NOW,
    candidate: null,
    phase: "live",
    event: null,
    weighIns: [],
    liveStats: new Map(),
    sampleSeries: new Map(),
  };
}

beforeEach(() => {
  calls.length = 0;
  fail.body = false;
  fail.hero = false;
  fail.last = false;
  bodies.clear();
  lastEvent = LAST;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadLiveExtras · real path", () => {
  it("combate: the two bodies of the focus, and neither the next event nor the last are asked for", async () => {
    const extras = await loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap());
    expect(calls.sort()).toEqual(["body:6250", "body:6693"]);
    expect(extras).toEqual({ bodies: { red: BODY, blue: BODY }, nextHero: null, lastEvent: null, lastWinnerBody: null });
  });

  it("getFighterBody lanza → bodies: null, without throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.body = true;
    const extras = await loadLiveExtras(view("resultado", { red: 6250, blue: 6693 }), snap());
    expect(extras.bodies).toBeNull();
  });

  it("one fighter without photos: that corner is null, the other one stays", async () => {
    bodies.set(6250, null);
    const extras = await loadLiveExtras(view("sellando", { red: 6250, blue: 6693 }), snap());
    expect(extras.bodies).toEqual({ red: null, blue: BODY });
  });

  it("a corner with no id (TBD) is not asked for", async () => {
    const extras = await loadLiveExtras(view("previa", { red: null, blue: 6693 }), snap());
    expect(calls).toEqual(["body:6693"]);
    expect(extras.bodies).toEqual({ red: null, blue: BODY });
  });

  it("estado sin: asks for the next event, the last one and its main event winner's body (h-13), no focus body", async () => {
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(calls.sort()).toEqual(["body:4411", "hero", "last"]);
    expect(extras).toEqual({ bodies: null, nextHero: HERO, lastEvent: LAST, lastWinnerBody: BODY });
  });

  it("estado sin: the winner's body is asked for after the last event, never before", async () => {
    await loadLiveExtras(view("sin", null), snap());
    expect(calls.indexOf("body:4411")).toBeGreaterThan(calls.indexOf("last"));
  });

  it("estado sin: no winner in the main event (draw, no result yet) → no body asked for, lastWinnerBody null", async () => {
    for (const winnerId of [null, 999]) {
      calls.length = 0;
      lastEvent = { ...LAST, bouts: [{ ...MAIN_BOUT, winnerId }] } as unknown as LastEventResults;
      const extras = await loadLiveExtras(view("sin", null), snap());
      expect(calls.sort()).toEqual(["hero", "last"]);
      expect(extras.lastWinnerBody).toBeNull();
    }
  });

  it("estado sin: the winner's body failing leaves the next and the last event", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.body = true;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(extras).toEqual({ bodies: null, nextHero: HERO, lastEvent: LAST, lastWinnerBody: null });
  });

  it("estado sin: the winner without stored body photos → null (the figure falls back to his headshot)", async () => {
    bodies.set(4411, null);
    expect((await loadLiveExtras(view("sin", null), snap())).lastWinnerBody).toBeNull();
  });

  it("estado sin: one of the two failing leaves the other", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.hero = true;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(extras).toEqual({ bodies: null, nextHero: null, lastEvent: LAST, lastWinnerBody: BODY });
    fail.hero = false;
    fail.last = true;
    const noLast = await loadLiveExtras(view("sin", null), snap());
    expect(noLast.lastEvent).toBeNull();
    expect(noLast.lastWinnerBody).toBeNull();
  });

  it("everything failing at once still resolves", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.body = fail.hero = fail.last = true;
    await expect(loadLiveExtras(view("sin", null), snap())).resolves.toEqual({
      bodies: null,
      nextHero: null,
      lastEvent: null,
      lastWinnerBody: null,
    });
  });
});

describe("loadLiveExtras · canned mode", () => {
  it("combate: canned bodies without photos (silhouette), and no query at all", async () => {
    const extras = await loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap("combate"));
    expect(calls).toEqual([]);
    expect(extras.nextHero).toBeNull();
    expect(extras.lastEvent).toBeNull();
    expect(extras.lastWinnerBody).toBeNull();
    for (const body of [extras.bodies?.red, extras.bodies?.blue]) {
      expect(body).toEqual({ fullBodyUrl: null, standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null });
    }
  });

  it("EN_VIVO_FIXTURE_FOTOS=1: the focus's real body photos from the base, the rest still canned", async () => {
    vi.stubEnv("EN_VIVO_FIXTURE_FOTOS", "1");
    try {
      const extras = await loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap("combate"));
      expect(calls).toEqual(["body:6250", "body:6693"]);
      expect(extras.bodies).toEqual({ red: BODY, blue: BODY });
      expect(extras.nextHero).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("EN_VIVO_FIXTURE_FOTOS=1 and the base failing: the canned bodies, without throwing", async () => {
    vi.stubEnv("EN_VIVO_FIXTURE_FOTOS", "1");
    fail.body = true;
    try {
      const extras = await loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap("combate"));
      expect(extras.bodies?.red).toEqual({ fullBodyUrl: null, standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin: a canned next event ahead of now and a canned last event with results", async () => {
    const extras = await loadLiveExtras(view("sin", null), snap("sin"));
    expect(calls).toEqual([]);
    expect(extras.bodies).toBeNull();
    const start = Date.parse(extras.nextHero!.startTime!.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
    expect(start).toBeGreaterThan(NOW.getTime());
    expect(extras.nextHero!.mainEvent?.red.name).toBe("Jiri Prochazka");
    expect(extras.lastEvent!.bouts.length).toBeGreaterThan(0);
    expect(extras.lastEvent!.bouts.every((bout) => bout.winnerId != null || bout.method != null)).toBe(true);
    // h-13: the canned main event has a winner, drawn without body photos (no base, no network).
    expect(lastEventWinner(extras.lastEvent!)).not.toBeNull();
    expect(extras.lastWinnerBody).toEqual({ fullBodyUrl: null, standingBodyUrl: null, standingBodyUrlL: null, standingBodyUrlR: null });
  });

  it("sin + EN_VIVO_FIXTURE_FOTOS=1: the canned last winner's REAL body from the base", async () => {
    vi.stubEnv("EN_VIVO_FIXTURE_FOTOS", "1");
    try {
      const extras = await loadLiveExtras(view("sin", null), snap("sin"));
      const winner = lastEventWinner(extras.lastEvent!);
      expect(calls).toContain(`body:${winner!.id}`);
      expect(extras.lastWinnerBody).toEqual(BODY);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin + EN_VIVO_FIXTURE_FOTOS=1: the next main event's two corners with their REAL bodies (full body, not the face)", async () => {
    vi.stubEnv("EN_VIVO_FIXTURE_FOTOS", "1");
    try {
      const extras = await loadLiveExtras(view("sin", null), snap("sin"));
      const main = extras.nextHero!.mainEvent!;
      const winner = lastEventWinner(extras.lastEvent!);
      expect(calls.sort()).toEqual([`body:${main.blue.id}`, `body:${main.red.id}`, `body:${winner!.id}`].sort());
      for (const corner of [main.red, main.blue]) {
        expect(corner.fullBodyUrl).toBe(BODY.fullBodyUrl);
        expect(corner.standingBodyUrl).toBeNull();
        // The rest of the corner stays canned (name, headshot, record).
        expect(corner.headshotUrl).toBe(main.red === corner ? main.red.headshotUrl : main.blue.headshotUrl);
      }
      expect(main.red.name).toBe("Jiri Prochazka");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin + EN_VIVO_FIXTURE_FOTOS=1: a corner with no body in the base keeps none (the face-off falls back to his face)", async () => {
    vi.stubEnv("EN_VIVO_FIXTURE_FOTOS", "1");
    try {
      const canned = await loadLiveExtras(view("sin", null), snap("sin"));
      const redId = canned.nextHero!.mainEvent!.red.id!;
      bodies.set(redId, null);
      const extras = await loadLiveExtras(view("sin", null), snap("sin"));
      const main = extras.nextHero!.mainEvent!;
      expect(main.red.fullBodyUrl).toBeNull();
      expect(main.red.standingBodyUrl).toBeNull();
      expect(main.red.headshotUrl).toBe(canned.nextHero!.mainEvent!.red.headshotUrl);
      expect(main.blue.fullBodyUrl).toBe(BODY.fullBodyUrl);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin + EN_VIVO_FIXTURE_FOTOS=1 and the base failing: the canned next event, without throwing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("EN_VIVO_FIXTURE_FOTOS", "1");
    fail.body = true;
    try {
      const extras = await loadLiveExtras(view("sin", null), snap("sin"));
      expect(extras.nextHero!.mainEvent!.red.name).toBe("Jiri Prochazka");
      expect(extras.nextHero!.mainEvent!.red.fullBodyUrl).toBeNull();
      expect(extras.nextHero!.mainEvent!.blue.fullBodyUrl).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
