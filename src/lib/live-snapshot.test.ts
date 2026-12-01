import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { computeBoutStates, liveSignals } from "@/lib/live-event";
import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventDetail } from "@/lib/types";

// F1 of tanda 6: /en-vivo's data reading, out of page.tsx, and the canned
// mode (EN_VIVO_FIXTURE=1 + cookie) that lets the e2e play the live states
// without a real event on the air.

const calls: string[] = [];
const state: {
  cookie: string | undefined;
  candidate: LiveEventCandidate | null;
  weighInsFail: boolean;
  sqlFail: RegExp | null;
} = { cookie: undefined, candidate: null, weighInsFail: false, sqlFail: null };

vi.mock("next/headers", () => ({
  cookies: async () => {
    calls.push("cookies");
    return { get: (name: string) => (name === "en_vivo_fixture" && state.cookie ? { name, value: state.cookie } : undefined) };
  },
}));

vi.mock("@/lib/db", () => ({
  sql: async (query: string) => {
    calls.push(`sql:${query.replace(/\s+/g, " ").trim().slice(0, 40)}`);
    if (state.sqlFail?.test(query)) {
      throw new Error("connection terminated");
    }
    return [];
  },
}));

vi.mock("@/lib/queries/live", () => ({
  getLiveEventCandidate: async () => {
    calls.push("candidate");
    return state.candidate;
  },
  getLiveFightStats: async () => {
    calls.push("stats");
    return new Map();
  },
  getFightSampleSeries: async () => {
    calls.push("samples");
    return new Map();
  },
}));

vi.mock("@/lib/queries/events", () => ({
  getEventDetail: async (id: number) => {
    calls.push("detail");
    return { id, bouts: [{ fightId: 1 }, { fightId: 2 }] } as unknown as EventDetail;
  },
  getEventWeighIns: async () => {
    calls.push("weighIns");
    if (state.weighInsFail) {
      throw new Error("weigh_ins timeout");
    }
    return [];
  },
}));

const { loadLiveSnapshot, readEnVivoFixture } = await import("@/lib/live-snapshot");

const NOW = new Date("2026-12-05T23:30:00Z");

function candidate(phase: "live" | "pre" | "none"): LiveEventCandidate {
  const first =
    phase === "live" ? "2026-12-05 23:00:00+00" : phase === "pre" ? "2026-12-06 05:00:00+00" : "2026-12-20 23:00:00+00";
  return {
    id: 1106,
    name: "UFC 333",
    eventDate: first.slice(0, 10),
    startTime: first,
    prelimsTime: null,
    earlyPrelimsTime: null,
    location: null,
    broadcast: null,
    mainEventFinished: false,
  };
}

const ENV_KEYS = ["EN_VIVO_FIXTURE", "VERCEL_ENV"] as const;
const original = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  calls.length = 0;
  state.cookie = undefined;
  state.candidate = null;
  state.weighInsFail = false;
  state.sqlFail = null;
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (original[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = original[key];
    }
  }
  vi.restoreAllMocks();
});

describe("readEnVivoFixture", () => {
  it("needs EN_VIVO_FIXTURE=1 AND a known cookie", () => {
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "combate")).toBe("combate");
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "sellando")).toBe("sellando");
    expect(readEnVivoFixture({}, "combate")).toBeNull();
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "combate" }, "combate")).toBeNull();
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "resultado-falso")).toBeNull();
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
  });

  it("is ignored in production, whatever the cookie says", () => {
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "combate")).toBeNull();
  });
});

describe("loadLiveSnapshot · real path", () => {
  it("without the variable: today's order, and the cookie is not even read", async () => {
    state.cookie = "combate";
    state.candidate = candidate("live");
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBeNull();
    expect(snapshot.phase).toBe("live");
    expect(calls).toEqual(["candidate", "detail", "weighIns", "stats", "samples"]);
  });

  it("stats and samples are only asked for in the 'live' phase", async () => {
    state.candidate = candidate("pre");
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.phase).toBe("pre");
    expect(calls).toEqual(["candidate", "detail", "weighIns"]);
    expect(snapshot.liveStats.size).toBe(0);
  });

  it("no candidate: nothing else is asked for", async () => {
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.event).toBeNull();
    expect(calls).toEqual(["candidate"]);
  });

  it("production + variable + cookie: the real path", async () => {
    process.env.EN_VIVO_FIXTURE = "1";
    process.env.VERCEL_ENV = "production";
    state.cookie = "combate";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBeNull();
    expect(calls).toContain("candidate");
    expect(calls).not.toContain("cookies");
  });

  it("unknown cookie value: the real path", async () => {
    process.env.EN_VIVO_FIXTURE = "1";
    state.cookie = "terminado-inventado";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBeNull();
    expect(calls).toContain("candidate");
  });

  it("s3 path B: a failing weigh-in gives weighIns: [] and the load does not throw", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.candidate = candidate("live");
    state.weighInsFail = true;
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.weighIns).toEqual([]);
    expect(snapshot.event).not.toBeNull();
  });
});

describe("loadLiveSnapshot · strict (the refresh action's check)", () => {
  it("probes the base first, then reads stats and samples WITHOUT swallowing errors", async () => {
    state.candidate = candidate("live");
    await loadLiveSnapshot(NOW, { strict: true });
    expect(calls[0]).toBe("sql:SELECT 1");
    expect(calls).not.toContain("stats");
    expect(calls).not.toContain("samples");
    expect(calls.some((call) => call.includes("FROM live_fight_stats ") || call.startsWith("sql:SELECT fight_id, state, status_name, s"))).toBe(true);
    expect(calls.filter((call) => call.startsWith("sql:SELECT fight_id")).length).toBe(2);
  });

  it("the probe fails → throws", async () => {
    state.sqlFail = /^SELECT 1$/;
    await expect(loadLiveSnapshot(NOW, { strict: true })).rejects.toThrow();
  });

  it("stats fail → throws (the page would go backwards: «En curso» → «Por empezar»)", async () => {
    state.candidate = candidate("live");
    state.sqlFail = /FROM live_fight_stats\b/;
    await expect(loadLiveSnapshot(NOW, { strict: true })).rejects.toThrow();
  });

  it("samples fail → throws", async () => {
    state.candidate = candidate("live");
    state.sqlFail = /FROM live_fight_stat_samples/;
    await expect(loadLiveSnapshot(NOW, { strict: true })).rejects.toThrow();
  });

  it("a failing weigh-in also throws in strict mode", async () => {
    state.candidate = candidate("live");
    state.weighInsFail = true;
    await expect(loadLiveSnapshot(NOW, { strict: true })).rejects.toThrow();
  });
});

describe("loadLiveSnapshot · canned mode", () => {
  beforeEach(() => {
    process.env.EN_VIVO_FIXTURE = "1";
  });

  it("combate: the canned event, without touching the base or the queries", async () => {
    state.cookie = "combate";
    const snapshot = await loadLiveSnapshot(NOW, { strict: true });
    expect(snapshot.fixture).toBe("combate");
    expect(calls).toEqual(["cookies"]);
    expect(snapshot.phase).toBe("live");
    const event = snapshot.event!;
    const signals = liveSignals(snapshot.liveStats.values(), snapshot.sampleSeries, NOW);
    const states = computeBoutStates(
      event.bouts, snapshot.phase, snapshot.candidate!, NOW, undefined, signals.inProgressIds, signals.endedAt,
    );
    expect([...states.entries()].filter(([, s]) => s === "live").map(([id]) => id)).toEqual([14232]);
    expect(states.get(12872)).toBe("finished");
    expect(snapshot.sampleSeries.get(14232)?.length).toBe(21);
  });

  it("sellando: ESPN 'post' a minute ago and no winner → sealing", async () => {
    state.cookie = "sellando";
    const snapshot = await loadLiveSnapshot(NOW);
    const signals = liveSignals(snapshot.liveStats.values(), snapshot.sampleSeries, NOW);
    const states = computeBoutStates(
      snapshot.event!.bouts, snapshot.phase, snapshot.candidate!, NOW, undefined, signals.inProgressIds, signals.endedAt,
    );
    expect(states.get(14232)).toBe("sealing");
    expect([...states.values()]).not.toContain("live");
  });

  it("previa: the pre phase, no results", async () => {
    state.cookie = "previa";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.phase).toBe("pre");
    expect(snapshot.event!.bouts.every((one) => one.winnerId == null && one.method == null)).toBe(true);
  });

  it("sin: no event at all", async () => {
    state.cookie = "sin";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBe("sin");
    expect(snapshot.candidate).toBeNull();
    expect(snapshot.event).toBeNull();
  });

  it("the video is written by hand: no YouTube detection in canned mode", async () => {
    state.cookie = "combate";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.event!.liveVideoId).toMatch(/^[\w-]{11}$/);
    expect(snapshot.event!.liveVideoTitle).toBeTruthy();
  });
});
