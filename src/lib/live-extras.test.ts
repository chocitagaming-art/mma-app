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
const fail = { body: false, hero: false, last: false, cardRounds: false };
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
  getEventDetail: async (id: number) => {
    calls.push(`detail:${id}`);
    return NEXT_DETAIL;
  },
  getEventWeighIns: async (id: number) => {
    calls.push(`weighins:${id}`);
    return [];
  },
  getNextEventHero: async () => {
    calls.push("hero");
    if (fail.hero) {
      throw new Error("events timeout");
    }
    return hero;
  },
  getLastEventResults: async () => {
    calls.push("last");
    if (fail.last) {
      throw new Error("events timeout");
    }
    return lastEvent;
  },
}));

// [d-20] «La sala»'s reads: recorded, never the base.
vi.mock("@/lib/queries/main-fight-figures", () => ({
  getMainFightFigures: async (id: number) => {
    calls.push(`figures:${id}`);
    return { official: [], sample: null, scorecards: [] };
  },
}));
// Finding 3 (8-dic-2026): the finished main event's samples and record come
// from ONE cached read; the uncached live readers must not be asked.
vi.mock("@/lib/queries/live", () => ({
  getFightSampleSeries: async (ids: number[]) => {
    calls.push(`samples:${ids.join(",")}`);
    return new Map();
  },
}));
vi.mock("@/lib/queries/fights", () => ({
  getFightRoundStats: async (id: number) => {
    calls.push(`acta:${id}`);
    return [];
  },
}));
vi.mock("@/lib/queries/finished-fight-recap", () => ({
  getFinishedFightRecap: async (id: number) => {
    calls.push(`recap:${id}`);
    return { samples: [], acta: [] };
  },
}));
// [d-20] «Revive la última»: the record per round of the WHOLE last card, one read per event.
vi.mock("@/lib/queries/card-round-stats", () => ({
  getCardRoundStats: async (id: number) => {
    calls.push(`cardrounds:${id}`);
    if (fail.cardRounds) {
      throw new Error("fight_stats_rounds timeout");
    }
    return CARD_ROUNDS;
  },
}));
vi.mock("@/lib/queries/model-forecasts", () => ({
  getEventForecasts: async (id: number) => {
    calls.push(`forecasts:${id}`);
    return null;
  },
}));
vi.mock("@/lib/previews", () => ({
  getFightPreview: async (id: number) => {
    calls.push(`preview:${id}`);
    return null;
  },
}));

const CARD_ROUNDS = [
  { fightId: 30001, fighterId: 4411, round: 1, sigStrikesLanded: 19, takedownsLanded: 0 },
  { fightId: 30001, fighterId: 4412, round: 1, sigStrikesLanded: 7, takedownsLanded: 1 },
];
const BODY: WinnerBody = {
  fullBodyUrl: "https://example.test/full.png",
  standingBodyUrl: null,
  standingBodyUrlL: null,
  standingBodyUrlR: null,
};
const HERO = { id: 1106, name: "UFC 333", mainEvent: null } as unknown as NextEventHero;
/** Two days ahead of NOW (a Monday night): «semana». */
const HERO_SEMANA = {
  ...HERO,
  eventDate: "2026-12-07",
  startTime: "2026-12-07T20:00:00+00:00",
  prelimsTime: null,
  earlyPrelimsTime: null,
} as unknown as NextEventHero;
const NEXT_DETAIL = {
  id: 1106,
  bouts: [
    { fightId: 50001, red: { id: 1 }, blue: { id: 2 } },
    { fightId: 50002, red: { id: 3 }, blue: { id: null } },
  ],
};
let hero: NextEventHero = HERO;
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

// [seg-5] The two bodies are shared for a minute: each test starts ten later.
let clock = Date.parse("2026-12-05T23:30:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime((clock += 600_000));
  calls.length = 0;
  fail.body = false;
  fail.hero = false;
  fail.last = false;
  fail.cardRounds = false;
  bodies.clear();
  lastEvent = LAST;
  hero = HERO;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("loadLiveExtras · real path", () => {
  it("combate: the two bodies of the focus, and neither the next event nor the last are asked for", async () => {
    const extras = await loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap());
    expect(calls.sort()).toEqual(["body:6250", "body:6693"]);
    expect(extras).toEqual({ bodies: { red: BODY, blue: BODY }, nextHero: null, lastEvent: null, lastWinnerBody: null, sala: null });
  });

  it("🔴 1,000 people on the same fight: two reads; the next fight, its own two [seg-5]", async () => {
    await Promise.all(
      Array.from({ length: 1000 }, () => loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap())),
    );
    expect(calls.sort()).toEqual(["body:6250", "body:6693"]);
    calls.length = 0;
    await loadLiveExtras(view("combate", { red: 1, blue: 2 }), snap());
    expect(calls.sort()).toEqual(["body:1", "body:2"]);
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

  it("estado sin («revive»: no date on the next event): the next event, the last one and the room's reads of its main event", async () => {
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(calls.sort()).toEqual(["body:4411", "body:4412", "cardrounds:1100", "figures:30001", "forecasts:1100", "hero", "last", "recap:30001"]);
    expect(extras).toEqual({
      bodies: null,
      nextHero: HERO,
      lastEvent: LAST,
      lastWinnerBody: null,
      sala: {
        last: {
          mainRaw: { official: [], sample: null, scorecards: [] },
          samples: [],
          acta: [],
          forecasts: null,
          cardRounds: CARD_ROUNDS,
          bodies: { red: BODY, blue: BODY },
        },
        next: null,
      },
    });
  });

  it("estado sin («revive»): [d-20] the card's record per round failing → cardRounds null (no player), the rest stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.cardRounds = true;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(extras.sala?.last?.cardRounds).toBeNull();
    expect(extras.sala?.last?.mainRaw).toEqual({ official: [], sample: null, scorecards: [] });
    expect(extras.lastEvent).toBe(LAST);
  });

  it("estado sin («revive»): [d-20] the card's record is read for the LAST event, once, and never in «semana» or live", async () => {
    await loadLiveExtras(view("sin", null), snap());
    expect(calls.filter((c) => c.startsWith("cardrounds:"))).toEqual(["cardrounds:1100"]);
    calls.length = 0;
    hero = HERO_SEMANA;
    await loadLiveExtras(view("sin", null), snap());
    expect(calls.some((c) => c.startsWith("cardrounds:"))).toBe(false);
    calls.length = 0;
    await loadLiveExtras(view("combate", { red: 6250, blue: 6693 }), snap());
    expect(calls.some((c) => c.startsWith("cardrounds:"))).toBe(false);
  });

  it("estado sin («semana»: two days to the next night): its detail, weigh-in, forecasts and a preview per named fight", async () => {
    hero = HERO_SEMANA;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(calls.sort()).toEqual(["detail:1106", "forecasts:1106", "hero", "last", "preview:50001", "weighins:1106"]);
    expect(extras.sala?.last).toBeNull();
    expect(extras.sala?.next).toMatchObject({ event: NEXT_DETAIL, weighIns: [], forecasts: null, previews: {} });
  });

  it("estado sin («semana»), the snapshot already read the same event: its detail and weigh-in are reused, not asked again", async () => {
    hero = HERO_SEMANA;
    const weighIn = { fightId: 50001, fighterId: 1, fighterName: "A", headshotUrl: null, weightLbs: 185, missedWeight: false };
    const s = {
      ...snap(),
      phase: "none",
      candidate: { id: 1106 },
      event: NEXT_DETAIL,
      weighIns: [weighIn],
    } as unknown as LiveSnapshot;
    const extras = await loadLiveExtras(view("sin", null), s);
    expect(calls.sort()).toEqual(["forecasts:1106", "hero", "last", "preview:50001"]);
    expect(extras.sala?.next).toMatchObject({ event: NEXT_DETAIL, weighIns: [weighIn] });
  });

  it("estado sin («semana»), the snapshot's candidate is another event: the next one is read", async () => {
    hero = HERO_SEMANA;
    const s = { ...snap(), phase: "none", candidate: { id: 999 }, event: { id: 999, bouts: [] }, weighIns: [] } as unknown as LiveSnapshot;
    await loadLiveExtras(view("sin", null), s);
    expect(calls).toContain("detail:1106");
    expect(calls).toContain("weighins:1106");
  });

  it("estado sin («semana»): no body photo is asked for (the film's two are of «revive» only)", async () => {
    hero = HERO_SEMANA;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(calls.some((c) => c.startsWith("body:"))).toBe(false);
    expect(extras.lastWinnerBody).toBeNull();
  });

  it("estado sin («revive»): [crece-6] the photos failing → bodies null, the film's samples stay", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.body = true;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(extras.sala?.last?.bodies).toBeNull();
    expect(extras.sala?.last?.samples).toEqual([]);
  });

  it("estado sin: one of the two failing leaves the other", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.hero = true;
    const extras = await loadLiveExtras(view("sin", null), snap());
    expect(extras.nextHero).toBeNull();
    expect(extras.lastEvent).toBe(LAST);
    fail.hero = false;
    fail.last = true;
    const noLast = await loadLiveExtras(view("sin", null), snap());
    expect(noLast.lastEvent).toBeNull();
    expect(noLast.sala).toEqual({ last: null, next: null });
  });

  it("everything failing at once still resolves", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fail.body = fail.hero = fail.last = true;
    await expect(loadLiveExtras(view("sin", null), snap())).resolves.toEqual({
      bodies: null,
      nextHero: null,
      lastEvent: null,
      lastWinnerBody: null,
      sala: { last: null, next: null },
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
