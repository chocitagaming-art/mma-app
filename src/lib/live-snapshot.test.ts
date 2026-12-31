import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { favoriteTally } from "@/lib/event-card";
import { computeBoutStates, isMainEventFinished, liveSignals } from "@/lib/live-event";
import type { LiveSnapshot } from "@/lib/live-snapshot";
import { buildLiveView } from "@/lib/live-view";
import { RESULT_MAX_MS } from "@/lib/live-view-types";
import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventDetail } from "@/lib/types";

// F1 of tanda 6: /en-vivo's data reading, out of page.tsx, and the canned
// mode (EN_VIVO_FIXTURE=1 + cookie) that lets the e2e play the live states
// without a real event on the air.

const calls: string[] = [];
const state: {
  cookie: string | undefined;
  rounds: string | undefined;
  odds: string | undefined;
  signal: string | undefined;
  shorts: string | undefined;
  candidate: LiveEventCandidate | null;
  weighInsFail: boolean;
  sqlFail: RegExp | null;
} = {
  cookie: undefined,
  rounds: undefined,
  odds: undefined,
  signal: undefined,
  shorts: undefined,
  candidate: null,
  weighInsFail: false,
  sqlFail: null,
};

vi.mock("next/headers", () => ({
  cookies: async () => {
    calls.push("cookies");
    const jar: Record<string, string | undefined> = {
      en_vivo_fixture: state.cookie,
      en_vivo_fixture_asaltos: state.rounds,
      en_vivo_fixture_cuotas: state.odds,
      en_vivo_fixture_senal: state.signal,
      en_vivo_fixture_shorts: state.shorts,
    };
    return { get: (name: string) => (jar[name] ? { name, value: jar[name] } : undefined) };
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

const {
  EN_VIVO_FIXTURE_SHORTS_COOKIE,
  EN_VIVO_FIXTURE_SIGNAL_COOKIE,
  EN_VIVO_FIXTURE_STATES,
  enVivoShorts,
  loadLiveSnapshot,
  readEnVivoFixture,
  readEnVivoFixtureOdds,
  readEnVivoFixtureRounds,
  readEnVivoFixtureShorts,
  readEnVivoFixtureSignal,
  withFixtureShorts,
  withFixtureSignal,
} = await import("@/lib/live-snapshot");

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

// [seg-5] The reads are shared for 5 s in the server's memory: each test starts
// ten minutes after the one before, with nothing left to share.
let clock = NOW.getTime();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime((clock += 600_000));
  calls.length = 0;
  state.cookie = undefined;
  state.rounds = undefined;
  state.odds = undefined;
  state.signal = undefined;
  state.shorts = undefined;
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
  vi.useRealTimers();
});

describe("readEnVivoFixture", () => {
  it("needs EN_VIVO_FIXTURE=1 AND a known cookie", () => {
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "combate")).toBe("combate");
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "sellando")).toBe("sellando");
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "resultado")).toBe("resultado");
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "entre")).toBe("entre");
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "terminado")).toBe("terminado");
    expect(readEnVivoFixture({}, "combate")).toBeNull();
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "combate" }, "combate")).toBeNull();
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, "resultado-falso")).toBeNull();
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
  });

  it("is ignored in production, whatever the cookie says", () => {
    expect(readEnVivoFixture({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "combate")).toBeNull();
  });
});

describe("readEnVivoFixtureRounds (the 5-round focus, P0-4)", () => {
  it("only «5», and only with the canned mode on outside production", () => {
    expect(readEnVivoFixtureRounds({ EN_VIVO_FIXTURE: "1" }, "5")).toBe(5);
    expect(readEnVivoFixtureRounds({ EN_VIVO_FIXTURE: "1" }, "3")).toBeNull();
    expect(readEnVivoFixtureRounds({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
    expect(readEnVivoFixtureRounds({}, "5")).toBeNull();
    expect(readEnVivoFixtureRounds({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "5")).toBeNull();
  });
});

describe("readEnVivoFixtureOdds (the night's first result, P0-4)", () => {
  it("only «foco», and only with the canned mode on outside production", () => {
    expect(readEnVivoFixtureOdds({ EN_VIVO_FIXTURE: "1" }, "foco")).toBe("foco");
    expect(readEnVivoFixtureOdds({ EN_VIVO_FIXTURE: "1" }, "todas")).toBeNull();
    expect(readEnVivoFixtureOdds({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
    expect(readEnVivoFixtureOdds({}, "foco")).toBeNull();
    expect(readEnVivoFixtureOdds({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "foco")).toBeNull();
  });
});


// `calls` keeps 40 characters of each query: the samples ask for the period where
// the rows ask for ESPN's detail.
const isStats = (call: string) => call.startsWith("sql:SELECT fight_id, state, status_name, s");
const isSamples = (call: string) => call.startsWith("sql:SELECT fight_id, state, status_name, p");
/** The queries of the night among the calls (the cached ones, out). */
const reads = () => calls.filter((call) => call === "weighIns" || call.startsWith("sql:"));

describe("loadLiveSnapshot · 1,000 people watching [seg-5]", () => {
  it("🔴 their refreshes cost the base FOUR queries, not thousands", async () => {
    state.candidate = candidate("live");
    // What a refresh does: the action's strict check, and the page it paints.
    await Promise.all(
      Array.from({ length: 1000 }, async () => {
        await loadLiveSnapshot(NOW, { strict: true });
        await loadLiveSnapshot(NOW);
      }),
    );
    expect(reads()).toHaveLength(4);
    expect(reads().filter((call) => call === "sql:SELECT 1")).toHaveLength(1);
    expect(reads().filter(isStats)).toHaveLength(1);
    expect(reads().filter(isSamples)).toHaveLength(1);
  });

  it("5 s later they are read again: nobody is left with an old night", async () => {
    state.candidate = candidate("live");
    await loadLiveSnapshot(NOW);
    vi.setSystemTime(clock + 4_999);
    await loadLiveSnapshot(NOW);
    expect(reads().filter(isStats)).toHaveLength(1);
    vi.setSystemTime(clock + 5_000);
    await loadLiveSnapshot(NOW);
    expect(reads().filter(isStats)).toHaveLength(2);
    expect(reads().filter(isSamples)).toHaveLength(2);
    expect(reads().filter((call) => call === "weighIns")).toHaveLength(2);
  });

  it("🔴 a page painted empty by a failure does not make the strict check pass", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.candidate = candidate("live");
    state.sqlFail = /FROM live_fight_stats\b/;
    expect((await loadLiveSnapshot(NOW)).liveStats.size).toBe(0);
    await expect(loadLiveSnapshot(NOW, { strict: true })).rejects.toThrow();
    // And with the base back, the next one is right at once.
    state.sqlFail = null;
    await expect(loadLiveSnapshot(NOW, { strict: true })).resolves.toBeTruthy();
  });
});

describe("loadLiveSnapshot · real path", () => {
  it("without the variable: today's order, and the cookie is not even read", async () => {
    state.cookie = "combate";
    state.candidate = candidate("live");
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBeNull();
    expect(snapshot.phase).toBe("live");
    expect(calls.slice(0, 3)).toEqual(["candidate", "detail", "weighIns"]);
    expect(calls).toHaveLength(5);
    expect(isStats(calls[3]) && isSamples(calls[4])).toBe(true);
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

// Canned mode (T6b, B2 + amendment 1): the seven states come from ONE source,
// replayVelada over the frozen 1100 (UFC Fight Night: Prochazka vs. Stirling),
// moved so that the chosen instant is `now`. combate → sellando → resultado →
// entre follow the SAME focus fight, 18724 (Topuria vs Luna, the last prelim,
// won by Luna, the blue underdog, S-DEC), with the same event and video.
const FOCUS = 18724;
const NEXT = 18721; // first fight of the main card
const MAIN = 18718; // Prochazka vs Stirling
const FIRST_PRELIM = 21570;

function statesOf(snapshot: LiveSnapshot, now: Date = NOW) {
  const signals = liveSignals(snapshot.liveStats.values(), snapshot.sampleSeries, now);
  const states = computeBoutStates(
    snapshot.event!.bouts,
    snapshot.phase,
    snapshot.candidate!,
    now,
    signals.closedIds,
    signals.inProgressIds,
    signals.endedAt,
  );
  return { signals, states };
}

function boutOf(snapshot: LiveSnapshot, fightId: number) {
  const bout = snapshot.event!.bouts.find((one) => one.fightId === fightId);
  if (!bout) {
    throw new Error(`no bout ${fightId}`);
  }
  return bout;
}

function lastSampleAt(snapshot: LiveSnapshot, fightId: number): number {
  const series = snapshot.sampleSeries.get(fightId) ?? [];
  const last = series[series.length - 1];
  return Date.parse(last.sampledAt.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
}

// d-16 (4-dic): the canned «En directo». The canned video is written by hand, so it is
// never 'live' on its own (manualBroadcastState); this cookie lets an e2e see the phone
// layout of a real live broadcast.
describe("readEnVivoFixtureSignal (el «En directo» enlatado, d-16)", () => {
  it("la cookie se llama en_vivo_fixture_senal", () => {
    expect(EN_VIVO_FIXTURE_SIGNAL_COOKIE).toBe("en_vivo_fixture_senal");
  });

  it("solo «directo», y solo con el modo enlatado encendido fuera de producción", () => {
    expect(readEnVivoFixtureSignal({ EN_VIVO_FIXTURE: "1" }, "directo")).toBe("directo");
    expect(readEnVivoFixtureSignal({ EN_VIVO_FIXTURE: "1" }, "x")).toBeNull();
    expect(readEnVivoFixtureSignal({ EN_VIVO_FIXTURE: "1" }, "live")).toBeNull();
    expect(readEnVivoFixtureSignal({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
    expect(readEnVivoFixtureSignal({}, "directo")).toBeNull();
    expect(readEnVivoFixtureSignal({ EN_VIVO_FIXTURE: "combate" }, "directo")).toBeNull();
    expect(readEnVivoFixtureSignal({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "directo")).toBeNull();
  });
});

// Review of c-t6 (Codex, 9-dic): the e2e of «▶ Shorts» on /en-vivo needs the
// list to CHANGE between two refreshes of the page: empty (the monitor open
// must close and free the broadcast) and a new short in front of the one
// playing (the monitor keeps it by id, the same <iframe> node). A fifth canned
// cookie, `en_vivo_fixture_shorts`, as the other four: only with the canned
// mode on, never in production.
describe("the canned shorts list of /en-vivo (review of c-t6)", () => {
  const list = {
    fetchedAt: "2026-12-09T20:00:00.000Z",
    shorts: [
      { id: "fixShort-01", title: "one", seconds: 15, format: "9:16" as const, thumbnail: "data:x" },
      { id: "fixShort-02", title: "two", seconds: 20, format: "9:16" as const, thumbnail: "data:x" },
    ],
  };

  it("the cookie is en_vivo_fixture_shorts", () => {
    expect(EN_VIVO_FIXTURE_SHORTS_COOKIE).toBe("en_vivo_fixture_shorts");
  });

  it("«vacia» and «nuevo», and only with the canned mode on outside production", () => {
    expect(readEnVivoFixtureShorts({ EN_VIVO_FIXTURE: "1" }, "vacia")).toBe("vacia");
    expect(readEnVivoFixtureShorts({ EN_VIVO_FIXTURE: "1" }, "nuevo")).toBe("nuevo");
    expect(readEnVivoFixtureShorts({ EN_VIVO_FIXTURE: "1" }, "x")).toBeNull();
    expect(readEnVivoFixtureShorts({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
    expect(readEnVivoFixtureShorts({}, "vacia")).toBeNull();
    expect(readEnVivoFixtureShorts({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "vacia")).toBeNull();
  });

  it("withFixtureShorts: «vacia» → no shorts; «nuevo» → fixShort-00 FIRST, then the list as it was; null → the same object", () => {
    expect(withFixtureShorts(list, "vacia").shorts).toEqual([]);
    const fresh = withFixtureShorts(list, "nuevo");
    expect(fresh.shorts.map((s) => s.id)).toEqual(["fixShort-00", "fixShort-01", "fixShort-02"]);
    expect(list.shorts).toHaveLength(2);
    expect(withFixtureShorts(list, null)).toBe(list);
  });

  it("enVivoShorts: on the real path it hands back the list untouched and reads no cookie", async () => {
    state.shorts = "vacia";
    expect(await enVivoShorts(Promise.resolve(list))).toBe(list);
    process.env.EN_VIVO_FIXTURE = "1";
    process.env.VERCEL_ENV = "production";
    expect(await enVivoShorts(Promise.resolve(list))).toBe(list);
    expect(calls).not.toContain("cookies");
  });

  it("enVivoShorts: with the canned mode on, the cookie decides", async () => {
    process.env.EN_VIVO_FIXTURE = "1";
    state.shorts = "vacia";
    expect((await enVivoShorts(Promise.resolve(list))).shorts).toEqual([]);
    state.shorts = "nuevo";
    expect((await enVivoShorts(Promise.resolve(list))).shorts[0].id).toBe("fixShort-00");
    state.shorts = undefined;
    expect(await enVivoShorts(Promise.resolve(list))).toBe(list);
  });
});

describe("withFixtureSignal (d-16)", () => {
  const replay = {
    videoId: "abc123def45",
    title: "UFC 333 · Repetición",
    channel: null,
    state: "replay" as const,
  };

  it("vídeo + «directo» → state 'live' y lo demás igual, sin tocar el original", () => {
    const out = withFixtureSignal(replay, "directo");
    expect(out).toEqual({ ...replay, state: "live" });
    expect(out).not.toBe(replay);
    expect(replay.state).toBe("replay");
  });

  it("«off» y null no se convierten en vídeo", () => {
    expect(withFixtureSignal("off", "directo")).toBe("off");
    expect(withFixtureSignal(null, "directo")).toBeNull();
  });

  it("sin señal: el MISMO objeto (el camino real no cambia)", () => {
    expect(withFixtureSignal(replay, null)).toBe(replay);
    expect(withFixtureSignal(replay, undefined)).toBe(replay);
    expect(withFixtureSignal("off", null)).toBe("off");
    expect(withFixtureSignal(null, null)).toBeNull();
  });
});

// The page's load with a given cookie (the canned mode must be on).
async function canned(cookie: string, now: Date = NOW): Promise<LiveSnapshot> {
  state.cookie = cookie;
  return loadLiveSnapshot(now);
}

describe("loadLiveSnapshot · canned mode", () => {
  beforeEach(() => {
    process.env.EN_VIVO_FIXTURE = "1";
  });

  // 7-dic: + «jueces» (a «sellando») and «descanso» (a «combate»), two more instants of the night.
  // [d-20] 8-dic: + «sin-semana», «La sala» on its Thursday (a «sin»), and «sin-viernes», its Friday.
  // [n-20] 13-dic: + the judges' cards («tarjetas», «tarjetas-final») and the stopped fight («parado», with and without reason).
  it("the seven states of the page, plus the judges' wait, the break, the cards, the stopped fight and the room's Thursday and Friday", () => {
    expect([...EN_VIVO_FIXTURE_STATES].sort()).toEqual(
      ["combate", "descanso", "entre", "jueces", "parado", "parado-sin-motivo", "previa", "reloj-quieto", "resultado", "sellando", "sin", "sin-semana", "sin-viernes", "tarjetas", "tarjetas-final", "terminado"],
    );
  });

  it("n-20: the cards come with the live loop's bare «Decision», and the stopped fight with ESPN's «End R2»", async () => {
    const now = new Date("2026-12-13T12:00:00Z");
    const cards = await canned("tarjetas", now);
    expect(cards.event?.bouts.find((b) => b.fightId === 18724)?.method).toBe("Decision");
    expect(cards.liveStats.get(18724)?.judges).toEqual({ "6250": [29, 28, 28], "6693": [28, 29, 29] });
    const stopped = await canned("parado", now);
    expect(stopped.liveStats.get(18724)).toMatchObject({
      state: "in",
      statusName: "STATUS_END_OF_ROUND",
      displayClock: "1:59",
      pause: { reason: "low_blow", round: 2, clock: "1:59" },
    });
    expect((await canned("parado-sin-motivo", now)).liveStats.get(18724)?.pause?.reason).toBeNull();
    const still = await canned("reloj-quieto", now);
    expect(still.liveStats.get(18724)).toMatchObject({ statusName: "STATUS_IN_PROGRESS_2", displayClock: "1:59" });
    expect(still.liveStats.get(18724)?.pause).toBeUndefined();
    expect(Date.parse(still.sampleSeries.get(18724)!.at(-1)!.sampledAt.replace("+00", "Z"))).toBe(now.getTime() - 110_000);
    // the states of before keep none of it
    expect((await canned("resultado", now)).liveStats.get(18724)?.judges).toBeUndefined();
  });

  // [d-20] «sin-viernes» at any hour: the night is «tomorrow» (diasHastaLaVelada 1) and its first
  // segment more than 24 h away (the porra open, no real server would be on the preview yet),
  // including the hour before Madrid's 06:00 cut (05:30 Madrid = 04:30Z in December).
  for (const at of ["2026-12-04T13:00:00Z", "2026-12-04T22:30:00Z", "2026-12-04T04:30:00Z", "2026-12-04T04:59:00Z", "2026-12-04T23:59:00Z"]) {
    it(`sin-viernes: the next night is tomorrow and the porra is open, now = ${at}`, async () => {
      const now = new Date(at);
      const { enVivoFixtureExtras } = await import("@/lib/__fixtures__/en-vivo-estados");
      const { diasHastaLaVelada } = await import("@/lib/ufc-today");
      const { firstSegmentStart, PRE_WINDOW_MS } = await import("@/lib/live-event");
      const extras = enVivoFixtureExtras("sin-viernes", false, now);
      const event = extras.sala!.next!.event;
      expect(diasHastaLaVelada(event, now)).toBe(1);
      expect(diasHastaLaVelada(extras.nextHero!, now)).toBe(1);
      expect(firstSegmentStart(event)!.getTime() - now.getTime()).toBeGreaterThan(PRE_WINDOW_MS);
      // every fight frozen, no morning preview
      expect(extras.sala!.next!.forecasts!.model).toHaveLength(event.bouts.length);
      expect(extras.sala!.next!.previews).toEqual({});
    });
  }

  // [d-20] «Revive la última», canned: the 1100's record per round derived from its stored samples.
  it("cannedCardRounds: both corners in every round up to each fight's official end", async () => {
    const { cannedCardRounds } = await import("@/lib/__fixtures__/en-vivo-estados");
    const rows = cannedCardRounds();
    const fights = new Set(rows.map((r) => r.fightId));
    // every fight of the 1100 has a result and samples reaching its official end: all twelve get a film
    expect(fights.has(18718)).toBe(true);
    expect(fights.size).toBe(12);
    for (const id of fights) {
      const own = rows.filter((r) => r.fightId === id);
      const rounds = Math.max(...own.map((r) => r.round));
      expect(own).toHaveLength(rounds * 2);
      for (const r of own) {
        expect(r.sigStrikesLanded).toBeGreaterThanOrEqual(0);
        expect(r.takedownsLanded).toBeGreaterThanOrEqual(0);
      }
    }
    // the main event: KO in round 2
    expect(Math.max(...rows.filter((r) => r.fightId === 18718).map((r) => r.round))).toBe(2);
  });

  it("jueces: ESPN at «End R3» (of 3) 90 s ago, 'in' and no Final → sealing at the judges, nothing on", async () => {
    state.cookie = "jueces";
    const snapshot = await loadLiveSnapshot(NOW);
    const row = snapshot.liveStats.get(FOCUS)!;
    expect(row.state).toBe("in");
    expect(row.statusName).toBe("STATUS_END_OF_ROUND");
    expect(row.period).toBe(3);
    const view = buildLiveView(snapshot);
    expect(view.state).toBe("sellando");
    expect(view.focus?.bout.fightId).toBe(FOCUS);
    expect(view.focus?.lastRound).toEqual({ round: 3, judges: true });
    expect(NOW.getTime() - view.focus!.endedAt!.getTime()).toBe(90_000);
  });

  it("descanso: ESPN at «End R2» with «-», 30 s in → combate, the focus carries ESPN's status", async () => {
    state.cookie = "descanso";
    const snapshot = await loadLiveSnapshot(NOW);
    const view = buildLiveView(snapshot);
    expect(view.state).toBe("combate");
    expect(view.focus?.clock).toBe("-");
    expect(view.focus?.status).toBe("STATUS_END_OF_ROUND");
    expect(snapshot.liveStats.get(FOCUS)?.period).toBe(2);
  });

  it("combate: the canned event, without touching the base or the queries", async () => {
    state.cookie = "combate";
    const snapshot = await loadLiveSnapshot(NOW, { strict: true });
    expect(snapshot.fixture).toBe("combate");
    expect(calls).toEqual(["cookies"]);
    expect(snapshot.phase).toBe("live");
    const { signals, states } = statesOf(snapshot);
    expect([...states.entries()].filter(([, s]) => s === "live").map(([id]) => id)).toEqual([FOCUS]);
    // Confirmed by ESPN ('in', round ≥ 1), not deduced from the running order.
    expect([...signals.inProgressIds]).toEqual([FOCUS]);
    expect(states.get(FIRST_PRELIM)).toBe("finished");
    expect(states.get(NEXT)).toBe("pending");
    // Round 2, 1:59 left: the 16th sample of 18724, taken 10 s before now.
    expect(snapshot.sampleSeries.get(FOCUS)?.length).toBe(16);
    const row = snapshot.liveStats.get(FOCUS)!;
    expect(row.state).toBe("in");
    expect(row.period).toBe(2);
    expect(row.displayClock).toBe("1:59");
    expect(NOW.getTime() - lastSampleAt(snapshot, FOCUS)).toBe(10_000);
    expect(boutOf(snapshot, FOCUS).winnerId).toBeNull();
  });

  it("sellando: ESPN 'post' 30 s ago and no winner → sealing, and nothing CONFIRMED on", async () => {
    state.cookie = "sellando";
    const snapshot = await loadLiveSnapshot(NOW);
    const { signals, states } = statesOf(snapshot);
    expect(states.get(FOCUS)).toBe("sealing");
    expect(boutOf(snapshot, FOCUS).winnerId).toBeNull();
    expect(NOW.getTime() - signals.endedAt.get(FOCUS)!.getTime()).toBe(30_000);
    // The main card has started, so computeBoutStates DEDUCES the next fight
    // «live» from the running order (critique P0-2). ESPN has not said so:
    // no `in` for it, and the page (buildLiveView) keeps «sellando».
    expect(signals.inProgressIds.size).toBe(0);
    expect(snapshot.sampleSeries.has(NEXT)).toBe(false);
    expect([...states.entries()].filter(([, s]) => s === "live").map(([id]) => id)).toEqual([NEXT]);
  });

  it("resultado: the focus with its winner, ended 2.5 min ago (D9b: inside max(End R3 + 5, post + 3)), and the next not on yet", async () => {
    state.cookie = "resultado";
    const snapshot = await loadLiveSnapshot(NOW);
    const { signals, states } = statesOf(snapshot);
    const focus = boutOf(snapshot, FOCUS);
    expect(focus.winnerId).toBe(6693);
    expect(focus.winnerId).toBe(focus.blue.id);
    expect(focus.method).toBe("S-DEC");
    expect(states.get(FOCUS)).toBe("finished");
    expect(NOW.getTime() - signals.endedAt.get(FOCUS)!.getTime()).toBe(2.5 * 60_000);
    expect(signals.inProgressIds.size).toBe(0);
    expect(snapshot.sampleSeries.has(NEXT)).toBe(false);
  });

  it("entre: nothing on, the focus ended over RESULT_MAX_MS ago and the next without an `in`", async () => {
    state.cookie = "entre";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.phase).toBe("live");
    const { signals, states } = statesOf(snapshot);
    expect(signals.inProgressIds.size).toBe(0);
    expect([...states.values()]).not.toContain("sealing");
    expect(states.get(FOCUS)).toBe("finished");
    expect(NOW.getTime() - signals.endedAt.get(FOCUS)!.getTime()).toBeGreaterThan(RESULT_MAX_MS);
    // ESPN has nothing of the next fight yet: no sample, no live row.
    expect(snapshot.sampleSeries.has(NEXT)).toBe(false);
    expect(snapshot.liveStats.has(NEXT)).toBe(false);
    expect(boutOf(snapshot, NEXT).winnerId).toBeNull();
  });

  it("terminado: the main event with its winner, every fight decided", async () => {
    state.cookie = "terminado";
    const snapshot = await loadLiveSnapshot(NOW);
    const { signals } = statesOf(snapshot);
    const main = boutOf(snapshot, MAIN);
    expect(main.winnerId).toBe(6667);
    expect(main.method).toBe("KO/TKO - Punch");
    expect(snapshot.candidate!.mainEventFinished).toBe(true);
    expect(isMainEventFinished(snapshot.event!.bouts, signals.closedIds)).toBe(true);
    expect(snapshot.event!.bouts.every((one) => one.winnerId != null || one.method != null)).toBe(true);
    expect(signals.inProgressIds.size).toBe(0);
  });

  it("previa: the pre phase, no results", async () => {
    state.cookie = "previa";
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.phase).toBe("pre");
    expect(snapshot.event!.bouts.every((one) => one.winnerId == null && one.method == null)).toBe(true);
    expect(snapshot.liveStats.size).toBe(0);
    expect(snapshot.sampleSeries.size).toBe(0);
    expect(snapshot.weighIns.length).toBeGreaterThan(0);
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

  it("combate, sellando y resultado comparten evento, foco y vídeo (amendment 1)", async () => {
    const snaps = {
      combate: await canned("combate"),
      sellando: await canned("sellando"),
      resultado: await canned("resultado"),
      entre: await canned("entre"),
      previa: await canned("previa"),
      terminado: await canned("terminado"),
    };
    // The focus of each state, read from the data the way the page reads it.
    const focusOf = {
      combate: [...statesOf(snaps.combate).signals.inProgressIds],
      sellando: [...statesOf(snaps.sellando).states.entries()]
        .filter(([, s]) => s === "sealing")
        .map(([id]) => id),
      resultado: [...statesOf(snaps.resultado).signals.endedAt.entries()]
        .sort((a, b) => b[1].getTime() - a[1].getTime())
        .slice(0, 1)
        .map(([id]) => id),
      entre: [...statesOf(snaps.entre).signals.endedAt.entries()]
        .sort((a, b) => b[1].getTime() - a[1].getTime())
        .slice(0, 1)
        .map(([id]) => id),
    };
    expect(focusOf).toEqual({ combate: [FOCUS], sellando: [FOCUS], resultado: [FOCUS], entre: [FOCUS] });
    const ids = new Set(Object.values(snaps).map((one) => one.event!.id));
    const videos = new Set(Object.values(snaps).map((one) => one.event!.liveVideoId));
    const names = new Set(Object.values(snaps).map((one) => one.event!.name));
    expect(ids.size).toBe(1);
    expect(videos.size).toBe(1);
    expect(names.size).toBe(1);
    // Same card, same order, in every state (the turnero's rectangle).
    const cards = new Set(
      Object.values(snaps).map((one) => one.event!.bouts.map((bout) => bout.fightId).join(",")),
    );
    expect(cards.size).toBe(1);
  });

  // P0-4 with five rounds (a co-main title fight): the e2e turnero needs a
  // 5-round focus that goes combate → sellando → resultado with the player on,
  // and the 1100's main event cannot (its result ends the night: «terminado»,
  // player off). So the cookie en_vivo_fixture_asaltos=5 schedules the SAME
  // focus, 18724, at five rounds; nothing else of the night changes.
  it("en_vivo_fixture_asaltos=5: the focus is scheduled at 5 rounds in combate, sellando and resultado; the rest as is", async () => {
    for (const one of ["combate", "sellando", "resultado"]) {
      state.rounds = undefined;
      const three = await canned(one);
      state.rounds = "5";
      const five = await canned(one);
      expect({ state: one, rounds: boutOf(three, FOCUS).scheduledRounds }).toEqual({ state: one, rounds: 3 });
      expect({ state: one, rounds: boutOf(five, FOCUS).scheduledRounds }).toEqual({ state: one, rounds: 5 });
      // Same night otherwise: the other bouts, the samples and the states.
      const others = (snap: LiveSnapshot) => snap.event!.bouts.filter((bout) => bout.fightId !== FOCUS);
      expect(others(five)).toEqual(others(three));
      expect(five.sampleSeries).toEqual(three.sampleSeries);
      expect([...statesOf(five).states.entries()]).toEqual([...statesOf(three).states.entries()]);
      expect({ ...boutOf(five, FOCUS), scheduledRounds: 3 }).toEqual(boutOf(three, FOCUS));
    }
  });

  // P0-4, third pass (2-dic, review): «✓ Favorito X de N» appears on the side
  // of .ev with the night's FIRST result that has odds, and before the fix it
  // widened .ev__side so .ev grew and the player under it dropped (901-1180 px).
  // The canned focus is the last prelim, so the tally already existed in
  // combate. en_vivo_fixture_cuotas=foco leaves odds on the focus only: no
  // tally in combate and sellando, «0 de 1» in resultado (Luna, the underdog).
  it("en_vivo_fixture_cuotas=foco: odds on the focus only, so the tally first appears in resultado", async () => {
    state.odds = "foco";
    for (const one of ["combate", "sellando"]) {
      const snapshot = await canned(one);
      expect({ state: one, tally: favoriteTally(snapshot.event!.bouts) }).toEqual({ state: one, tally: null });
    }
    const result = await canned("resultado");
    expect(favoriteTally(result.event!.bouts)).toMatchObject({ ok: 0, n: 1 });
    const focus = boutOf(result, FOCUS);
    expect([focus.oddsRed, focus.oddsBlue]).toEqual([1.348, 3.31]);
    const others = result.event!.bouts.filter((bout) => bout.fightId !== FOCUS);
    expect(others.every((bout) => bout.oddsRed == null && bout.oddsBlue == null)).toBe(true);
    // Without the cookie the night keeps its odds (and its tally in combate).
    state.odds = undefined;
    expect(favoriteTally((await canned("combate")).event!.bouts)).not.toBeNull();
  });

  it("en_vivo_fixture_senal=directo: la instantánea enlatada lleva fixtureSignal «directo»", async () => {
    state.signal = "directo";
    const snapshot = await canned("combate");
    expect(snapshot.fixture).toBe("combate");
    expect(snapshot.fixtureSignal).toBe("directo");
    // the canned video stays the hand-written one: the page applies the signal
    const { enVivoFixtureSnapshot } = await import("@/lib/__fixtures__/en-vivo-estados");
    expect(snapshot.event).toEqual(enVivoFixtureSnapshot("combate", NOW).event);
  });

  it("sin la cookie de señal (o con otro valor) fixtureSignal es null", async () => {
    expect((await canned("combate")).fixtureSignal).toBeNull();
    state.signal = "x";
    expect((await canned("combate")).fixtureSignal).toBeNull();
  });

  it("en_vivo_fixture_senal sola (sin cookie de estado) no hace nada: el camino real, sin fixtureSignal", async () => {
    state.signal = "directo";
    state.candidate = null;
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBeNull();
    expect(snapshot.fixtureSignal ?? null).toBeNull();
  });

  it("en_vivo_fixture_asaltos alone (no state cookie) does nothing: the real path", async () => {
    state.rounds = "5";
    state.candidate = null;
    const snapshot = await loadLiveSnapshot(NOW);
    expect(snapshot.fixture).toBeNull();
  });

  it("relative to `now`: the same state any day gives the same picture", async () => {
    const later = new Date(NOW.getTime() + 3 * 86_400_000 + 1_234);
    const a = await canned("combate", NOW);
    const b = await canned("combate", later);
    expect(b.now).toBe(later);
    expect(b.sampleSeries.get(FOCUS)?.length).toBe(a.sampleSeries.get(FOCUS)?.length);
    expect(later.getTime() - lastSampleAt(b, FOCUS)).toBe(10_000);
    expect([...statesOf(b, later).states.entries()]).toEqual([...statesOf(a).states.entries()]);
  });

  // The shift moves eventDate by whole UTC days (the days startTime moved), so
  // the canned night stays coherent whatever hour the test runs.
  for (const at of ["2026-12-05T12:00:00Z", "2026-12-05T23:30:00Z", "2026-12-05T00:10:00Z"]) {
    it(`eventDate is startTime's day in every state, now = ${at}`, async () => {
      const now = new Date(at);
      for (const one of ["previa", "combate", "sellando", "resultado", "entre", "terminado"]) {
        const snapshot = await canned(one, now);
        const event = snapshot.event!;
        expect({ state: one, day: event.eventDate }).toEqual({ state: one, day: event.startTime!.slice(0, 10) });
      }
      const { enVivoFixtureExtras } = await import("@/lib/__fixtures__/en-vivo-estados");
      const hero = enVivoFixtureExtras("sin", false, now).nextHero!;
      expect(hero.eventDate).toBe(hero.startTime!.slice(0, 10));
    });
  }
});
