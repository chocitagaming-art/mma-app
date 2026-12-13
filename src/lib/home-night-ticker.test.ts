import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventDetail } from "@/lib/types";

// [n-18] The home's ticker on the night of an event (the owner, 12-dic): with
// the 1097 on the air it still ran the previous event's results. It takes the
// SAME lines as /en-vivo (lib/live-ticker.ts) over the SAME reads and the same
// «is there an event on» (loadLiveSnapshot's phase, resolveLivePhase).

const reads: string[] = [];
const state: {
  cookie: string | undefined;
  candidate: LiveEventCandidate | null;
  candidateFails: boolean;
  bouts: unknown[];
  detailFails: boolean;
} = { cookie: undefined, candidate: null, candidateFails: false, bouts: [], detailFails: false };

const cached = vi.hoisted(() => ({ kept: new Map<string, unknown>(), asked: 0 }));

// A cache that remembers by its arguments and, as Next's, never keeps a failure.
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keyParts?: string[]) => async (...args: unknown[]) => {
    cached.asked += 1;
    const key = JSON.stringify([keyParts, args]);
    if (!cached.kept.has(key)) cached.kept.set(key, JSON.parse(JSON.stringify(await fn(...args))));
    return cached.kept.get(key);
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "en_vivo_fixture" && state.cookie ? { name, value: state.cookie } : undefined),
  }),
}));
vi.mock("@/lib/db", () => ({ sql: async () => [] }));
vi.mock("@/lib/queries/live", () => ({
  getLiveEventCandidate: async () => {
    reads.push("candidate");
    if (state.candidateFails) throw new Error("connection terminated");
    return state.candidate;
  },
  getLiveFightStats: async () => new Map(),
  getFightSampleSeries: async () => new Map(),
}));
vi.mock("@/lib/queries/events", () => ({
  getEventDetail: async (id: number) => {
    reads.push("detail");
    if (state.detailFails) throw new Error("statement timeout");
    return { id, bouts: state.bouts } as unknown as EventDetail;
  },
  getEventWeighIns: async () => [],
}));

const { homeNightTicker } = await import("@/lib/home-night-ticker");
const { enVivoFixtureSnapshot } = await import("@/lib/__fixtures__/en-vivo-estados");
const { buildLiveView } = await import("@/lib/live-view");
const { liveTickerData } = await import("@/lib/live-ticker");

// 18:00 UTC is the main card; the first slot opens at 15:00.
const START = "2026-12-12 18:00:00+00";
const at = (iso: string) => new Date(iso);

function fighter(id: number, name: string) {
  return { id, name, nickname: null, headshotUrl: null, nationality: null, wins: 1, losses: 0, draws: 0, rank: null };
}
const bout = (order: number, red: string, blue: string, extra: Record<string, unknown> = {}) => ({
  fightId: 100 + order,
  weightClass: "Lightweight",
  method: null,
  endRound: null,
  endTime: null,
  scheduledRounds: order === 1 ? 5 : 3,
  winnerId: null,
  boutOrder: order,
  cardSegment: order === 1 ? "main" : "prelims",
  status: null,
  isTitleFight: false,
  oddsRed: null,
  oddsBlue: null,
  red: fighter(order * 2, red),
  blue: fighter(order * 2 + 1, blue),
  ...extra,
});

beforeEach(() => {
  reads.length = 0;
  cached.kept.clear();
  cached.asked = 0;
  state.cookie = undefined;
  state.candidateFails = false;
  state.detailFails = false;
  state.candidate = {
    id: 2097,
    name: "UFC 335: Uno vs. Dos",
    eventDate: "2026-12-12",
    startTime: START,
    prelimsTime: "2026-12-12 15:00:00+00",
    earlyPrelimsTime: null,
    location: "Las Vegas, Nevada, USA",
    broadcast: null,
    mainEventFinished: false,
  };
  state.bouts = [
    bout(1, "Ana Uno", "Bea Dos"),
    bout(2, "Chase Hooper", "Alexander Padilla", { method: "CNC", endRound: 2, endTime: "1:28" }),
    bout(3, "Carla Tres", "Dora Cuatro", { method: "U-DEC", endRound: 3, endTime: "5:00", winnerId: 6 }),
  ];
  delete process.env.EN_VIVO_FIXTURE;
  delete process.env.VERCEL_ENV;
});
afterEach(() => {
  delete process.env.EN_VIVO_FIXTURE;
  vi.restoreAllMocks();
});

describe("[n-18] homeNightTicker: la cinta de la portada, la noche de una velada", () => {
  it("en directo: los resultados de ESTA noche, con su sin resultado", async () => {
    expect(await homeNightTicker(at("2026-12-12T17:00:00Z"))).toEqual({
      label: "En directo",
      detail: "UFC 335",
      live: true,
      items: [
        { name: "Hooper – Padilla", text: "· Sin resultado · R2" },
        { name: "Tres", text: "gana a Cuatro · Decisión · R3 5:00" },
      ],
    });
  });

  it("sin ningún resultado todavía: las líneas de la noche, nunca la velada anterior", async () => {
    state.bouts = [bout(1, "Ana Uno", "Bea Dos"), bout(2, "Chase Hooper", "Alexander Padilla")];
    const data = await homeNightTicker(at("2026-12-12T15:10:00Z"));
    // Nothing on yet (walkouts): /en-vivo is still in its «previa», and so is this ticker.
    expect(data).toMatchObject({ label: "Hoy", detail: "UFC 335", live: false });
    expect(data?.items.map((i) => i.name)).toEqual(["Hoy", "Estelar", "Abre la noche"]);
  });

  it("el resto de la semana, y también la víspera (fase «pre»): null, y no se lee nada más", async () => {
    for (const iso of ["2026-12-09T12:00:00Z", "2026-12-12T10:00:00Z", "2026-12-13T09:00:00Z"]) {
      expect(await homeNightTicker(at(iso)), iso).toBeNull();
    }
    state.candidate = null;
    expect(await homeNightTicker(at("2026-12-12T17:00:00Z"))).toBeNull();
    expect(reads).toEqual(["candidate", "candidate", "candidate", "candidate"]);
  });

  it("un fallo de la base no tumba la portada: null, y no se queda guardado", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const now = at("2026-12-12T17:00:00Z");
    state.candidateFails = true;
    expect(await homeNightTicker(now)).toBeNull();
    state.candidateFails = false;
    state.detailFails = true;
    expect(await homeNightTicker(now)).toBeNull();
    expect(error).toHaveBeenCalledTimes(2);
    state.detailFails = false;
    expect((await homeNightTicker(now))?.label).toBe("En directo");
  });

  // The home has many more visits than /en-vivo: one read of the whole night every 30 s, for
  // everybody. The half minute goes in the KEY: an expired entry of unstable_cache is still served
  // once, and after a quiet hour that would be the ticker of an hour ago.
  it("una sola lectura por medio minuto, y pasado ese medio minuto nunca se sirve la anterior", async () => {
    const details = () => reads.filter((r) => r === "detail").length;
    const first = await homeNightTicker(at("2026-12-12T17:00:01Z"));
    await homeNightTicker(at("2026-12-12T17:00:29Z"));
    expect(details()).toBe(1);
    state.bouts = [bout(1, "Ana Uno", "Bea Dos"), bout(2, "Chase Hooper", "Alexander Padilla", { winnerId: 4, method: "KO/TKO", endRound: 1, endTime: "0:30" })];
    const later = await homeNightTicker(at("2026-12-12T18:00:00Z"));
    expect(details()).toBe(2);
    expect(later).not.toEqual(first);
    expect(later?.items).toEqual([{ name: "Hooper", text: "gana a Padilla · KO/TKO · R1 0:30" }]);
  });

  it("enlatado (EN_VIVO_FIXTURE): la misma cinta que /en-vivo en cada estado de la noche, sin caché ni base", async () => {
    process.env.EN_VIVO_FIXTURE = "1";
    const now = at("2026-12-12T20:00:00Z");
    for (const fixture of ["combate", "sellando", "resultado", "entre", "terminado"] as const) {
      state.cookie = fixture;
      const s = enVivoFixtureSnapshot(fixture, now);
      expect(await homeNightTicker(now), fixture).toEqual(liveTickerData(buildLiveView(s), s.candidate!, now));
    }
    for (const fixture of ["previa", "sin"]) {
      state.cookie = fixture;
      expect(await homeNightTicker(now), fixture).toBeNull();
    }
    expect(reads).toEqual([]);
    expect(cached.asked).toBe(0);
  });
});
