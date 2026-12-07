import { describe, expect, it, vi } from "vitest";

import velada1100 from "@/lib/__fixtures__/velada-1100.json";
import { parseEventTimestamp } from "@/lib/event-time";
import { replayVelada, type VeladaGuardada } from "@/lib/replay-velada";

// n-15: the replay tests walk the whole 1100 in 20 s steps (~1,460 instants).
// replayVelada used to re-parse and re-map all 361 frozen samples on every
// instant, so «nunca hay 2 filas vivas en curso» took ~1.4 s here and >5 s on
// the GitHub runner (CI red since d17951c). The frozen data never changes, so
// that work is done once per velada object. These tests pin both halves: the
// work is not repeated, and a replay does not depend on what was replayed
// before it.

const timeline = vi.hoisted(() => ({ calls: 0 }));

vi.mock("@/lib/fight-timeline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/fight-timeline")>();
  return {
    ...actual,
    mapFightTimelineSample: (...args: Parameters<typeof actual.mapFightTimelineSample>) => {
      timeline.calls += 1;
      return actual.mapFightTimelineSample(...args);
    },
  };
});

const V = velada1100 as unknown as VeladaGuardada;

function sampleMs(): number[] {
  return V.samples.map((row) => parseEventTimestamp(row.sampled_at)!.getTime());
}

describe("replayVelada (1100): the frozen samples are prepared once", () => {
  it("maps each frozen sample once, however many instants are replayed", () => {
    const times = sampleMs();
    const start = Math.min(...times);
    const end = parseEventTimestamp(V.cutAt)!.getTime();
    const copy = structuredClone(V);
    timeline.calls = 0;
    let steps = 0;
    for (let ms = start; ms <= end; ms += 600_000) {
      replayVelada(copy, new Date(ms));
      steps += 1;
    }
    expect(steps).toBeGreaterThan(40);
    // Exactly once each: fewer would mean samples silently skipped.
    expect(copy.samples.length).toBeGreaterThan(300);
    expect(timeline.calls).toBe(copy.samples.length);
  });

  it("the cached replay equals the uncached one, and the uncached one maps every sample", () => {
    const times = sampleMs();
    const start = Math.min(...times);
    const end = parseEventTimestamp(V.cutAt)!.getTime();
    const shared = structuredClone(V);
    let checked = 0;
    for (let ms = start; ms <= end; ms += 900_000) {
      // A new object has nothing cached: the work is done from scratch.
      timeline.calls = 0;
      const uncached = replayVelada(structuredClone(V), new Date(ms));
      expect(timeline.calls).toBe(V.samples.length);
      replayVelada(shared, new Date(ms)); // warms (first lap) or reuses the cache
      timeline.calls = 0;
      const cached = replayVelada(shared, new Date(ms));
      expect(timeline.calls).toBe(0);
      expect(cached).toEqual(uncached);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(30);
  });

  it("a replay does not depend on the instants replayed before it", () => {
    const times = sampleMs();
    const start = Math.min(...times);
    const end = parseEventTimestamp(V.cutAt)!.getTime();
    // Every sample instant, its +90 s reveal and +30 min freshness edges, and
    // the window ends: late instants first, so a cache leaking state from a
    // later replay into an earlier one would show.
    const instants = [
      ...new Set([start, end, ...times, ...times.map((ms) => ms + 90_000), ...times.map((ms) => ms + 1_800_000)]),
    ]
      .filter((_, index) => index % 7 === 0)
      .sort((a, b) => b - a);
    const shared = structuredClone(V);
    for (const ms of instants) {
      replayVelada(shared, new Date(ms + 3_600_000));
      const fresh = replayVelada(structuredClone(V), new Date(ms));
      expect(replayVelada(shared, new Date(ms))).toEqual(fresh);
    }
    expect(instants.length).toBeGreaterThan(100);
  });
});
