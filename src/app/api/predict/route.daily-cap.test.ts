import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));

vi.mock("@anthropic-ai/sdk", () => ({
  Anthropic: vi.fn(function () {
    return { messages: { create: createMock } };
  }),
}));
// The per-IP limiter has its own tests; here it would share the faked Redis.
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: async () => ({ allowed: true, retryAfter: 0 }),
}));

import contract from "@/lib/__fixtures__/predict-response.json";
import { _resetAiDailyCap } from "@/lib/ai-daily-cap";

import { POST } from "./route";

const REDIS_URL = "https://redis.test";
const serviceMock = vi.fn();
const redisMock = vi.fn();

// The prediction cache survives between tests: every request asks for a new pair.
let nextFighterId = 1;
function predict(redFighterId = (nextFighterId += 2)): Promise<Response> {
  return POST(
    new Request("http://localhost:3000/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify({ redFighterId, blueFighterId: redFighterId + 1 }),
    }),
  );
}

type Payload = {
  redProbability: number;
  blueProbability: number;
  explanation: string;
  explanationSource: string;
};

async function expectLocalSummary(response: Response) {
  expect(response.status).toBe(200);
  const payload = (await response.json()) as Payload;
  expect(payload.redProbability).toBe(contract.redProbability);
  expect(payload.blueProbability).toBe(contract.blueProbability);
  expect(payload.explanationSource).toBe("fallback");
  expect(payload.explanation.length).toBeGreaterThan(0);
}

async function sourceOf(response: Response) {
  expect(response.status).toBe(200);
  return ((await response.json()) as Payload).explanationSource;
}

beforeEach(() => {
  _resetAiDailyCap();
  vi.stubEnv("PREDICTION_SERVICE_URL", "https://prediction.test");
  vi.stubEnv("PREDICTION_SERVICE_API_KEY", "");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("PREDICT_AI_DAILY_CAP", "1");
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.startsWith(REDIS_URL) ? redisMock(url, init) : serviceMock(url, init),
  );
  serviceMock.mockImplementation(async () => new Response(JSON.stringify(contract)));
  createMock.mockResolvedValue({ content: [{ type: "text", text: "Análisis IA." }] });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.mocked(console.warn).mockRestore();
  vi.mocked(console.error).mockRestore();
  serviceMock.mockReset();
  redisMock.mockReset();
  createMock.mockReset();
});

describe("POST /api/predict — daily cap on the AI explanation", () => {
  it("over the cap it still answers 200 with the prediction and the local summary", async () => {
    expect(await sourceOf(await predict())).toBe("anthropic");
    await expectLocalSummary(await predict());
    await expectLocalSummary(await predict());
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("a cap of 0 means no AI text", async () => {
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "0");
    await expectLocalSummary(await predict());
    expect(createMock).not.toHaveBeenCalled();
  });

  it("concurrent requests do not exceed the cap", async () => {
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "3");
    const sources = await Promise.all(
      Array.from({ length: 10 }, async () => sourceOf(await predict())),
    );
    expect(sources.filter((source) => source === "anthropic")).toHaveLength(3);
    expect(createMock).toHaveBeenCalledTimes(3);
  });

  it("a cached prediction does not spend a unit", async () => {
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "2");
    const pair = (nextFighterId += 2);
    for (let i = 0; i < 4; i += 1) {
      expect(await sourceOf(await predict(pair))).toBe("anthropic");
    }
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(await sourceOf(await predict())).toBe("anthropic");
    await expectLocalSummary(await predict());
  });

  it("a failed prediction service does not spend a unit", async () => {
    serviceMock.mockImplementationOnce(async () => new Response("{}", { status: 500 }));
    expect((await predict()).status).toBe(503);
    expect(await sourceOf(await predict())).toBe("anthropic");
    await expectLocalSummary(await predict());
  });

  it("without an API key it does not spend a unit", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await expectLocalSummary(await predict());
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    expect(await sourceOf(await predict())).toBe("anthropic");
    await expectLocalSummary(await predict());
  });

  it.each([
    ["is down", () => Promise.reject(new TypeError("fetch failed"))],
    ["hangs", () => new Promise(() => {})],
  ])("when Redis %s it answers the local summary and never calls Anthropic", async (_case, reply) => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", REDIS_URL);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    redisMock.mockImplementation(reply);
    await expectLocalSummary(await predict());
    expect(redisMock).toHaveBeenCalledTimes(1);
    expect(createMock).not.toHaveBeenCalled();
  });
});
