import { describe, expect, it } from "vitest";

import { modelTally, type ModelForecast } from "@/lib/model-tally";
import type { LiveRow } from "@/lib/live-view-types";

// [la-noche] How many fights the MODEL called right, from its forecast frozen
// in fight_forecasts (source = 'model') before the night. Pure: the rows of
// the view and the frozen forecasts in, the count out.
//
// The rules are those of the frozen table (migration 035) and of the
// ingesta's measurement (congelar_pronosticos.py, score() and reconcile()):
// p = 0.5 is «a la par», counted in n but never a hit; corners swapped since
// the freeze → 1 - p; another pair under the fight id → looked for among the
// night's other fights (ids shuffled) and moved there if exactly one has it,
// else discarded; a draw, a no contest or no result yet → not counted.

type Outcome = LiveRow["outcome"];

function row(fightId: number, redId: number | null, blueId: number | null, outcome: Outcome): LiveRow {
  return {
    bout: { fightId, red: { id: redId }, blue: { id: blueId } },
    outcome,
  } as unknown as LiveRow;
}

const fc = (fightId: number, redId: number, blueId: number, pRed: number): ModelForecast => ({
  fightId,
  redId,
  blueId,
  pRed,
});

describe("modelTally", () => {
  it("counts a red pick that wins and a blue pick that loses", () => {
    const t = modelTally(
      [row(1, 10, 11, "red"), row(2, 20, 21, "red")],
      [fc(1, 10, 11, 0.6), fc(2, 20, 21, 0.43)],
    );
    expect(t).toMatchObject({ ok: 1, n: 2, kept: 2 });
    expect(t.hits.get(1)).toBe(true);
    expect(t.hits.get(2)).toBe(false);
  });

  it("corners swapped since the freeze → reads 1 - p", () => {
    // Frozen as 11 (red) vs 10 (blue) with p_red 0.7: the model backed 11, who is blue today.
    const t = modelTally([row(1, 10, 11, "blue")], [fc(1, 11, 10, 0.7)]);
    expect(t).toMatchObject({ ok: 1, n: 1, kept: 1 });
  });

  it("another pair under the same fight id, found in no other fight → discarded (not kept, not counted)", () => {
    const t = modelTally([row(1, 10, 11, "red")], [fc(1, 10, 99, 0.7)]);
    expect(t).toMatchObject({ ok: 0, n: 0, kept: 0 });
    expect(t.hits.size).toBe(0);
  });

  it("fight ids shuffled since the freeze → each forecast moves to the fight that has its pair (reconcile)", () => {
    // Frozen under 1 with the pair of 2 and under 2 with the pair of 1, as the
    // ingesta's «pareja barajada, la de hoy esta en el combate X».
    const t = modelTally(
      [row(1, 10, 11, "red"), row(2, 20, 21, "blue")],
      [fc(1, 20, 21, 0.6), fc(2, 10, 11, 0.6)],
    );
    expect(t).toMatchObject({ ok: 1, n: 2, kept: 2 });
    expect(t.hits.get(1)).toBe(true);
    expect(t.hits.get(2)).toBe(false);
  });

  it("a moved forecast also reads 1 - p when its corners come swapped", () => {
    // Under 1, the pair of 2 reversed (21 red, 20 blue) with p 0.7: it backed 21, blue today.
    const t = modelTally([row(1, 10, 11, "red"), row(2, 20, 21, "blue")], [fc(1, 21, 20, 0.7)]);
    expect(t).toMatchObject({ ok: 1, n: 1, kept: 1 });
    expect(t.hits.get(2)).toBe(true);
    expect(t.hits.has(1)).toBe(false);
  });

  it("a forecast that fits its own fight wins over one moved there", () => {
    const t = modelTally(
      [row(1, 10, 11, "red"), row(2, 20, 21, "red")],
      [fc(1, 20, 21, 0.3), fc(2, 20, 21, 0.8)],
    );
    expect(t).toMatchObject({ ok: 1, n: 1, kept: 1 });
    expect(t.hits.get(2)).toBe(true);
  });

  it("p = 0.5 is «a la par»: counted in n, never a hit (score() of the ingesta)", () => {
    const t = modelTally([row(1, 10, 11, "red")], [fc(1, 10, 11, 0.5)]);
    expect(t).toMatchObject({ ok: 0, n: 1, kept: 1 });
    expect(t.hits.get(1)).toBeNull();
  });

  it("the ingesta's own case: score([(0.5, 1), (0.6, 1)]) is 1 of 2", () => {
    const t = modelTally(
      [row(1, 10, 11, "red"), row(2, 20, 21, "red")],
      [fc(1, 10, 11, 0.5), fc(2, 20, 21, 0.6)],
    );
    expect(t).toMatchObject({ ok: 1, n: 2, kept: 2 });
  });

  it("draw, no contest and no result yet are not counted", () => {
    const t = modelTally(
      [row(1, 10, 11, "draw"), row(2, 20, 21, "nc"), row(3, 30, 31, null)],
      [fc(1, 10, 11, 0.6), fc(2, 20, 21, 0.6), fc(3, 30, 31, 0.6)],
    );
    expect(t).toMatchObject({ ok: 0, n: 0, kept: 3 });
  });

  it("a fight without a forecast, or a corner without an id, is not counted", () => {
    const t = modelTally([row(1, 10, 11, "red"), row(2, null, 21, "blue")], [fc(2, 20, 21, 0.3)]);
    expect(t).toMatchObject({ ok: 0, n: 0, kept: 0 });
  });

  it("no forecasts → all zero", () => {
    expect(modelTally([row(1, 10, 11, "red")], [])).toMatchObject({ ok: 0, n: 0, kept: 0 });
  });
});
