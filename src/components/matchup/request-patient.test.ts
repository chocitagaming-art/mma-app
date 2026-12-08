import { describe, expect, it } from "vitest";

import { requestPredictionPatient, type PredictionResult } from "@/components/market-model-comparison";

// [d-19] Inventory of 8-dic-2026, finding 1: in production the first press on
// /enfrentamiento gave «Predicción no disponible por ahora» (the model's cold
// start, past the 15 s limit) and the second answered in 265 ms. The page now
// tries ONCE more by itself after an «unavailable», and never more than that.

const ok = { kind: "ok", prediction: { redProbability: 0.6 } } as unknown as PredictionResult;

function scripted(answers: PredictionResult[]) {
  const calls: unknown[] = [];
  const request = async (body: unknown) => {
    calls.push(body);
    return answers[Math.min(calls.length - 1, answers.length - 1)];
  };
  return { calls, request };
}

describe("requestPredictionPatient", () => {
  it("unavailable, then ok: tries twice and gives the prediction", async () => {
    const s = scripted([{ kind: "unavailable" }, ok]);
    await expect(requestPredictionPatient({ a: 1 }, { request: s.request })).resolves.toBe(ok);
    expect(s.calls).toEqual([{ a: 1 }, { a: 1 }]);
  });

  it("unavailable twice: stops at two tries and says «unavailable»", async () => {
    const s = scripted([{ kind: "unavailable" }]);
    await expect(requestPredictionPatient({}, { request: s.request })).resolves.toEqual({ kind: "unavailable" });
    expect(s.calls).toHaveLength(2);
  });

  it("ok at the first try: one call only", async () => {
    const s = scripted([ok]);
    await requestPredictionPatient({}, { request: s.request });
    expect(s.calls).toHaveLength(1);
  });

  it("an error (a 400 with its message) is not retried", async () => {
    const s = scripted([{ kind: "error", message: "Peleador no encontrado" }]);
    await expect(requestPredictionPatient({}, { request: s.request })).resolves.toEqual({
      kind: "error",
      message: "Peleador no encontrado",
    });
    expect(s.calls).toHaveLength(1);
  });

  it("/enfrentamiento asks through it", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/matchup-client.tsx", "utf8");
    expect(src).toContain("requestPredictionPatient(");
  });
});
