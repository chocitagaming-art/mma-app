import { afterEach, describe, expect, it, vi } from "vitest";

import { PREDICT_TIMEOUT_MS, requestPredictionPatient, type PredictionResult } from "@/components/market-model-comparison";

// [d-19] Inventory of 8-dic-2026, finding 1: in production the first press on
// /enfrentamiento gave «Predicción no disponible por ahora» (the model's cold
// start, past the 15 s limit) and the second answered in 265 ms. From then on
// the page tried twice, 15 s each.
//
// [pred-1] (diagnosis of 20-dic-2026) Two tries of 15 s still gave up before
// the model woke (~50 s), and /api/predict already retries against Render by
// itself. Now it is ONE long try of PREDICT_TIMEOUT_MS (~65 s, longer than the
// server's maxDuration): two of them would be more than two minutes.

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
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("unavailable: ONE try only (the server already retries), and says «unavailable»", async () => {
    const s = scripted([{ kind: "unavailable" }, ok]);
    await expect(requestPredictionPatient({ a: 1 }, { request: s.request })).resolves.toEqual({ kind: "unavailable" });
    expect(s.calls).toEqual([{ a: 1 }]);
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

  it("with the real call, a service that never answers is given up at ~65 s, with one fetch (never two minutes)", async () => {
    vi.useFakeTimers();
    let fetches = 0;
    vi.stubGlobal("fetch", ((_url: string, init?: RequestInit) => {
      fetches += 1;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }) as typeof fetch);
    let settledAt: number | null = null;
    const start = Date.now();
    const result = requestPredictionPatient({}).finally(() => {
      settledAt = Date.now() - start;
    });
    await vi.advanceTimersByTimeAsync(2 * PREDICT_TIMEOUT_MS + 5_000);
    await expect(result).resolves.toEqual({ kind: "unavailable" });
    expect(fetches).toBe(1);
    expect(settledAt).toBe(PREDICT_TIMEOUT_MS);
    expect(settledAt!).toBeLessThanOrEqual(70_000);
  });

  it("/enfrentamiento asks through it", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/matchup-client.tsx", "utf8");
    expect(src).toContain("requestPredictionPatient(");
  });
});
