import { parseEventTimestamp } from "@/lib/event-time";
import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import { resolveLivePhase } from "@/lib/live-event";
import type { LiveSnapshot } from "@/lib/live-snapshot";
import { mapLiveFightStatsRow, type LiveFightStats } from "@/lib/live-stats";
import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventBout, EventBoutFighter, EventDetail, EventWeighIn } from "@/lib/types";

// One clock engine for /en-vivo (tanda T6b, B1; P0-5 of the critique): a past
// event frozen by scripts/export-velada.mjs (src/lib/__fixtures__/velada-*.json)
// turned into the LiveSnapshot the page would have read at instant `t`. The
// canned states (B2) and the replay test (B13) both come from here, so there
// is a single copy of «samples ≤ t, winner at +90 s».
//
// It mirrors loadLiveSnapshot (lib/live-snapshot.ts) rule by rule:
// - candidate: the getLiveEventCandidate window (start, or the day after the
//   event date, later than t − 10 h), with the event not 'completed' yet;
// - live rows and sample series only in the 'live' phase;
// - the live row is the last sample ≤ t, through the production mapper, and
//   only if fresh (isFreshLiveRow, the SQL guard of the two live queries);
// - `fights` gets winner/method/round/time RESULT_REVEAL_MS after ESPN's first
//   `post` (live-results lands a little after ESPN closes the fight); until
//   then both corners carry their pre-fight record (the frozen records are
//   the export's, with this event already counted);
// - bonuses (isFotn / isPotn) only from the main event's reveal on.
//
// Pure and imported by nobody on the client: it never touches the base and
// never mutates the frozen data.

// When the result shows up in `fights`, after ESPN's first `post` sample.
export const RESULT_REVEAL_MS = 90_000;

// The freshness guard of live_fight_stats (hallazgo 7c): an 'in' row older
// than this is not «live» any more ('post' rows always count). Production
// writes it in SQL, in getLiveFightStats (lib/queries/live.ts) and its strict
// copy (lib/live-snapshot.ts): `state = 'post' OR updated_at > now() -
// interval '30 minutes'`, still hand-written there (amendment 8 asks for one
// shared pure helper; moving it is for whoever owns those two files). Keep
// the three in step.
export const LIVE_ROW_FRESH_MS = 30 * 60_000;

// getLiveEventCandidate keeps an event while COALESCE(start_time,
// event_date + 1 day) > now() − 10 hours.
const CANDIDATE_WINDOW_MS = 10 * 3_600_000;

// A raw row of live_fight_stat_samples, as the exporter saved it
// (getFightSampleSeries' SELECT + status_detail; sampled_at::text).
export type VeladaSampleRow = {
  fight_id: number;
  state: string | null;
  status_name: string | null;
  status_detail: string | null;
  period: number | null;
  display_clock: string | null;
  stats: unknown;
  sampled_at: string;
};

export type VeladaGuardada = {
  eventId: number;
  exportedAt?: string;
  source?: string;
  // Samples after it were not exported («last `in` + 2.5 h»).
  cutAt: string | null;
  liveVideoNote?: string;
  // What the frozen data cannot reconstruct (ranks are the export day's).
  dataNote?: string;
  // getEventDetail's output (final results included), liveVideoId by hand.
  event: EventDetail;
  weighIns: EventWeighIn[];
  samples: VeladaSampleRow[];
};

export type VeladaFightMark = {
  firstSampleAt: Date | null;
  lastInAt: Date | null;
  firstPostAt: Date | null;
  // firstPostAt + RESULT_REVEAL_MS; null = the result never shows up.
  revealAt: Date | null;
};

export function isFreshLiveRow(state: "in" | "post", at: Date | null, now: Date): boolean {
  if (state === "post") {
    return true;
  }
  return at != null && now.getTime() - at.getTime() < LIVE_ROW_FRESH_MS;
}

function sampleTime(row: VeladaSampleRow): number {
  return parseEventTimestamp(row.sampled_at)?.getTime() ?? Number.NaN;
}

// What replayVelada needs from the frozen samples, whatever `t` is: each
// row's instant and its timeline mapping, plus the marks. The replay tests
// walk a whole night in 20 s steps (~1,460 instants on the 1100) and redoing
// this on every instant made them take >5 s on the CI runner (n-15). Cached
// per velada object: the frozen data is never mutated (replayVelada is pure),
// and a test that builds another velada ({ ...V, samples }) gets its own entry.
type PreparedSample = {
  row: VeladaSampleRow;
  ms: number;
  timeline: FightTimelineSample | null;
};

type PreparedVelada = {
  marks: Map<number, VeladaFightMark>;
  samples: PreparedSample[];
};

const preparedVeladas = new WeakMap<VeladaGuardada, PreparedVelada>();

function prepareVelada(v: VeladaGuardada): PreparedVelada {
  const cached = preparedVeladas.get(v);
  if (cached) {
    return cached;
  }
  const prepared: PreparedVelada = {
    marks: veladaFightMarks(v),
    samples: v.samples.map((row) => ({ row, ms: sampleTime(row), timeline: mapFightTimelineSample(row) })),
  };
  preparedVeladas.set(v, prepared);
  return prepared;
}

// The instants that matter for each fight, for choosing the `t` of a state.
export function veladaFightMarks(v: VeladaGuardada): Map<number, VeladaFightMark> {
  const marks = new Map<number, VeladaFightMark>();
  for (const bout of v.event.bouts) {
    marks.set(bout.fightId, { firstSampleAt: null, lastInAt: null, firstPostAt: null, revealAt: null });
  }
  for (const row of v.samples) {
    const ms = sampleTime(row);
    if (Number.isNaN(ms)) {
      continue;
    }
    const mark = marks.get(row.fight_id) ?? {
      firstSampleAt: null,
      lastInAt: null,
      firstPostAt: null,
      revealAt: null,
    };
    if (mark.firstSampleAt == null || ms < mark.firstSampleAt.getTime()) {
      mark.firstSampleAt = new Date(ms);
    }
    if (row.state === "in" && (mark.lastInAt == null || ms > mark.lastInAt.getTime())) {
      mark.lastInAt = new Date(ms);
    }
    if (row.state === "post" && (mark.firstPostAt == null || ms < mark.firstPostAt.getTime())) {
      mark.firstPostAt = new Date(ms);
      mark.revealAt = new Date(ms + RESULT_REVEAL_MS);
    }
    marks.set(row.fight_id, mark);
  }
  return marks;
}

// The fighter as the bout's corner showed him at `t`: the fixture's records
// are the export's, so they already count this bout; until its result shows
// up, the winner walks in with one win less, the loser with one loss less
// (a draw: one draw less each; a no contest changed nothing). And no
// «Actuación de la noche» before the bonuses are out.
function fighterAt(
  fighter: EventBoutFighter,
  bout: EventBout,
  revealed: boolean,
  bonusesOut: boolean,
): EventBoutFighter {
  let copy: EventBoutFighter = fighter;
  if (!revealed) {
    const isDraw = bout.winnerId == null && /\bdraw\b/i.test(bout.method ?? "");
    if (bout.winnerId != null && bout.winnerId === fighter.id) {
      copy = { ...copy, wins: Math.max(0, copy.wins - 1) };
    } else if (bout.winnerId != null) {
      copy = { ...copy, losses: Math.max(0, copy.losses - 1) };
    } else if (isDraw) {
      copy = { ...copy, draws: Math.max(0, copy.draws - 1) };
    }
  }
  if (!bonusesOut && fighter.isPotn !== undefined) {
    copy = { ...copy };
    delete copy.isPotn;
  }
  return copy;
}

// What `fights` said at `t`: no result before its reveal, pre-fight records,
// and no bonus at all until the main event's reveal (the UFC announces them
// when the event is over; production never shows them during a live event).
function boutAt(bout: EventBout, mark: VeladaFightMark | undefined, t: Date, bonusesOut: boolean): EventBout {
  const revealed = mark?.revealAt != null && t.getTime() >= mark.revealAt.getTime();
  if (revealed && bonusesOut) {
    return bout;
  }
  const red = fighterAt(bout.red, bout, revealed, bonusesOut);
  const blue = fighterAt(bout.blue, bout, revealed, bonusesOut);
  const result = revealed
    ? {}
    : { winnerId: null, method: null, endRound: null, endTime: null };
  const bonus = bonusesOut ? {} : { isFotn: bout.isFotn === undefined ? undefined : false };
  return { ...bout, ...result, ...bonus, red, blue };
}

// The main event: the lowest bout_order (as MAIN_EVENT_FINISHED_SQL).
function mainEventOf(bouts: EventBout[]): EventBout | null {
  let main: EventBout | null = null;
  for (const bout of bouts) {
    if (bout.boutOrder != null && (main == null || bout.boutOrder < (main.boutOrder as number))) {
      main = bout;
    }
  }
  return main;
}

// Bonuses are out once the main event's result is (never, if it has none).
function bonusesOutAt(v: VeladaGuardada, marks: Map<number, VeladaFightMark>, t: Date): boolean {
  const main = mainEventOf(v.event.bouts);
  const revealAt = main ? marks.get(main.fightId)?.revealAt : null;
  return revealAt != null && t.getTime() >= revealAt.getTime();
}

// MAIN_EVENT_FINISHED_SQL (lib/queries/events.ts): the main event (lowest
// bout_order) has winner or method, or a 'post' live row.
function mainEventFinished(bouts: EventBout[], postIds: ReadonlySet<number>): boolean {
  const main = mainEventOf(bouts);
  if (main == null) {
    return false;
  }
  return main.winnerId != null || main.method != null || postIds.has(main.fightId);
}

function inCandidateWindow(event: EventDetail, t: Date): boolean {
  const start = parseEventTimestamp(event.startTime);
  const anchor =
    start ??
    (event.eventDate ? new Date(Date.parse(`${event.eventDate.slice(0, 10)}T00:00:00Z`) + 86_400_000) : null);
  return anchor != null && anchor.getTime() > t.getTime() - CANDIDATE_WINDOW_MS;
}

export function replayVelada(v: VeladaGuardada, t: Date): LiveSnapshot {
  const empty: LiveSnapshot = {
    fixture: null,
    now: t,
    candidate: null,
    phase: "none",
    event: null,
    weighIns: [],
    liveStats: new Map(),
    sampleSeries: new Map(),
  };
  if (!inCandidateWindow(v.event, t)) {
    return empty;
  }

  const tMs = t.getTime();
  const prepared = prepareVelada(v);
  const marks = prepared.marks;
  const bonusesOut = bonusesOutAt(v, marks, t);
  const bouts = v.event.bouts.map((bout) => boutAt(bout, marks.get(bout.fightId), t, bonusesOut));
  const fightIds = new Set(bouts.map((bout) => bout.fightId));

  // Samples ≤ t, in export order (fight, sampled_at, id), as the queries.
  const sampleSeries = new Map<number, FightTimelineSample[]>();
  const lastRow = new Map<number, VeladaSampleRow>();
  for (const { row, ms, timeline } of prepared.samples) {
    if (!fightIds.has(row.fight_id) || !(ms <= tMs)) {
      continue;
    }
    lastRow.set(row.fight_id, row);
    if (timeline) {
      const series = sampleSeries.get(row.fight_id) ?? [];
      series.push(timeline);
      sampleSeries.set(row.fight_id, series);
    }
  }

  // live_fight_stats holds the latest pass of each fight. Its updated_at is
  // NOT recoverable from the samples: the writer (mma-ingesta
  // repositories/live_stats.py) sets updated_at = NOW() on EVERY pass but
  // only stores a sample when something changed. So the last sample's
  // sampled_at is a LOWER BOUND of production's updated_at, and the replay
  // can drop as stale an 'in' row production would still show (never the
  // reverse). Harmless on the 1100: its longest gap between 'in' samples is
  // 2.6 min, far under LIVE_ROW_FRESH_MS.
  const allRows = new Map<number, LiveFightStats>();
  for (const [fightId, row] of lastRow) {
    const mapped = mapLiveFightStatsRow({ ...row, updated_at: row.sampled_at });
    if (mapped) {
      allRows.set(fightId, mapped);
    }
  }
  const postIds = new Set(
    [...allRows.values()].filter((row) => row.state === "post").map((row) => row.fightId),
  );

  const event: EventDetail = { ...v.event, status: "upcoming", bouts };
  const candidate: LiveEventCandidate = {
    id: event.id,
    name: event.name,
    eventDate: event.eventDate,
    startTime: event.startTime,
    prelimsTime: event.prelimsTime,
    earlyPrelimsTime: event.earlyPrelimsTime,
    location: event.location,
    broadcast: event.broadcast,
    mainEventFinished: mainEventFinished(bouts, postIds),
  };
  const phase = resolveLivePhase(candidate, t);
  const base = { ...empty, candidate, phase, event, weighIns: v.weighIns };
  if (phase !== "live") {
    return base;
  }

  const liveStats = new Map<number, LiveFightStats>();
  for (const [fightId, row] of allRows) {
    if (isFreshLiveRow(row.state, parseEventTimestamp(row.updatedAt), t)) {
      liveStats.set(fightId, row);
    }
  }
  return { ...base, liveStats, sampleSeries };
}
