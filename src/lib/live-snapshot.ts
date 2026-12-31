import { cookies } from "next/headers";

import { sql } from "@/lib/db";
import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import { resolveLivePhase, type LivePhase } from "@/lib/live-event";
import { mapLiveFightStatsRow, type LiveFightStats } from "@/lib/live-stats";
import { getEventDetail, getEventWeighIns } from "@/lib/queries/events";
import { getLiveEventCandidate, type LiveEventCandidate } from "@/lib/queries/live";
import { sharedRead } from "@/lib/shared-read";
import type { EventDetail, EventWeighIn } from "@/lib/types";
import type { UfcShortsList } from "@/lib/ufc-shorts";
import type { EventVideo } from "@/lib/ufc-tv";

// Everything /en-vivo reads, in one place (tanda 6, F1). page.tsx paints it;
// the refresh Server Action (app/en-vivo/actions.ts) runs it in STRICT mode
// first and only refreshes the page when it comes out clean (s3).
//
// 🪤 The 60 s cache of getEventDetail is NOT wrapped nor bypassed here: it is
// called exactly as page.tsx called it. During the event it is where every
// result shows up (docs/CLAUDE.md §6).

// ── Canned mode (e2e / rehearsal) ───────────────────────────────────────────
// EN_VIVO_FIXTURE=1 switches the mode on; the `en_vivo_fixture` cookie picks
// the state per request (Playwright sets it with context.addCookies, and it
// travels in the Server Action's POST too). Ignored when VERCEL_ENV is
// 'production': production never paints a canned page.
export const EN_VIVO_FIXTURE_COOKIE = "en_vivo_fixture";
export const EN_VIVO_FIXTURE_STATES = [
  "combate",
  "previa",
  "sin",
  "sellando",
  "resultado",
  "entre",
  "terminado",
  // [b-jueces] / [b-descanso] 7-dic: two more instants of the same night (the page
  // states are still seven: «jueces» is a «sellando», «descanso» a «combate»).
  "jueces",
  "descanso",
  // [n-20] 13-dic: the judges' cards on the night («resultado» and «terminado»
  // with them) and the fight stopped by a foul, with its reason and without.
  "tarjetas",
  "tarjetas-final",
  "parado",
  "parado-sin-motivo",
  // [n-20] ESPN's clock still for over 90 s and no pause marked (22271).
  "reloj-quieto",
  // [d-20] «La sala» on its Thursday: no event, the next one two days ahead
  // («semana»: the week, the schedule, the preview). «sin» is its Tuesday («revive»).
  "sin-semana",
  // [d-20] «La sala» on its Friday: the next event ONE day ahead («Pesaje y pronóstico»):
  // the weigh-in first, every fight frozen as cards, the porra, «Listo» and the .ics.
  "sin-viernes",
] as const;
export type EnVivoFixtureState = (typeof EN_VIVO_FIXTURE_STATES)[number];

function fixtureModeOn(env: Record<string, string | undefined>): boolean {
  return env.EN_VIVO_FIXTURE === "1" && env.VERCEL_ENV !== "production";
}

export function readEnVivoFixture(
  env: Record<string, string | undefined>,
  cookieValue: string | undefined,
): EnVivoFixtureState | null {
  if (!fixtureModeOn(env)) {
    return null;
  }
  return EN_VIVO_FIXTURE_STATES.find((state) => state === cookieValue) ?? null;
}

// The second canned cookie, P0-4 with five rounds: `en_vivo_fixture_asaltos=5`
// schedules the focus (18724) at five rounds, as a co-main title fight, so the
// e2e turnero can check the player with the widest state line (5 rounds and
// «R3 · 5:00») and still go combate → sellando → resultado with the player on.
// Same guard as the state cookie: only with the canned mode on.
export const EN_VIVO_FIXTURE_ROUNDS_COOKIE = "en_vivo_fixture_asaltos";

export function readEnVivoFixtureRounds(
  env: Record<string, string | undefined>,
  cookieValue: string | undefined,
): 5 | null {
  return fixtureModeOn(env) && cookieValue === "5" ? 5 : null;
}

// The third canned cookie, P0-4 with the night's first result:
// `en_vivo_fixture_cuotas=foco` leaves odds on the focus only, so «✓ Favorito
// X de N» (favoriteTally) is null in combate and sellando and first appears in
// resultado, as it does with the first fight of a real night.
export const EN_VIVO_FIXTURE_ODDS_COOKIE = "en_vivo_fixture_cuotas";

export function readEnVivoFixtureOdds(
  env: Record<string, string | undefined>,
  cookieValue: string | undefined,
): "foco" | null {
  return fixtureModeOn(env) && cookieValue === "foco" ? "foco" : null;
}

// The fourth canned cookie, d-16: `en_vivo_fixture_senal=directo` serves the
// canned broadcast as «En directo» (state 'live'). The canned video is written
// by hand, and a hand-written video is never 'live' (manualBroadcastState), so
// without this no e2e could see the phone layout of a real live broadcast: the
// player right under the duel. Same guard as the others: never in production.
export const EN_VIVO_FIXTURE_SIGNAL_COOKIE = "en_vivo_fixture_senal";

export function readEnVivoFixtureSignal(
  env: Record<string, string | undefined>,
  cookieValue: string | undefined,
): "directo" | null {
  return fixtureModeOn(env) && cookieValue === "directo" ? "directo" : null;
}

// Applies that cookie to the resolved broadcast: only a real video object turns
// 'live'; 'off', null and «no signal» come back untouched (same object).
export function withFixtureSignal(
  video: EventVideo | null | "off",
  signal: "directo" | null | undefined,
): EventVideo | null | "off" {
  if (signal !== "directo" || video == null || video === "off") return video;
  return { ...video, state: "live" };
}

// The fifth canned cookie, review of c-t6 (Codex, 9-dic):
// `en_vivo_fixture_shorts` changes the ticker's «▶ Shorts» list between two
// refreshes of the page, so an e2e can measure what the monitor does when it
// comes again: «vacia» (empty: the open monitor closes and frees the
// broadcast) and «nuevo» (a new short, fixShort-00, in FRONT of the list: the
// monitor keeps the one playing by its id). Same guard as the others.
export const EN_VIVO_FIXTURE_SHORTS_COOKIE = "en_vivo_fixture_shorts";
export type EnVivoFixtureShorts = "vacia" | "nuevo";

export function readEnVivoFixtureShorts(
  env: Record<string, string | undefined>,
  cookieValue: string | undefined,
): EnVivoFixtureShorts | null {
  if (!fixtureModeOn(env)) return null;
  return cookieValue === "vacia" || cookieValue === "nuevo" ? cookieValue : null;
}

export function withFixtureShorts(list: UfcShortsList, mode: EnVivoFixtureShorts | null): UfcShortsList {
  if (mode === "vacia") return { ...list, shorts: [] };
  if (mode === "nuevo") {
    const fresh = {
      id: "fixShort-00",
      title: "Fixture short zero: the new upload #ufc",
      seconds: 21,
      format: "9:16" as const,
      thumbnail: list.shorts[0]?.thumbnail ?? "",
    };
    return { ...list, shorts: [fresh, ...list.shorts] };
  }
  return list;
}

/**
 * /en-vivo's shorts: the list as it is, except in the canned mode, where the
 * cookie above may change it. The cookie is only read with the mode on: on
 * the real path (production included) the same list comes back, untouched.
 */
export async function enVivoShorts(list: Promise<UfcShortsList>): Promise<UfcShortsList> {
  if (!fixtureModeOn(process.env)) return list;
  const jar = await cookies();
  const mode = readEnVivoFixtureShorts(process.env, jar.get(EN_VIVO_FIXTURE_SHORTS_COOKIE)?.value);
  return withFixtureShorts(await list, mode);
}

export type LiveSnapshot = {
  // The canned state served, or null on the real path. The page marks it in
  // the DOM so an e2e can FAIL (not skip) when it hits a real server.
  fixture: EnVivoFixtureState | null;
  now: Date;
  candidate: LiveEventCandidate | null;
  phase: LivePhase;
  event: EventDetail | null;
  weighIns: EventWeighIn[];
  liveStats: Map<number, LiveFightStats>;
  sampleSeries: Map<number, FightTimelineSample[]>;
  // d-16: the canned «En directo» (only ever set on the canned path).
  fixtureSignal?: "directo" | null;
};

// ── Strict reads ────────────────────────────────────────────────────────────
// Same SQL as getLiveFightStats / getFightSampleSeries (lib/queries/live.ts),
// but THROWING. Those two degrade to an empty map on purpose (a failure must
// not send the page to error.tsx), which is right for painting and wrong for
// deciding whether to refresh: with an empty map the «En curso» row goes back
// to «Por empezar», «Sellando» disappears and the film is wiped. Keep both
// copies in step if one changes.

type LiveFightStatsRow = {
  fight_id: number;
  state: string | null;
  status_name: string | null;
  status_detail: string | null;
  period: number | null;
  display_clock: string | null;
  stats: unknown;
  updated_at: string | null;
};

async function getLiveFightStatsStrict(fightIds: number[]): Promise<Map<number, LiveFightStats>> {
  const map = new Map<number, LiveFightStats>();
  if (fightIds.length === 0) {
    return map;
  }
  const rows = await sql<LiveFightStatsRow>(
    `SELECT fight_id, state, status_name, status_detail, period,
            display_clock, stats, updated_at::text AS updated_at
     FROM live_fight_stats
     WHERE fight_id = ANY($1)
       AND (state = 'post' OR updated_at > now() - interval '30 minutes')`,
    [fightIds],
  );
  for (const row of rows) {
    const mapped = mapLiveFightStatsRow(row);
    if (mapped) {
      map.set(mapped.fightId, mapped);
    }
  }
  return map;
}

type FightSampleRow = {
  fight_id: number;
  state: string | null;
  status_name: string | null;
  period: number | null;
  display_clock: string | null;
  stats: unknown;
  sampled_at: string | null;
};

async function getFightSampleSeriesStrict(
  fightIds: number[],
): Promise<Map<number, FightTimelineSample[]>> {
  const map = new Map<number, FightTimelineSample[]>();
  if (fightIds.length === 0) {
    return map;
  }
  const rows = await sql<FightSampleRow>(
    `SELECT fight_id, state, status_name, period, display_clock, stats,
            sampled_at::text AS sampled_at
     FROM live_fight_stat_samples
     WHERE fight_id = ANY($1)
     ORDER BY fight_id ASC, sampled_at ASC, id ASC`,
    [fightIds],
  );
  for (const row of rows) {
    const mapped = mapFightTimelineSample(row);
    if (!mapped) {
      continue;
    }
    const series = map.get(row.fight_id) ?? [];
    series.push(mapped);
    map.set(row.fight_id, series);
  }
  return map;
}

// ── Shared reads [seg-5] ────────────────────────────────────────────────────
// Everybody watching asks for the same rows, and each refresh loads them twice
// (the action's check and the page it paints): one read serves them all for a
// few seconds. ESPN is 1-2 min behind the TV and the loop writes every ~20 s:
// 5 s more are not seen.
//
// ONLY the throwing reads are shared, and painting degrades OUTSIDE: were the
// empty map of a failure kept, everybody would see the night wiped for 5 s.
// 🪤 getEventDetail is not here: its own 60 s cache is not touched.
export const SHARED_READ_MS = 5_000;

const probe = sharedRead(SHARED_READ_MS, () => sql("SELECT 1"));
const sharedWeighIns = sharedRead(SHARED_READ_MS, (eventId: number) => getEventWeighIns(eventId));
const sharedStats = sharedRead(SHARED_READ_MS, getLiveFightStatsStrict);
const sharedSamples = sharedRead(SHARED_READ_MS, getFightSampleSeriesStrict);

/** Strict, the failure goes up; painting, it degrades to `empty`. */
function orEmpty<T>(strict: boolean, label: string, read: Promise<T>, empty: T): Promise<T> {
  if (strict) return read;
  return read.catch((error: unknown) => {
    console.error(`${label} degraded to empty on /en-vivo:`, error);
    return empty;
  });
}

/** The canned snapshot the request's cookies ask for, or null (always null in production). */
export async function cannedLiveSnapshot(now: Date): Promise<LiveSnapshot | null> {
  // The cookie is only read with the mode on: on the real path (production
  // included) this costs nothing and changes nothing.
  if (!fixtureModeOn(process.env)) return null;
  const jar = await cookies();
  const fixture = readEnVivoFixture(process.env, jar.get(EN_VIVO_FIXTURE_COOKIE)?.value);
  if (!fixture) return null;
  const { enVivoFixtureSnapshot } = await import("@/lib/__fixtures__/en-vivo-estados");
  const rounds = readEnVivoFixtureRounds(process.env, jar.get(EN_VIVO_FIXTURE_ROUNDS_COOKIE)?.value);
  const odds = readEnVivoFixtureOdds(process.env, jar.get(EN_VIVO_FIXTURE_ODDS_COOKIE)?.value);
  const signal = readEnVivoFixtureSignal(process.env, jar.get(EN_VIVO_FIXTURE_SIGNAL_COOKIE)?.value);
  return {
    ...enVivoFixtureSnapshot(fixture, now, { focusRounds: rounds, onlyFocusOdds: odds === "foco" }),
    fixtureSignal: signal,
  };
}

export async function loadLiveSnapshot(
  now: Date = new Date(),
  options: { strict?: boolean } = {},
): Promise<LiveSnapshot> {
  return (await cannedLiveSnapshot(now)) ?? readLiveSnapshot(now, options);
}

/**
 * The real reads, without looking at the request (no cookies). [n-18] The home's ticker calls it
 * on its own from inside its cache, where a request's cookies cannot be read (lib/home-night-ticker.ts).
 */
export async function readLiveSnapshot(
  now: Date,
  { strict = false }: { strict?: boolean } = {},
): Promise<LiveSnapshot> {
  if (strict) {
    // A cheap probe: with no candidate (or a cached one) nothing below
    // touches the base, and «the base answers» is the least a refresh needs.
    await probe();
  }

  const candidate = await getLiveEventCandidate();
  const phase = candidate ? resolveLivePhase(candidate, now) : "none";
  // Los pesajes viajan con la ficha del evento porque el dueño los quiere
  // TAMBIÉN aquí. getEventWeighIns has no cache and no catch: before s3 a
  // failing weigh-in sent the whole page to error.tsx and unmounted the video
  // (path B). Painting, it degrades to []; strict, it counts as a failure.
  const [event, weighIns] = candidate
    ? await Promise.all([
        getEventDetail(candidate.id),
        orEmpty(strict, "getEventWeighIns", sharedWeighIns(candidate.id), [] as EventWeighIn[]),
      ])
    : [null, [] as EventWeighIn[]];

  // Filas vivas y series de muestras: solo en fase 'live' (en 'pre' la tabla
  // no tiene filas de este evento todavía). Se piden ANTES de decidir
  // "terminado": la señal de ESPN es la única que cierra un estelar en
  // empate/NC. Las dos consultas son independientes -> en paralelo.
  const fightIds = event?.bouts.map((bout) => bout.fightId) ?? [];
  const [liveStats, sampleSeries] =
    event && phase === "live"
      ? await Promise.all([
          orEmpty(strict, "live_fight_stats", sharedStats(fightIds), new Map<number, LiveFightStats>()),
          orEmpty(strict, "live_fight_stat_samples", sharedSamples(fightIds), new Map<number, FightTimelineSample[]>()),
        ])
      : [new Map<number, LiveFightStats>(), new Map<number, FightTimelineSample[]>()];

  return { fixture: null, now, candidate, phase, event, weighIns, liveStats, sampleSeries };
}
