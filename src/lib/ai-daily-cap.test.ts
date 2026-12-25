import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import {
  AI_CAP_WAIT_MS,
  DEFAULT_AI_DAILY_CAP,
  _resetAiDailyCap,
  readAiDailyCap,
  reserveAiCall,
} from "@/lib/ai-daily-cap";

// Upstash is faked at the network level, so the real @upstash/redis client runs:
// what it sends, how often it retries and how it treats a timeout are covered.
const fetchMock = vi.fn();

type StoredValue = { value: string; ttlSeconds: number };

// Does what CAP_SCRIPT does, in one synchronous step as Redis runs a script.
function fakeUpstash(store: Map<string, StoredValue>) {
  return async (_url: string, init: RequestInit) => {
    const [command, , keyCount, usedKey, noticeKey, limit, ttl] = JSON.parse(
      init.body as string,
    ) as [string, string, number, string, string, number, number];
    expect(command).toBe("eval");
    expect(keyCount).toBe(2);
    const used = Number(store.get(usedKey)?.value ?? "0");
    let result = 0;
    if (used < limit) {
      store.set(usedKey, { value: String(used + 1), ttlSeconds: ttl });
      result = 1;
    } else if (!store.has(noticeKey)) {
      store.set(noticeKey, { value: "1", ttlSeconds: ttl });
      result = -1;
    }
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
}

function useRedis() {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.test");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
}

async function reserveMany(times: number): Promise<number> {
  const results = await Promise.all(Array.from({ length: times }, () => reserveAiCall()));
  return results.filter(Boolean).length;
}

let warn: MockInstance<typeof console.warn>;
let error: MockInstance<typeof console.error>;

beforeEach(() => {
  _resetAiDailyCap();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  vi.stubEnv("PREDICT_AI_DAILY_CAP", undefined);
  vi.stubGlobal("fetch", fetchMock);
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  fetchMock.mockReset();
});

describe("readAiDailyCap", () => {
  it("is 300 when the variable is missing", () => {
    expect(DEFAULT_AI_DAILY_CAP).toBe(300);
    expect(readAiDailyCap()).toBe(300);
  });

  it.each([
    ["50", 50],
    [" 50 ", 50],
    ["0", 0],
  ])("accepts %j", (raw, expected) => {
    vi.stubEnv("PREDICT_AI_DAILY_CAP", raw);
    expect(readAiDailyCap()).toBe(expected);
  });

  it.each(["", "  ", "-1", "1.5", "1e9", "0x10", "abc", "Infinity", "99999999999999999999"])(
    "falls back to 300 on the invalid value %j",
    (raw) => {
      vi.stubEnv("PREDICT_AI_DAILY_CAP", raw);
      expect(readAiDailyCap()).toBe(300);
    },
  );
});

describe("reserveAiCall — without Redis", () => {
  it("allows 300 calls a day by default, also when they arrive at once", async () => {
    expect(await reserveMany(350)).toBe(300);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("starts again at 00:00 UTC, not before", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "2");
    vi.setSystemTime("2026-12-25T10:00:00Z");
    expect(await reserveMany(3)).toBe(2);
    vi.setSystemTime("2026-12-25T23:59:59.999Z");
    expect(await reserveAiCall()).toBe(false);
    vi.setSystemTime("2026-12-26T00:00:00Z");
    expect(await reserveMany(3)).toBe(2);
    expect(warn).toHaveBeenCalledTimes(2); // one per day, not one per refusal
  });

  it("logs the cap once, however many requests it refuses", async () => {
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "1");
    await reserveMany(20);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("(1)");
  });
});

describe("reserveAiCall — with Redis", () => {
  it("never exceeds the cap with concurrent requests from several instances", async () => {
    const store = new Map<string, StoredValue>();
    fetchMock.mockImplementation(fakeUpstash(store));
    useRedis();
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "5");

    let allowed = 0;
    for (let instance = 0; instance < 3; instance += 1) {
      _resetAiDailyCap(); // a new instance remembers nothing: only Redis does
      allowed += await reserveMany(4);
    }

    expect(allowed).toBe(5);
    expect(warn).toHaveBeenCalledTimes(1); // once across instances
  });

  it("uses one key per UTC day, with an expiry and no visitor data", async () => {
    const store = new Map<string, StoredValue>();
    fetchMock.mockImplementation(fakeUpstash(store));
    useRedis();
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "1");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-12-25T23:59:59Z");
    expect(await reserveMany(2)).toBe(1);
    vi.setSystemTime("2026-12-26T00:00:01Z");
    expect(await reserveMany(1)).toBe(1);

    expect([...store.keys()]).toEqual([
      "ai-cap:predict:2026-12-25",
      "ai-cap:predict:2026-12-25:notice",
      "ai-cap:predict:2026-12-26",
    ]);
    for (const { ttlSeconds } of store.values()) expect(ttlSeconds).toBe(172_800);
  });

  // The counter and its expiry must be one command: with INCR + EXPIRE apart, a
  // failure between them would leave a counter that never goes away.
  it("the script writes every key together with its expiry", async () => {
    fetchMock.mockImplementation(fakeUpstash(new Map()));
    useRedis();
    await reserveAiCall();
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    const script = (JSON.parse(init.body as string) as string[])[1]!;
    const writes = script.split("\n").filter((line) => /'(SET|INCR\w*)'/u.test(line));
    expect(writes).toHaveLength(2);
    for (const line of writes) expect(line).toContain("'EX', ARGV[2]");
  });

  it("a cap of 0 refuses without asking Redis", async () => {
    useRedis();
    vi.stubEnv("PREDICT_AI_DAILY_CAP", "0");
    expect(await reserveAiCall()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["the network fails", async () => Promise.reject(new TypeError("fetch failed"))],
    ["Upstash answers 500", async () => new Response('{"error":"ERR"}', { status: 500 })],
    ["the answer is not a verdict", async () => new Response('{"result":"OK"}')],
    ["the answer is empty", async () => new Response('{"result":null}')],
  ])("refuses, asking only once, when %s", async (_case, respond) => {
    fetchMock.mockImplementation(respond);
    useRedis();
    expect(await reserveAiCall()).toBe(false);
    // No retry: a request whose answer was lost may already have been counted.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses when the Redis URL is malformed", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "not-a-url");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    expect(await reserveAiCall()).toBe(false);
  });

  it("does not log every failed request during a Redis outage", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    useRedis();
    await reserveMany(10);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["honours the abort signal", true],
    ["ignores the abort signal", false],
  ])("refuses after a short wait when Redis hangs and %s", async (_case, honoursSignal) => {
    fetchMock.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          if (!honoursSignal) return;
          init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
        }),
    );
    useRedis();
    const startedAt = performance.now();
    expect(await reserveAiCall()).toBe(false);
    const waited = performance.now() - startedAt;
    expect(waited).toBeGreaterThan(AI_CAP_WAIT_MS * 0.9);
    expect(waited).toBeLessThan(AI_CAP_WAIT_MS * 3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
