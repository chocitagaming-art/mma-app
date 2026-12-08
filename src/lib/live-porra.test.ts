import { describe, expect, it } from "vitest";

import { groupBoutsBySegment } from "@/lib/event-sections";
import { resolveLivePhase } from "@/lib/live-event";
import { porraBouts, porraDeadline, porraResultBouts } from "@/lib/live-porra";
import { previaView } from "@/lib/live-sala";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// [d-20] The server half of the porra: the card in order (main event first),
// the model's favourite from the room's own preview (free behind Pro, no %),
// the deadline in Spain's time and the last night's results.

function fighter(id: number, name: string): EventBoutFighter {
  return { id, name, nickname: null, headshotUrl: null, nationality: null, wins: 10, losses: 2, draws: 0, rank: null, heightCm: null, reachCm: null, stance: null, birthDate: null };
}

function bout(fightId: number, order: number, segment: string, red: string, blue: string, wc = "Lightweight"): EventBout {
  return {
    fightId,
    weightClass: wc,
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: order === 1 ? 5 : 3,
    winnerId: null,
    boutOrder: order,
    cardSegment: segment,
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: fighter(fightId * 10 + 1, red),
    blue: fighter(fightId * 10 + 2, blue),
  };
}

// The prelims come first in the array on purpose: the main event must still lead.
const CARD = [
  bout(3, 6, "prelims", "Max Hooper", "Ruben Padilla"),
  bout(1, 1, "main", "Charles Oliveira", "Mauricio Lopes"),
  bout(2, 2, "main", "Alex Pereira", "Sergei Pavlovich", "Heavyweight"),
];

const PREVIEW = (pRed: number) => ({
  computedAt: "2026-12-10T06:00:00.000Z",
  model: { redProbability: pRed, blueProbability: 1 - pRed, lowConfidence: false, topFeatures: [], methodPrediction: null, featureContributions: null, modelTrainedAt: null, frozenAt: "2026-12-10T06:00:00.000Z" },
});

describe("live-porra · porraBouts", () => {
  const sections = groupBoutsBySegment(CARD);

  it("every fight, main event first and marked, the rest in card order; surnames and the weight class in Spanish", () => {
    const out = porraBouts(sections, null);
    expect(out.map((b) => b.fightId)).toEqual([1, 2, 3]);
    expect(out[0]).toMatchObject({ red: "Oliveira", blue: "Lopes", main: true, label: "Estelar · Peso Ligero" });
    expect(out[1]).toMatchObject({ main: false, label: "Peso Pesado" });
    // [d-20] v2: each corner's fighter id goes with it (the porra stores the fighter, not the corner)
    expect(out[0]).toMatchObject({ redId: 11, blueId: 12 });
  });

  it("the model's favourite from previaView; no row → null (no «Modelo»); 50 % → «even»", () => {
    const view = previaView(sections, null, { 1: PREVIEW(0.47), 2: PREVIEW(0.5) }, false);
    const out = porraBouts(sections, view);
    expect(out.map((b) => b.model)).toEqual(["blue", "even", null]);
  });

  it("[pro] behind the switch the favourite is still there, and nothing carries a %", () => {
    const view = previaView(sections, null, { 1: PREVIEW(0.62) }, true);
    const out = porraBouts(sections, view);
    expect(out[0].model).toBe("red");
    expect(JSON.stringify(out)).not.toMatch(/0\.62|62/);
  });
});

describe("live-porra · porraDeadline (Spain's time, the civil day)", () => {
  // [d-20] review: /en-vivo stops being the room PRE_WINDOW_MS (24 h) before
  // the first segment (resolveLivePhase → "pre" → the preview broadcast, with
  // no porra), so the porra closes then and says that time, not the night's.
  it("early prelims at 22:00 UTC on Saturday: closes 24 h before, «las 23:00 del viernes»", () => {
    const d = porraDeadline({ eventDate: "2026-12-12", earlyPrelimsTime: "2026-12-12T22:00:00Z", prelimsTime: "2026-12-13T00:00:00Z", startTime: "2026-12-13T02:00:00Z" });
    expect(d).toEqual({ closesAt: "2026-12-11T22:00:00.000Z", text: "las 23:00 del viernes" });
  });

  it("closes exactly when the page turns into the preview (resolveLivePhase says \"pre\")", () => {
    const times = { eventDate: "2026-12-12", earlyPrelimsTime: "2026-12-12T22:00:00Z", prelimsTime: null, startTime: "2026-12-13T02:00:00Z" };
    const at = Date.parse(porraDeadline(times)!.closesAt);
    expect(resolveLivePhase(times, new Date(at - 1))).toBe("none");
    expect(resolveLivePhase(times, new Date(at))).toBe("pre");
  });

  it("a madrugada card: «la 01:00 del sábado» (RAE: «a la una»)", () => {
    const d = porraDeadline({ eventDate: "2026-12-12", earlyPrelimsTime: null, prelimsTime: null, startTime: "2026-12-13T00:00:00Z" });
    expect(d?.text).toBe("la 01:00 del sábado");
  });

  it("no time known: null, never a made-up deadline", () => {
    expect(porraDeadline({ eventDate: "2026-12-12", earlyPrelimsTime: null, prelimsTime: null, startTime: null })).toBeNull();
  });
});

describe("live-porra · porraResultBouts", () => {
  it("each fight's outcome from its winner and method: a corner, a draw, a no contest or nothing yet", () => {
    const won = { ...bout(1, 1, "main", "Charles Oliveira", "Mauricio Lopes"), winnerId: 12, method: "U-DEC" };
    const draw = { ...bout(2, 2, "main", "Alex Pereira", "Sergei Pavlovich"), method: "Draw" };
    const nc = { ...bout(3, 3, "main", "Max Hooper", "Ruben Padilla"), method: "CNC" };
    const pending = bout(4, 4, "main", "Uno Rojo", "Dos Azul");
    const out = porraResultBouts(groupBoutsBySegment([won, draw, nc, pending]));
    expect(out.map((b) => [b.fightId, b.outcome])).toEqual([
      [1, "blue"],
      [2, "draw"],
      [3, "nc"],
      [4, null],
    ]);
    expect(out[0]).toMatchObject({ red: "Oliveira", blue: "Lopes", redId: 11, blueId: 12 });
  });
});
