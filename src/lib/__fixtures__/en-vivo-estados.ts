import samples14232 from "@/lib/__fixtures__/grip-live-14232.json";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import { resolveLivePhase } from "@/lib/live-event";
import type { EnVivoFixtureState, LiveSnapshot } from "@/lib/live-snapshot";
import type { LiveFightStats } from "@/lib/live-stats";
import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// The /en-vivo states with canned data (EN_VIVO_FIXTURE=1 + the
// `en_vivo_fixture` cookie, see lib/live-snapshot.ts). Written by hand, in the
// SAME shape the page receives from getLiveEventCandidate / getEventDetail /
// getLiveFightStats / getFightSampleSeries (README of this folder).
//
// Fighters and fight ids are real (the ones of grip-live-*.json; 12880 only
// by surname, as the README knows them); records and odds are illustrative and
// the card is a montage: those five fights were not one event. The clock is relative
// to `now`, so the phase is the same whatever day the test runs, and the
// samples of 14232 are the real series shifted in time, not invented.

const MINUTE = 60_000;

// timestamptz::text, the way Postgres hands it over: "2026-12-01 20:00:00+00".
function pgTimestamp(date: Date): string {
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "+00");
}

function fighter(id: number, name: string, record: [number, number, number]): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: record[0],
    losses: record[1],
    draws: record[2],
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

type Result = { winnerId: number; method: string; endRound: number; endTime: string };

function bout(
  fightId: number,
  boutOrder: number,
  cardSegment: "main" | "prelims" | "early_prelims",
  weightClass: string,
  red: EventBoutFighter,
  blue: EventBoutFighter,
  odds: [number, number],
  result: Result | null,
): EventBout {
  return {
    fightId,
    weightClass,
    method: result?.method ?? null,
    endRound: result?.endRound ?? null,
    endTime: result?.endTime ?? null,
    scheduledRounds: boutOrder === 1 ? 5 : 3,
    winnerId: result?.winnerId ?? null,
    boutOrder,
    cardSegment,
    status: null,
    isTitleFight: false,
    oddsRed: odds[0],
    oddsBlue: odds[1],
    red,
    blue,
  };
}

// Real series of 14232 (Sousa vs Miranda), the first `count` samples, moved so
// that the last one was taken `agoMs` before `now`.
function shiftedSamples(count: number, now: Date, agoMs: number): FightTimelineSample[] {
  const series = (samples14232 as FightTimelineSample[]).slice(0, count);
  const lastMs = Date.parse(series[series.length - 1].sampledAt.replace(" ", "T").replace(/\+00$/, "Z"));
  const shift = now.getTime() - agoMs - lastMs;
  return series.map((sample) => ({
    ...sample,
    sampledAt: pgTimestamp(
      new Date(Date.parse(sample.sampledAt.replace(" ", "T").replace(/\+00$/, "Z")) + shift),
    ),
  }));
}

function statsFrom(fightId: number, sample: FightTimelineSample): LiveFightStats {
  return {
    fightId,
    state: sample.state,
    statusName: sample.statusName,
    statusDetail: null,
    period: sample.period,
    displayClock: sample.displayClock,
    updatedAt: sample.sampledAt,
    byFighter: sample.byFighter,
  };
}

function card(): EventBout[] {
  return [
    bout(12875, 1, "main", "Light Heavyweight",
      fighter(6343, "Aleksandar Rakic", [14, 4, 0]), fighter(7053, "Marcin Tybura", [25, 9, 0]),
      [1.65, 2.3], null),
    bout(12880, 2, "main", "Featherweight",
      fighter(7184, "Buzukja", [12, 3, 1]), fighter(6243, "Grad", [19, 5, 0]),
      [2.1, 1.75], null),
    bout(14232, 3, "prelims", "Lightweight",
      fighter(7245, "Manoel Sousa", [13, 2, 0]), fighter(9109, "Richie Miranda", [11, 3, 0]),
      [1.91, 1.91], null),
    bout(14022, 4, "prelims", "Welterweight",
      fighter(6455, "Trey Gibson", [9, 1, 0]), fighter(9099, "Jaleel Hussein", [8, 2, 0]),
      [2.4, 1.6], { winnerId: 9099, method: "KO/TKO", endRound: 3, endTime: "1:51" }),
    bout(12872, 5, "early_prelims", "Bantamweight",
      fighter(6254, "Tagir Aliev", [17, 2, 0]), fighter(6958, "Joe Davis", [10, 4, 0]),
      [1.5, 2.6], { winnerId: 6254, method: "Decision - Unanimous", endRound: 3, endTime: "5:00" }),
  ];
}

function event(id: number, times: { early: Date; prelims: Date; main: Date }): {
  candidate: LiveEventCandidate;
  detail: EventDetail;
} {
  const name = "UFC Fight Night: Rakic vs. Tybura (datos de prueba)";
  const eventDate = times.main.toISOString().slice(0, 10);
  const candidate: LiveEventCandidate = {
    id,
    name,
    eventDate,
    startTime: pgTimestamp(times.main),
    prelimsTime: pgTimestamp(times.prelims),
    earlyPrelimsTime: pgTimestamp(times.early),
    location: "Las Vegas, Estados Unidos",
    broadcast: null,
    mainEventFinished: false,
  };
  const detail: EventDetail = {
    id,
    name,
    eventDate,
    location: candidate.location,
    status: "upcoming",
    startTime: candidate.startTime,
    imageUrl: null,
    faceoffVideoId: null,
    faceoffVideoTitle: null,
    // A real id of UFC TV's canned loop (lib/ufc-tv.ts, FIXTURE_LOOP). Written
    // "by hand", so there is no YouTube detection; the e2e stubs the embed.
    liveVideoId: "4jCfhpKS4Wg",
    liveVideoTitle: "UFC Fight Night | Preliminares en directo (datos de prueba)",
    weighinVideoId: null,
    weighinVideoTitle: null,
    pressVideoId: null,
    pressVideoTitle: null,
    broadcast: null,
    ticketUrl: null,
    tagline: null,
    headliner: "Rakic vs. Tybura",
    source: null,
    sourceId: null,
    earlyPrelimsTime: candidate.earlyPrelimsTime,
    prelimsTime: candidate.prelimsTime,
    bouts: card(),
    cancelledBouts: [],
  };
  return { candidate, detail };
}

const FIXTURE_EVENT_ID = 990001;

export function enVivoFixtureSnapshot(state: EnVivoFixtureState, now: Date): LiveSnapshot {
  const empty: LiveSnapshot = {
    fixture: state,
    now,
    candidate: null,
    phase: "none",
    event: null,
    weighIns: [],
    liveStats: new Map(),
    sampleSeries: new Map(),
  };
  if (state === "sin") {
    return empty;
  }

  if (state === "previa") {
    const { candidate, detail } = event(FIXTURE_EVENT_ID, {
      early: new Date(now.getTime() + 3 * 60 * MINUTE),
      prelims: new Date(now.getTime() + 4 * 60 * MINUTE),
      main: new Date(now.getTime() + 6 * 60 * MINUTE),
    });
    detail.bouts = detail.bouts.map((one) => ({
      ...one,
      winnerId: null,
      method: null,
      endRound: null,
      endTime: null,
    }));
    return { ...empty, candidate, phase: resolveLivePhase(candidate, now), event: detail };
  }

  // combate / sellando: early prelims done, the prelims on the air (14232),
  // the main card an hour away.
  const { candidate, detail } = event(FIXTURE_EVENT_ID, {
    early: new Date(now.getTime() - 2 * 60 * MINUTE),
    prelims: new Date(now.getTime() - 60 * MINUTE),
    main: new Date(now.getTime() + 60 * MINUTE),
  });
  const base = { ...empty, candidate, phase: resolveLivePhase(candidate, now), event: detail };

  if (state === "combate") {
    // Sample 20: round 2, 1:02 left, Sousa with a knockdown.
    const series = shiftedSamples(21, now, 10_000);
    return {
      ...base,
      liveStats: new Map([[14232, statsFrom(14232, series[series.length - 1])]]),
      sampleSeries: new Map([[14232, series]]),
    };
  }

  // sellando: ESPN's 'post' of 14232 arrived a minute ago, with no winner yet.
  const series = shiftedSamples(42, now, MINUTE);
  return {
    ...base,
    liveStats: new Map([[14232, statsFrom(14232, series[series.length - 1])]]),
    sampleSeries: new Map([[14232, series]]),
  };
}
