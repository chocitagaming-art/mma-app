import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";

import { sql } from "@/lib/db";
import { frozenForecastFor, frozenModelForClient, type FrozenModel } from "@/lib/frozen-forecast";
import { PRO_GATE_ENABLED } from "@/lib/pro";

// [prox-1] The model's PROVISIONAL forecast of an upcoming fight
// (fight_previews, migration 037 in mma-ingesta), recomputed every morning.
// It is NOT the frozen one: fight_forecasts (lib/queries/fight-forecast.ts)
// is THE forecast said before the night and always wins over this. On
// /fights/[id] the order is: frozen > this morning's preview > the button
// «Predecir con el modelo».
//
// Same shape and rules as the frozen model row (lib/frozen-forecast.ts,
// frozenForecastFor): same pair → as computed; swapped → 1 - p_red (and every
// factor points to the other corner); another pair → nothing.
//
// Same cache rules as getFightForecastRows: 5 minutes; the cached function
// THROWS on a failure so a failure is never kept, and the wrapper turns it
// into null. The table may not exist yet (42P01: migration 037 not applied):
// that is null too, without filling the logs.
//
// 🪤 Not getFightDetail: its 60 s cache is not touched.

/** A preview older than this is not shown: if the morning job dies, nothing stale stays up. */
export const PREVIEW_MAX_AGE_MS = 36 * 60 * 60 * 1000;

export type FightPreview = {
  /** The model for TODAY's corners; `frozenAt` holds computed_at. */
  model: FrozenModel;
  /** ISO time of computed_at. */
  computedAt: string;
};

/** What crosses to the browser: the (Pro-trimmed) model and its label, written on the server. */
export type ClientPreview = { model: FrozenModel; label: string };

type PreviewRow = {
  fight_id: number;
  red_fighter_id: number;
  blue_fighter_id: number;
  p_red: string | number;
  detail: unknown;
  computed_at: string | Date;
};

const getFightPreviewRowCached = unstable_cache(
  async (fightId: number): Promise<PreviewRow | null> => {
    const rows = await sql<PreviewRow>(
      `SELECT fight_id, red_fighter_id, blue_fighter_id, p_red, detail, computed_at
         FROM fight_previews
        WHERE fight_id = $1`,
      [fightId],
    );
    const row = rows[0];
    if (!row) return null;
    // The cache keeps JSON: the TIMESTAMPTZ goes as an ISO string from the start.
    return {
      ...row,
      computed_at: row.computed_at instanceof Date ? row.computed_at.toISOString() : String(row.computed_at),
    };
  },
  ["fight-preview"],
  { revalidate: 300, tags: ["fight-previews"] },
);

// ── Canned mode (e2e) ───────────────────────────────────────────────────────
// fight_previews is empty (or missing) in the base the e2e reads, so the e2e
// asks for a canned preview with the `previa_fixture=1` cookie. It only counts
// with the canned mode of the e2e server on (EN_VIVO_FIXTURE=1, the same
// switch as /en-vivo's canned states, already set by playwright.config.ts and
// the megatest) and never in production.
export const PREVIEW_FIXTURE_COOKIE = "previa_fixture";

function cannedModeOn(env: Record<string, string | undefined>): boolean {
  return env.EN_VIVO_FIXTURE === "1" && env.VERCEL_ENV !== "production";
}

/**
 * «previa»: the canned preview (`previa_fixture=1`); «sin-previa»: none at all,
 * whatever the base holds (`previa_fixture=0`, review of 8-dic: the specs that
 * press «Predecir con el modelo» need a bout without one, and once the morning
 * job fills fight_previews the base has none left); null: the real one.
 */
export type PreviewFixture = "previa" | "sin-previa";

export function readPreviewFixture(
  env: Record<string, string | undefined>,
  cookieValue: string | undefined,
): PreviewFixture | null {
  if (!cannedModeOn(env)) return null;
  return cookieValue === "1" ? "previa" : cookieValue === "0" ? "sin-previa" : null;
}

/** The canned preview: red 62 %, two factors and how it ends, computed `at`, for today's corners. */
export function cannedPreview(at: Date): FightPreview {
  const computedAt = at.toISOString();
  return {
    computedAt,
    model: {
      redProbability: 0.62,
      blueProbability: 0.38,
      lowConfidence: false,
      topFeatures: [
        { name: "age_diff", value: -4.5, direction: "red", contribution: 0.21 },
        { name: "reach_diff", value: -6, direction: "blue", contribution: -0.08 },
      ],
      methodPrediction: {
        probabilities: { decision: 0.55, ko: 0.33, submission: 0.12 },
        predicted: "decision",
        trainedAt: null,
      },
      featureContributions: null,
      modelTrainedAt: null,
      frozenAt: computedAt,
    },
  };
}

async function cannedRequested(): Promise<PreviewFixture | null> {
  // The cookies are only read with the canned mode on: a normal request never
  // touches them from here.
  if (!cannedModeOn(process.env)) return null;
  try {
    const jar = await cookies();
    return readPreviewFixture(process.env, jar.get(PREVIEW_FIXTURE_COOKIE)?.value);
  } catch {
    return null;
  }
}

function isMissingTable(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "42P01";
}

/**
 * This morning's preview of the fight for today's corners, or null: none,
 * another pair, older than 36 h, the table missing or any failure. Never throws.
 */
export async function getFightPreview(
  fightId: number,
  redId: number | null,
  blueId: number | null,
): Promise<FightPreview | null> {
  if (redId == null || blueId == null) return null;
  const canned = await cannedRequested();
  if (canned === "previa") return cannedPreview(new Date());
  if (canned === "sin-previa") return null;
  let row: PreviewRow | null;
  try {
    row = await getFightPreviewRowCached(fightId);
  } catch (error) {
    if (!isMissingTable(error)) {
      console.error(`getFightPreview(${fightId}) degraded to null:`, (error as { message?: string })?.message);
    }
    return null;
  }
  if (!row) return null;
  const computedAt = new Date(row.computed_at);
  const age = Date.now() - computedAt.getTime();
  if (Number.isNaN(age) || age > PREVIEW_MAX_AGE_MS) return null;
  // The frozen row's reader, so the corners, the factors and the method are
  // read exactly as the frozen forecast's.
  const model = frozenForecastFor(
    [
      {
        source: "model",
        red_fighter_id: row.red_fighter_id,
        blue_fighter_id: row.blue_fighter_id,
        p_red: row.p_red,
        detail: row.detail,
        frozen_at: computedAt.toISOString(),
      },
    ],
    redId,
    blueId,
  )?.model;
  return model ? { model, computedAt: computedAt.toISOString() } : null;
}

const MADRID = "Europe/Madrid";

function madridDay(d: Date): string {
  // en-CA writes YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: MADRID, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** «Calculada hoy · 07:00» or «Calculada el lun 7 · 07:00», in Spain's time; null when unreadable. */
export function formatPreviewLabel(computedAt: string, now: Date = new Date()): string | null {
  const d = new Date(computedAt);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("es-ES", {
    timeZone: MADRID,
    weekday: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => (parts.find((p) => p.type === type)?.value ?? "").replace(".", "");
  const time = `${get("hour")}:${get("minute")}`;
  return madridDay(d) === madridDay(now) ? `Calculada hoy · ${time}` : `Calculada el ${get("weekday")} ${get("day")} · ${time}`;
}

/**
 * [pro] What of the preview may cross to the browser: the same trim as the
 * frozen model (frozenModelForClient). With the switch on, no exact figure,
 * no factors and no method travel in the RSC payload.
 */
export function previewForClient(
  preview: FightPreview,
  enabled: boolean = PRO_GATE_ENABLED,
  now: Date = new Date(),
): ClientPreview {
  return {
    model: frozenModelForClient(preview.model, enabled),
    label: formatPreviewLabel(preview.computedAt, now) ?? "Calculada por el modelo",
  };
}

/**
 * Whether the fight page asks for this morning's preview: an upcoming bout
 * with its model block and both corners, nothing frozen, and the frozen read
 * having WORKED. Review of 8-dic: when the read of fight_forecasts fails it is
 * unknown whether a frozen forecast exists (a Saturday it does), so the
 * provisional one must not be drawn as if it were the forecast in force.
 */
export function shouldAskPreview({
  showComparison,
  forecastRead,
  frozenModel,
  redId,
  blueId,
}: {
  showComparison: boolean;
  forecastRead: boolean;
  frozenModel: FrozenModel | null | undefined;
  redId: number | null;
  blueId: number | null;
}): boolean {
  return showComparison && forecastRead && frozenModel == null && redId != null && blueId != null;
}
