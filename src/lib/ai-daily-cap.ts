import { Redis } from "@upstash/redis";

// GLOBAL daily cap on the paid Anthropic call of /api/predict, summed over all
// visitors. The per-IP limit (rate-limit.ts) does not bound the bill: many IPs,
// each within its own limit, still add up.
//
// The DAY is the UTC calendar day: the counter starts again at 00:00 UTC (01:00
// in Spain in winter, 02:00 in summer).
//
// With Upstash configured the counter is shared by every instance. If Redis then
// fails or is slow the call is REFUSED, unlike the per-IP limiter: here failing
// open costs money, and failing closed only swaps the AI text for the local
// summary. Without Upstash it counts in memory, but only outside production:
// there every instance would have its own 300, so missing credentials refuse too.

export const DEFAULT_AI_DAILY_CAP = 300;

// Longest wait for Redis. The caller must have this much budget to spare.
export const AI_CAP_WAIT_MS = 1_000;

// Longer than the day it counts, so a key never dies while it is still in use.
const KEY_TTL_SECONDS = 2 * 24 * 60 * 60;

const FAILURE_LOG_INTERVAL_MS = 10 * 60_000;

// Redis runs a script as one step, so two requests cannot both take the last
// unit. The value and its expiry are a single SET: a counter without expiry
// cannot exist. KEYS[2] marks that the cap was already logged today.
const CAP_SCRIPT = `
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used < tonumber(ARGV[1]) then
  redis.call('SET', KEYS[1], used + 1, 'EX', ARGV[2])
  return 1
end
if redis.call('SET', KEYS[2], '1', 'NX', 'EX', ARGV[2]) then
  return -1
end
return 0
`;

const ALLOWED = 1;
const REFUSED_FIRST = -1;
const REFUSED = 0;

// Lazy singleton per instance, as in rate-limit.ts.
let redis: Redis | undefined;
let memory = { day: "", used: 0, noticed: false };
let lastFailureLogAt: number | undefined;

// PREDICT_AI_DAILY_CAP: a whole number, 0 = no AI text. Anything else → 300.
export function readAiDailyCap(): number {
  const raw = process.env.PREDICT_AI_DAILY_CAP?.trim() ?? "";
  const cap = /^\d+$/u.test(raw) ? Number(raw) : NaN;
  return Number.isSafeInteger(cap) ? cap : DEFAULT_AI_DAILY_CAP;
}

function takeFromMemory(day: string, cap: number): number {
  if (memory.day !== day) memory = { day, used: 0, noticed: false };
  if (memory.used < cap) {
    memory.used += 1;
    return ALLOWED;
  }
  if (memory.noticed) return REFUSED;
  memory.noticed = true;
  return REFUSED_FIRST;
}

async function takeFromRedis(
  url: string,
  token: string,
  day: string,
  cap: number,
): Promise<number> {
  redis ??= new Redis({
    url,
    token,
    // One attempt only: if the answer is lost the unit may already be counted.
    // `retry: false` is not the same, the client still makes a second attempt.
    retry: { retries: 0 },
    // As a FUNCTION on purpose: with a plain signal the client turns an abort
    // into a successful answer instead of throwing.
    signal: () => AbortSignal.timeout(AI_CAP_WAIT_MS),
    enableAutoPipelining: false,
  });
  const key = `ai-cap:predict:${day}`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const verdict = await Promise.race([
      redis.eval<number[], unknown>(CAP_SCRIPT, [key, `${key}:notice`], [cap, KEY_TTL_SECONDS]),
      // The bound must hold even if the transport ignores the signal.
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Redis timeout")), AI_CAP_WAIT_MS);
      }),
    ]);
    if (verdict !== ALLOWED && verdict !== REFUSED_FIRST && verdict !== REFUSED) {
      throw new Error("Unexpected answer from Redis");
    }
    return verdict;
  } finally {
    clearTimeout(timer);
  }
}

// Takes one unit of today's cap. Call it right before the Anthropic request and
// only then: a unit is not given back. False = use the local summary. Never throws.
export async function reserveAiCall(): Promise<boolean> {
  const cap = readAiDailyCap();
  if (cap === 0) return false;

  const day = new Date().toISOString().slice(0, 10);
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    if (!(url && token) && process.env.NODE_ENV === "production") {
      throw new Error("Upstash is not configured");
    }
    const verdict =
      url && token ? await takeFromRedis(url, token, day, cap) : takeFromMemory(day, cap);
    if (verdict === REFUSED_FIRST) {
      console.warn(
        `[ai-daily-cap] tope diario de explicaciones con IA alcanzado (${cap}) el ${day}; resumen local hasta las 00:00 UTC`,
      );
    }
    return verdict === ALLOWED;
  } catch (error) {
    const now = Date.now();
    if (lastFailureLogAt === undefined || now - lastFailureLogAt >= FAILURE_LOG_INTERVAL_MS) {
      lastFailureLogAt = now;
      console.error("[ai-daily-cap] sin contador compartido (Redis); se usa el resumen local", error);
    }
    return false;
  }
}

// Only for tests.
export function _resetAiDailyCap(): void {
  redis = undefined;
  memory = { day: "", used: 0, noticed: false };
  lastFailureLogAt = undefined;
}
