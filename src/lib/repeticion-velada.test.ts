import { describe, expect, it } from "vitest";

import velada1100 from "@/lib/__fixtures__/velada-1100.json";
import { parseEventTimestamp } from "@/lib/event-time";
import type { BoutLiveState } from "@/lib/live-event";
import { buildLiveView } from "@/lib/live-view";
import type { LivePageState, LiveView } from "@/lib/live-view-types";
import { replayVelada, veladaFightMarks, type VeladaGuardada } from "@/lib/replay-velada";

// repeticion-1100 (tanda 6b, B13; META 2 of plan-t6b + amendment 2): the whole
// night of the 1100 (UFC Fight Night: Prochazka vs. Stirling, 21-nov-2026)
// replayed in 20 s steps through the SAME chain the page runs: replayVelada
// (lib/replay-velada.ts, the reads) → buildLiveView (lib/live-view.ts, the
// seven states). Every check below is written against the frozen data
// (veladaFightMarks and the final results of the JSON), never against what
// buildLiveView itself says, so a wrong state cannot agree with itself.
//
// - no row ever goes back (Por empezar → A continuación → En curso →
//   Sellando → Finalizada), and never two fights «En curso» at once;
// - every winner lands on ITS fightId, and never before its reveal;
// - «sellando» and «resultado» are about the fight ESPN closed last;
// - the night goes through previa, combate, sellando, resultado, entre and
//   terminado, and ends «terminado · 12 de 12».

const V = velada1100 as unknown as VeladaGuardada;
const STEP_MS = 20_000;
const N = V.event.bouts.length;

function at(pgText: string | null): Date {
  const date = parseEventTimestamp(pgText);
  if (!date) {
    throw new Error(`bad timestamp in velada-1100.json: ${pgText}`);
  }
  return date;
}

// The order a row may move in. «next» and «pending» never come back once
// a row is on, sealing or decided.
const RANK: Record<BoutLiveState, number> = { pending: 0, next: 1, live: 2, sealing: 3, finished: 4 };

const FINAL = new Map(V.event.bouts.map((bout) => [bout.fightId, bout]));
const MARKS = veladaFightMarks(V);

type Step = { t: Date; view: LiveView };

// From two hours before the first slot (the previa) to the export's cut
// (last `in` + 2.5 h, the main event long decided).
function replayNight(): Step[] {
  const firstSlot = at(V.event.earlyPrelimsTime ?? V.event.prelimsTime ?? V.event.startTime);
  const start = firstSlot.getTime() - 2 * 3_600_000;
  const end = at(V.cutAt).getTime();
  const steps: Step[] = [];
  for (let ms = start; ms <= end; ms += STEP_MS) {
    const t = new Date(ms);
    steps.push({ t, view: buildLiveView(replayVelada(V, t), t) });
  }
  return steps;
}

// [b-jueces] 7-dic: a fight is over at the end of its LAST scheduled round too
// («End R3» of 3, the judges), before ESPN's first `post`. From the raw samples.
const LAST_ROUND_END = new Map<number, number>();
for (const s of V.samples) {
  const rounds = FINAL.get(s.fight_id)?.scheduledRounds;
  if (rounds == null || s.status_name !== "STATUS_END_OF_ROUND" || (s.period ?? 0) < rounds) continue;
  if (!LAST_ROUND_END.has(s.fight_id)) LAST_ROUND_END.set(s.fight_id, at(s.sampled_at).getTime());
}

// The fight ESPN closed last at `t` (the latest close ≤ t: the end of the last
// round, else the first `post`), from the data.
function lastClosedAt(t: Date): number | null {
  let best: { fightId: number; ms: number } | null = null;
  for (const [fightId, mark] of MARKS) {
    const post = mark.firstPostAt?.getTime();
    const bell = LAST_ROUND_END.get(fightId);
    const ms = bell != null && (post == null || bell < post) ? bell : post;
    if (ms != null && ms <= t.getTime() && (best == null || ms > best.ms)) {
      best = { fightId, ms };
    }
  }
  return best?.fightId ?? null;
}

const NIGHT = replayNight();

describe("repeticion-1100: the 1100 replayed in 20 s steps through replayVelada → buildLiveView", () => {
  it("covers the night: more than 1500 steps, from the previa to the cut", () => {
    expect(NIGHT.length).toBeGreaterThan(1500);
    expect(NIGHT[0].view.state).toBe("previa");
  });

  it("ninguna fila retrocede de estado (Por empezar → A continuación → En curso → Sellando → Finalizada)", () => {
    const seen = new Map<number, { state: BoutLiveState; t: Date }>();
    const backwards: string[] = [];
    for (const { t, view } of NIGHT) {
      for (const row of view.rows) {
        const before = seen.get(row.bout.fightId);
        if (before && RANK[row.state] < RANK[before.state]) {
          backwards.push(
            `${row.bout.fightId}: ${before.state} (${before.t.toISOString()}) → ${row.state} (${t.toISOString()})`,
          );
        }
        seen.set(row.bout.fightId, { state: row.state, t });
      }
    }
    expect(backwards).toEqual([]);
  });

  it("nunca hay 2 en curso: at most one row «live», and it is the one ESPN confirms", () => {
    for (const { t, view } of NIGHT) {
      const live = view.rows.filter((row) => row.state === "live");
      expect(live.length, `two fights «En curso» at ${t.toISOString()}`).toBeLessThanOrEqual(1);
      expect(view.rows.filter((row) => row.confirmed).length).toBeLessThanOrEqual(1);
      for (const row of live) {
        expect(row.confirmed, `a deduced «live» shown as «En curso» at ${t.toISOString()}`).toBe(true);
      }
    }
  });

  it("cada ganador cae en su fightId, y nunca antes de su revelado (primer post + 90 s)", () => {
    for (const { t, view } of NIGHT) {
      for (const row of view.rows) {
        const final = FINAL.get(row.bout.fightId);
        const revealAt = MARKS.get(row.bout.fightId)?.revealAt;
        expect(final, `unknown fight ${row.bout.fightId}`).toBeDefined();
        if (row.outcome == null) continue;
        expect(
          revealAt != null && t.getTime() >= revealAt.getTime(),
          `${row.bout.fightId} shows a result before its reveal, at ${t.toISOString()}`,
        ).toBe(true);
        expect(row.bout.winnerId, `${row.bout.fightId} at ${t.toISOString()}`).toBe(final!.winnerId);
        expect(row.bout.method).toBe(final!.method);
        if (row.outcome === "red" || row.outcome === "blue") {
          const winner = row.outcome === "red" ? row.bout.red.id : row.bout.blue.id;
          expect(winner, `${row.bout.fightId}: the outcome names the wrong corner`).toBe(final!.winnerId);
        }
      }
    }
  });

  it("resolved never goes down and total is always the 12 of the card", () => {
    let resolved = 0;
    for (const { t, view } of NIGHT) {
      if (view.state === "sin") continue;
      expect(view.total).toBe(N);
      expect(view.rows).toHaveLength(N);
      expect(view.resolved, `resolved went down at ${t.toISOString()}`).toBeGreaterThanOrEqual(resolved);
      resolved = view.resolved;
    }
  });

  it("la secuencia contiene previa, combate, sellando, resultado, entre y terminado, y nunca «sin»", () => {
    const states = new Set<LivePageState>(NIGHT.map((step) => step.view.state));
    for (const state of ["previa", "combate", "sellando", "resultado", "entre", "terminado"] as const) {
      expect(states.has(state), `the night never shows «${state}»`).toBe(true);
    }
    expect(states.has("sin")).toBe(false);
  });

  it("combate: the focus is ESPN's confirmed fight, whose last sample ≤ t is `in`", () => {
    for (const { t, view } of NIGHT) {
      if (view.state !== "combate") continue;
      const focus = view.focus!;
      expect(focus.confirmed).toBe(true);
      expect(focus.state).toBe("live");
      const lastSample = V.samples
        .filter((row) => row.fight_id === focus.bout.fightId && at(row.sampled_at).getTime() <= t.getTime())
        .at(-1);
      expect(lastSample?.state, `combate on ${focus.bout.fightId} at ${t.toISOString()}`).toBe("in");
      expect(view.refreshSeconds).toBe(20);
    }
  });

  it("sellando y resultado hablan del combate que ESPN cerró el último, y resultado lleva su ganador", () => {
    for (const { t, view } of NIGHT) {
      if (view.state !== "sellando" && view.state !== "resultado") continue;
      const focus = view.focus!;
      expect(focus.bout.fightId, `«${view.state}» at ${t.toISOString()}`).toBe(lastClosedAt(t));
      if (view.state === "sellando") {
        expect(focus.state).toBe("sealing");
        expect(focus.outcome).toBeNull();
      } else {
        expect(focus.state).toBe("finished");
        expect(focus.bout.winnerId).toBe(FINAL.get(focus.bout.fightId)!.winnerId);
        expect(view.srMessage).toMatch(/^Resultado provisional: /);
      }
    }
  });

  it("amendment 2: «sellando» appears in at least N−1 fights, «resultado» in N−1 (all but the main event)", () => {
    const sealed = new Set<number>();
    const decided = new Set<number>();
    for (const { view } of NIGHT) {
      if (view.state === "sellando") sealed.add(view.focus!.bout.fightId);
      if (view.state === "resultado") decided.add(view.focus!.bout.fightId);
    }
    expect(sealed.size).toBeGreaterThanOrEqual(N - 1);
    expect(decided.size).toBeGreaterThanOrEqual(N - 1);
  });

  it("once «terminado», it stays", () => {
    const first = NIGHT.findIndex((step) => step.view.state === "terminado");
    expect(first).toBeGreaterThan(0);
    for (const { t, view } of NIGHT.slice(first)) {
      expect(view.state, `left «terminado» at ${t.toISOString()}`).toBe("terminado");
    }
  });

  it("acaba en «terminado · 12 de 12»", () => {
    const end = NIGHT.at(-1)!.view;
    expect(end.state).toBe("terminado");
    expect(end.resolved).toBe(12);
    expect(end.total).toBe(12);
    expect(end.srMessage).toBe("Velada terminada: 12 de 12 combates resueltos.");
    expect(end.refreshSeconds).toBeNull();
  });
});
