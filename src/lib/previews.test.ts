import { beforeEach, describe, expect, it, vi } from "vitest";

// [prox-1] The model's PROVISIONAL forecast of an upcoming fight
// (fight_previews, migration 037 in mma-ingesta), recomputed every morning.
// The frozen one (fight_forecasts) still wins over it: the page only asks for
// this when nothing is frozen. Never throws: the table may not exist yet.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => {
    const kept = new Map<string, unknown>();
    return async (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (kept.has(key)) return kept.get(key);
      const value = await fn(...args);
      kept.set(key, value);
      return value;
    };
  },
}));

import { cookies } from "next/headers";

import { sql } from "@/lib/db";
import {
  PREVIEW_FIXTURE_COOKIE,
  PREVIEW_MAX_AGE_MS,
  cannedPreview,
  formatPreviewLabel,
  getFightPreview,
  previewForClient,
  readPreviewFixture,
  shouldAskPreview,
} from "@/lib/previews";

const sqlMock = vi.mocked(sql);
const cookiesMock = vi.mocked(cookies);

const NOW = new Date("2026-12-08T10:00:00Z");
const DETAIL = {
  topFeatures: [{ name: "age_diff", value: 4.5, direction: "blue", contribution: -0.3 }],
  methodPrediction: {
    predicted: "decision",
    trainedAt: "2026-07-20",
    probabilities: { decision: 0.6, ko: 0.3, submission: 0.1 },
  },
  lowConfidence: false,
  modelTrainedAt: "2026-06-27",
  context: { matchupDate: "2026-12-12" },
};

const previewRow = (extra: Record<string, unknown> = {}) => ({
  fight_id: 22400,
  red_fighter_id: 10,
  blue_fighter_id: 20,
  p_red: "0.6200",
  detail: DETAIL,
  computed_at: new Date("2026-12-08T06:00:00Z"),
  ...extra,
});

/** Each test uses its own fight id: the mocked cache keeps values between tests. */
let nextId = 1000;
const fightId = () => nextId++;

beforeEach(() => {
  sqlMock.mockReset();
  cookiesMock.mockReset();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.unstubAllEnvs();
});

describe("getFightPreview", () => {
  it("same corners: the model as computed, its factors, its method and when (ISO)", async () => {
    sqlMock.mockResolvedValueOnce([previewRow()] as never);
    const preview = await getFightPreview(fightId(), 10, 20);
    expect(preview).not.toBeNull();
    expect(preview!.model.redProbability).toBeCloseTo(0.62);
    expect(preview!.model.blueProbability).toBeCloseTo(0.38);
    expect(preview!.model.topFeatures).toEqual([{ name: "age_diff", value: 4.5, direction: "blue", contribution: -0.3 }]);
    expect(preview!.model.methodPrediction?.predicted).toBe("decision");
    expect(preview!.model.lowConfidence).toBe(false);
    expect(preview!.computedAt).toBe("2026-12-08T06:00:00.000Z");
    const [query, params] = sqlMock.mock.calls[0];
    expect(query).toMatch(/FROM fight_previews/);
    expect(params).toEqual([expect.any(Number)]);
  });

  it("the pair the other way round: 1 - p_red, and every factor points to the other corner", async () => {
    sqlMock.mockResolvedValueOnce([previewRow()] as never);
    const preview = await getFightPreview(fightId(), 20, 10);
    expect(preview!.model.redProbability).toBeCloseTo(0.38);
    expect(preview!.model.topFeatures[0]).toMatchObject({ direction: "red", contribution: 0.3 });
  });

  it("another pair (the bout changed after the morning run): null", async () => {
    sqlMock.mockResolvedValueOnce([previewRow()] as never);
    expect(await getFightPreview(fightId(), 10, 30)).toBeNull();
  });

  it("no row: null", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    expect(await getFightPreview(fightId(), 10, 20)).toBeNull();
  });

  it("older than 36 h (the morning job died): null, nothing stale is shown", async () => {
    const old = new Date(NOW.getTime() - PREVIEW_MAX_AGE_MS - 60_000);
    sqlMock.mockResolvedValueOnce([previewRow({ computed_at: old })] as never);
    expect(PREVIEW_MAX_AGE_MS).toBe(36 * 3600 * 1000);
    expect(await getFightPreview(fightId(), 10, 20)).toBeNull();
  });

  it("just under 36 h: still shown", async () => {
    const recent = new Date(NOW.getTime() - PREVIEW_MAX_AGE_MS + 60_000);
    sqlMock.mockResolvedValueOnce([previewRow({ computed_at: recent })] as never);
    expect(await getFightPreview(fightId(), 10, 20)).not.toBeNull();
  });

  it("the table does not exist yet (42P01, migration 037 not applied): null, quietly", async () => {
    sqlMock.mockRejectedValueOnce(Object.assign(new Error('relation "fight_previews" does not exist'), { code: "42P01" }));
    expect(await getFightPreview(fightId(), 10, 20)).toBeNull();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("a failure is null, logged, and NOT cached: the next request asks again", async () => {
    const id = fightId();
    sqlMock.mockRejectedValueOnce(new Error("connect ETIMEDOUT"));
    expect(await getFightPreview(id, 10, 20)).toBeNull();
    expect(console.error).toHaveBeenCalled();
    sqlMock.mockResolvedValueOnce([previewRow()] as never);
    expect(await getFightPreview(id, 10, 20)).not.toBeNull();
    expect(sqlMock).toHaveBeenCalledTimes(2);
  });

  it("an unreadable p_red: null, never a crash", async () => {
    sqlMock.mockResolvedValueOnce([previewRow({ p_red: "abc" })] as never);
    expect(await getFightPreview(fightId(), 10, 20)).toBeNull();
  });

  it("without both corners: null, and the base is not asked", async () => {
    expect(await getFightPreview(fightId(), 10, null)).toBeNull();
    expect(sqlMock).not.toHaveBeenCalled();
  });
});

describe("canned preview (e2e)", () => {
  it("the cookie only counts with the canned mode on and never in production", () => {
    expect(readPreviewFixture({ EN_VIVO_FIXTURE: "1" }, "1")).toBe("previa");
    expect(readPreviewFixture({ EN_VIVO_FIXTURE: "1" }, "0")).toBe("sin-previa");
    expect(readPreviewFixture({ EN_VIVO_FIXTURE: "1" }, undefined)).toBeNull();
    expect(readPreviewFixture({ EN_VIVO_FIXTURE: "1" }, "x")).toBeNull();
    expect(readPreviewFixture({}, "1")).toBeNull();
    expect(readPreviewFixture({}, "0")).toBeNull();
    expect(readPreviewFixture({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "1")).toBeNull();
    expect(readPreviewFixture({ EN_VIVO_FIXTURE: "1", VERCEL_ENV: "production" }, "0")).toBeNull();
  });

  it("with the mode on and the cookie at 0: no preview even if the base has one, the base not asked (review of 8-dic)", async () => {
    // The specs that press «Predecir con el modelo» need a bout WITHOUT a
    // preview; once the morning job fills fight_previews there is none left in
    // the base, so they force it instead of skipping in silence.
    vi.stubEnv("EN_VIVO_FIXTURE", "1");
    cookiesMock.mockResolvedValue({ get: (name: string) => (name === PREVIEW_FIXTURE_COOKIE ? { value: "0" } : undefined) } as never);
    sqlMock.mockResolvedValue([previewRow({ computed_at: new Date(NOW.getTime() - 60_000) })] as never);
    expect(await getFightPreview(fightId(), 10, 20)).toBeNull();
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("with the mode on and the cookie: a canned preview for today's corners, the base not asked", async () => {
    vi.stubEnv("EN_VIVO_FIXTURE", "1");
    cookiesMock.mockResolvedValue({ get: (name: string) => (name === PREVIEW_FIXTURE_COOKIE ? { value: "1" } : undefined) } as never);
    const preview = await getFightPreview(fightId(), 10, 20);
    expect(preview).toEqual(cannedPreview(NOW));
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it("without the mode on, the cookies are not even read", async () => {
    sqlMock.mockResolvedValueOnce([] as never);
    await getFightPreview(fightId(), 10, 20);
    expect(cookiesMock).not.toHaveBeenCalled();
  });
});

describe("formatPreviewLabel (Spain's time)", () => {
  it("computed today: «Calculada hoy · 07:00»", () => {
    expect(formatPreviewLabel("2026-12-08T06:00:00Z", NOW)).toBe("Calculada hoy · 07:00");
  });
  it("computed another day: «Calculada el lun 7 · 07:00»", () => {
    expect(formatPreviewLabel("2026-12-07T06:00:00Z", NOW)).toBe("Calculada el lun 7 · 07:00");
  });
  it("today is Spain's day, not UTC's: 23:30 UTC of the 7th is the 8th at 00:30 in Madrid", () => {
    expect(formatPreviewLabel("2026-12-07T23:30:00Z", new Date("2026-12-08T09:00:00Z"))).toBe("Calculada hoy · 00:30");
  });
  it("summer time: 05:00 UTC in July is 07:00 in Madrid", () => {
    expect(formatPreviewLabel("2026-07-14T05:00:00Z", new Date("2026-07-14T10:00:00Z"))).toBe("Calculada hoy · 07:00");
  });
  it("an unreadable date: null", () => {
    expect(formatPreviewLabel("not a date", NOW)).toBeNull();
  });
});

describe("previewForClient (switch off)", () => {
  it("the model as it is and the label", () => {
    const preview = cannedPreview(new Date("2026-12-08T06:00:00Z"));
    const client = previewForClient(preview, false, NOW);
    expect(client.model).toBe(preview.model);
    expect(client.label).toBe("Calculada hoy · 07:00");
  });
});

describe("shouldAskPreview (when the page asks for this morning's preview)", () => {
  const base = { showComparison: true, forecastRead: true, frozenModel: null, redId: 10, blueId: 20 };
  it("an upcoming bout with its model block, nothing frozen and the frozen read fine: yes", () => {
    expect(shouldAskPreview(base)).toBe(true);
  });
  it("the read of fight_forecasts failed: no (a frozen one may exist; the provisional must not pass for it)", () => {
    expect(shouldAskPreview({ ...base, forecastRead: false })).toBe(false);
  });
  it("a frozen model forecast: no (it wins)", () => {
    expect(shouldAskPreview({ ...base, frozenModel: cannedPreview(NOW).model })).toBe(false);
  });
  it("no model block, or a corner missing: no", () => {
    expect(shouldAskPreview({ ...base, showComparison: false })).toBe(false);
    expect(shouldAskPreview({ ...base, redId: null })).toBe(false);
    expect(shouldAskPreview({ ...base, blueId: null })).toBe(false);
  });
});
