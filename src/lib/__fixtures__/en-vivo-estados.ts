import velada1100 from "@/lib/__fixtures__/velada-1100.json";
import { groupBoutsBySegment } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import type { EnVivoFixtureState, LiveSnapshot } from "@/lib/live-snapshot";
import type { LiveExtras } from "@/lib/live-view-types";
import type { WinnerBody } from "@/lib/queries/event-form";
import { replayVelada, type VeladaGuardada } from "@/lib/replay-velada";
import type { EventDetail, LastEventResults, NextEventHero } from "@/lib/types";

// The /en-vivo states with canned data (EN_VIVO_FIXTURE=1 + the
// `en_vivo_fixture` cookie, see lib/live-snapshot.ts).
//
// ONE source for the seven states (T6b, amendment 1): replayVelada over the
// frozen 1100 (UFC Fight Night: Prochazka vs. Stirling, 21-nov-2026, exported
// read-only by scripts/export-velada.mjs). Each state is an instant of that
// night; the whole event is moved in time so that the instant is `now`, so
// the phase and the «N s ago» are the same whatever day the test runs. Then
// combate → sellando → resultado → entre share the event, the focus fight and
// the video (liveVideoId is written by hand in the JSON: no YouTube detection
// in canned mode), which is what the turnero e2e needs (P0-3, P0-4).
//
// The focus is 18724, Aleksandre Topuria vs Santiago Luna: the last prelim,
// three rounds, won by Luna (the blue underdog) by split decision. It is
// followed by a gap of 16.5 min until ESPN's first `in` of 18721 (longer than
// D9's old 15 min, so «entre» is reached whatever RESULT_MAX_MS is). Its `post` lands at 18:02:11Z, after the main card's start
// (18:00Z): from «sellando» on, computeBoutStates DEDUCES 18721 «live» from
// the running order while ESPN has not confirmed it (critique P0-2); the page
// (buildLiveView, amendment 2) must not take that for «combate».

const V = velada1100 as unknown as VeladaGuardada;

export const EN_VIVO_FIXTURE_FOCUS = 18724;

const SECOND = 1_000;
const MINUTE = 60 * SECOND;

// Instants of the 1100 (UTC). The samples are the real ones, so every
// instant is written against a sample of the JSON.
const SAMPLE_18724_R2_159 = "2026-11-21 17:52:03.835073+00"; // 16th sample: round 2, 1:59
const POST_18724 = "2026-11-21 18:02:11.788341+00"; // ESPN's first `post` of the focus
const END_R2_18724 = "2026-11-21 17:53:38.285291+00"; // «End R2», clock «-»: the break
const END_R3_18724 = "2026-11-21 18:00:00.18142+00"; // «End R3» of 3, clock «-»: the judges
const POST_18718 = "2026-11-21 20:50:43.66977+00"; // the main event's first `post`

function ms(pgText: string): number {
  const date = parseEventTimestamp(pgText);
  if (!date) {
    throw new Error(`bad timestamp in en-vivo-estados: ${pgText}`);
  }
  return date.getTime();
}

const INSTANTS: Record<EnVivoFixtureState, number> = {
  // Two hours before the prelims (15:00Z): the pre phase, no results yet.
  previa: ms("2026-11-21 13:00:00+00"),
  // Round 2 of the focus, its last sample 10 s old; the main card 8 min away.
  combate: ms(SAMPLE_18724_R2_159) + 10 * SECOND,
  // ESPN closed it 30 s ago; the result lands in `fights` at +90 s.
  sellando: ms(POST_18724) + 30 * SECOND,
  // [b-jueces] 7-dic: «End R3» of 3 a minute and a half ago, no Final yet: «Decisión de los jueces».
  jueces: ms(END_R3_18724) + 90 * SECOND,
  // [b-descanso] 7-dic: «End R2», 30 s into the break (round 3 starts at 17:55:14Z).
  descanso: ms(END_R2_18724) + 30 * SECOND,
  // Luna's win, 2.5 min after the end. D9b (6-dic): its «End R3» is 18:00:00Z, so
  // the result lasts until max(18:05:00, post + 3 min = 18:05:11.8): +3 min was the edge.
  resultado: ms(POST_18724) + 2 * MINUTE + 30 * SECOND,
  // 15.5 min after the end (> RESULT_MAX_MS) and ~1 min before 18721's first `in`.
  entre: ms(POST_18724) + 15 * MINUTE + 30 * SECOND,
  // The main event decided 5 min ago (reveal at +90 s).
  terminado: ms(POST_18718) + 5 * MINUTE,
  // Past getLiveEventCandidate's window (start + 10 h): no event at all.
  sin: ms("2026-11-21 18:00:00+00") + 11 * 60 * MINUTE,
};

/** The instant of the 1100 each canned state plays (for tests that replay it). */
export function enVivoFixtureInstant(state: EnVivoFixtureState): Date {
  return new Date(INSTANTS[state]);
}

// timestamptz::text, the way Postgres hands it over («2026-12-01 20:00:00.123+00»).
function pgTimestamp(date: Date): string {
  return date.toISOString().replace("T", " ").replace(/Z$/, "+00");
}

function shiftText(value: string | null, deltaMs: number): string | null {
  const date = parseEventTimestamp(value);
  return date ? pgTimestamp(new Date(date.getTime() + deltaMs)) : value;
}

const DAY = 24 * 60 * MINUTE;

function utcDay(ms: number): number {
  return Math.floor(ms / DAY);
}

// eventDate is a calendar day, not an instant: it moves by the whole UTC days
// the event's first timestamp moved, so it stays that timestamp's day. Adding
// the raw delta (hours included) to its midnight gave the day before.
function shiftDate(value: string, anchor: string | null, deltaMs: number): string {
  const from = parseEventTimestamp(anchor);
  const midnight = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  if (!from || Number.isNaN(midnight)) {
    return value;
  }
  const days = utcDay(from.getTime() + deltaMs) - utcDay(from.getTime());
  return new Date(midnight + days * DAY).toISOString().slice(0, 10);
}

// The same night, every timestamp moved by `deltaMs`. Never mutates V.
function shiftVelada(v: VeladaGuardada, deltaMs: number): VeladaGuardada {
  const anchor = v.event.startTime ?? v.event.prelimsTime ?? v.event.earlyPrelimsTime;
  const event: EventDetail = {
    ...v.event,
    eventDate: v.event.eventDate ? shiftDate(v.event.eventDate, anchor, deltaMs) : v.event.eventDate,
    startTime: shiftText(v.event.startTime, deltaMs),
    prelimsTime: shiftText(v.event.prelimsTime, deltaMs),
    earlyPrelimsTime: shiftText(v.event.earlyPrelimsTime, deltaMs),
  };
  return {
    ...v,
    cutAt: shiftText(v.cutAt, deltaMs),
    event,
    samples: v.samples.map((row) => ({
      ...row,
      sampled_at: shiftText(row.sampled_at, deltaMs) ?? row.sampled_at,
    })),
  };
}

// The focus scheduled at `rounds` (the cookie en_vivo_fixture_asaltos=5,
// lib/live-snapshot.ts): the same night, only that bout's scheduledRounds.
function withFocusRounds(v: VeladaGuardada, rounds: number): VeladaGuardada {
  return {
    ...v,
    event: {
      ...v.event,
      bouts: v.event.bouts.map((bout) =>
        bout.fightId === EN_VIVO_FIXTURE_FOCUS ? { ...bout, scheduledRounds: rounds } : bout,
      ),
    },
  };
}

// Odds on the focus only (the cookie en_vivo_fixture_cuotas=foco): the night's
// first result with odds is the focus's, so the side's «✓ Favorito X de N» is
// absent in combate and sellando and appears in resultado (P0-4).
function withOnlyFocusOdds(v: VeladaGuardada): VeladaGuardada {
  return {
    ...v,
    event: {
      ...v.event,
      bouts: v.event.bouts.map((bout) =>
        bout.fightId === EN_VIVO_FIXTURE_FOCUS ? bout : { ...bout, oddsRed: null, oddsBlue: null },
      ),
    },
  };
}

export function enVivoFixtureSnapshot(
  state: EnVivoFixtureState,
  now: Date,
  { focusRounds = null, onlyFocusOdds = false }: { focusRounds?: number | null; onlyFocusOdds?: boolean } = {},
): LiveSnapshot {
  const shifted = shiftVelada(V, now.getTime() - INSTANTS[state]);
  const rounded = focusRounds != null ? withFocusRounds(shifted, focusRounds) : shifted;
  const velada = onlyFocusOdds ? withOnlyFocusOdds(rounded) : rounded;
  return { ...replayVelada(velada, now), fixture: state };
}

// ── Canned extras (loadLiveExtras in canned mode) ───────────────────────────
// No photo URLs: FighterFullBody draws its silhouette, and the e2e never
// reaches an image server.
const NO_BODY: WinnerBody = {
  fullBodyUrl: null,
  standingBodyUrl: null,
  standingBodyUrlL: null,
  standingBodyUrlR: null,
};

// «Sin velada»: the next event is the same 1100 placed four days ahead (its
// main event, pre-fight), and the last one is the 1100 as it ended (its main
// card with the results). Canned, like everything here.
function nextHero(now: Date): NextEventHero {
  const ahead = shiftVelada(V, now.getTime() + 4 * 24 * 60 * MINUTE - ms(V.event.startTime as string));
  const main = V.event.bouts.find((bout) => bout.boutOrder === 1) ?? null;
  const corner = (fighter: NonNullable<typeof main>["red"]) => ({
    ...fighter,
    fullBodyUrl: null,
    standingBodyUrl: null,
    standingBodyUrlL: null,
    standingBodyUrlR: null,
  });
  return {
    id: V.event.id,
    name: V.event.name,
    eventDate: ahead.event.eventDate,
    startTime: ahead.event.startTime,
    prelimsTime: ahead.event.prelimsTime,
    earlyPrelimsTime: ahead.event.earlyPrelimsTime,
    location: V.event.location,
    imageUrl: null,
    broadcast: V.event.broadcast,
    liveVideoId: V.event.liveVideoId,
    liveVideoTitle: V.event.liveVideoTitle,
    mainEvent: main
      ? { fightId: main.fightId, weightClass: main.weightClass, red: corner(main.red), blue: corner(main.blue) }
      : null,
  };
}

function lastEvent(): LastEventResults {
  return {
    id: V.event.id,
    name: V.event.name,
    eventDate: V.event.eventDate,
    location: V.event.location,
    bouts: V.event.bouts.filter((bout) => bout.cardSegment === "main"),
    // The whole card by section, as getLastEventResults builds it (D1, portada-res).
    sections: groupBoutsBySegment(V.event.bouts),
    modelForecastKept: false,
  };
}

export function enVivoFixtureExtras(
  state: EnVivoFixtureState,
  hasFocus: boolean,
  now: Date,
): LiveExtras {
  const idle = state === "sin";
  return {
    bodies: hasFocus ? { red: NO_BODY, blue: NO_BODY } : null,
    nextHero: idle ? nextHero(now) : null,
    lastEvent: idle ? lastEvent() : null,
    // The 1100's main event has a winner: his figure is drawn from his headshot (no base, no network).
    lastWinnerBody: idle ? NO_BODY : null,
  };
}
