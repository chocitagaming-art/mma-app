import velada1100 from "@/lib/__fixtures__/velada-1100.json";
import { groupBoutsBySegment } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import type { EnVivoFixtureState, LiveSnapshot } from "@/lib/live-snapshot";
import { mainBoutOf } from "@/lib/event-card";
import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import { filmRoundStrikes, filmRoundTakedowns } from "@/lib/film-marks";
import type { EventForecasts, FrozenForecast } from "@/lib/forecasts";
import { PRE_WINDOW_MS, firstSegmentStart } from "@/lib/live-event";
import type { JudgeCards } from "@/lib/live-stats";
import type { LiveExtras, SalaExtras } from "@/lib/live-view-types";
import type { ModelForecastWhy } from "@/lib/queries/model-forecasts";
import { marketFavorite } from "@/lib/odds";
import type { FightPreview } from "@/lib/previews";
import type { CardRoundRow } from "@/lib/queries/card-round-stats";
import type { WinnerBody } from "@/lib/queries/event-form";
import { replayVelada, type VeladaGuardada } from "@/lib/replay-velada";
import type { EventBout, EventDetail, EventWeighIn, LastEventResults, NextEventHero } from "@/lib/types";
import { diasHastaLaVelada } from "@/lib/ufc-today";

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
  // [n-20] 13-dic: the same instants, with what the live loop adds (withCards, withPause).
  tarjetas: ms(POST_18724) + 2 * MINUTE + 30 * SECOND,
  "tarjetas-final": ms(POST_18718) + 5 * MINUTE,
  parado: ms(SAMPLE_18724_R2_159) + 10 * SECOND,
  "parado-sin-motivo": ms(SAMPLE_18724_R2_159) + 10 * SECOND,
  "reloj-quieto": ms(SAMPLE_18724_R2_159) + 10 * SECOND,
  // 15.5 min after the end (> RESULT_MAX_MS) and ~1 min before 18721's first `in`.
  entre: ms(POST_18724) + 15 * MINUTE + 30 * SECOND,
  // The main event decided 5 min ago (reveal at +90 s).
  terminado: ms(POST_18718) + 5 * MINUTE,
  // Past getLiveEventCandidate's window (start + 10 h): no event at all.
  sin: ms("2026-11-21 18:00:00+00") + 11 * 60 * MINUTE,
  "sin-semana": ms("2026-11-21 18:00:00+00") + 11 * 60 * MINUTE,
  "sin-viernes": ms("2026-11-21 18:00:00+00") + 11 * 60 * MINUTE,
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

// [n-20] The judges' cards of the 1100's decisions [red, blue], made up to say
// its real results. 18725 (Horiguchi) has none: a decision ESPN gave no cards for.
const CARDS: Record<number, [JudgeCards, JudgeCards]> = {
  21482: [[28, 28, 27], [29, 29, 30]],
  18723: [[28, 28, 28], [29, 29, 29]],
  18722: [[28, 27, 28], [29, 30, 29]],
  18724: [[29, 28, 28], [28, 29, 29]],
  18721: [[28, 28, 28], [29, 29, 29]],
  18720: [[30, 29, 28], [27, 28, 28]],
  18719: [[27, 28, 28], [30, 29, 29]],
};

/** The night as the live loop leaves it: every decision the bare «Decision», and the cards in the live rows. */
function withCards(s: LiveSnapshot): LiveSnapshot {
  if (!s.event) return s;
  const corners = new Map(s.event.bouts.map((b) => [b.fightId, [String(b.red.id), String(b.blue.id)]]));
  return {
    ...s,
    event: {
      ...s.event,
      bouts: s.event.bouts.map((b) => (b.fightId in CARDS && b.method ? { ...b, method: "Decision" } : b)),
    },
    liveStats: new Map(
      [...s.liveStats].map(([id, row]) => {
        const cards = row.state === "post" ? CARDS[id] : undefined;
        const [red, blue] = corners.get(id) ?? [];
        return [id, cards && red && blue ? { ...row, judges: { [red]: cards[0], [blue]: cards[1] } } : row];
      }),
    ),
  };
}

/** The focus stopped by a foul, as 401937587 was (UFC 335): ESPN says «End R2» with the clock standing still. */
function withPause(s: LiveSnapshot, reason: string | null): LiveSnapshot {
  const row = s.liveStats.get(EN_VIVO_FIXTURE_FOCUS);
  if (!row) return s;
  const pause = { reason, round: row.period, clock: row.displayClock };
  return {
    ...s,
    liveStats: new Map(s.liveStats).set(EN_VIVO_FIXTURE_FOCUS, { ...row, statusName: "STATUS_END_OF_ROUND", pause }),
  };
}

/** The focus with ESPN's clock still: its samples 100 s earlier, its live row as fresh as ever. */
function withStillClock(s: LiveSnapshot): LiveSnapshot {
  const series = s.sampleSeries.get(EN_VIVO_FIXTURE_FOCUS) ?? [];
  const earlier = series.map((x) => ({ ...x, sampledAt: shiftText(x.sampledAt, -100 * SECOND) ?? x.sampledAt }));
  return { ...s, sampleSeries: new Map(s.sampleSeries).set(EN_VIVO_FIXTURE_FOCUS, earlier) };
}

export function enVivoFixtureSnapshot(
  state: EnVivoFixtureState,
  now: Date,
  { focusRounds = null, onlyFocusOdds = false }: { focusRounds?: number | null; onlyFocusOdds?: boolean } = {},
): LiveSnapshot {
  const shifted = shiftVelada(V, now.getTime() - INSTANTS[state]);
  const rounded = focusRounds != null ? withFocusRounds(shifted, focusRounds) : shifted;
  const velada = onlyFocusOdds ? withOnlyFocusOdds(rounded) : rounded;
  const snapshot = { ...replayVelada(velada, now), fixture: state };
  if (state === "tarjetas" || state === "tarjetas-final") return withCards(snapshot);
  if (state === "parado") return withPause(snapshot, "low_blow");
  if (state === "parado-sin-motivo") return withPause(snapshot, null);
  if (state === "reloj-quieto") return withStillClock(snapshot);
  return snapshot;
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

/**
 * The 1100 with its main card `days` ahead of `now` (the next event of «sin»).
 * `days` 1 («sin-viernes») is special: its FIRST segment must stay more than
 * PRE_WINDOW_MS (24 h) away, or the porra is closed (lib/live-porra.ts
 * porraDeadline: it closes when the room goes) and a real server would already
 * be on the night's preview. So the first segment goes 24 h plus a margin
 * ahead, the largest margin that still keeps the night on «tomorrow»'s logical
 * day (diasHastaLaVelada 1: only around Madrid's 06:00 cut does it shrink).
 */
function aheadVelada(now: Date, days: number): VeladaGuardada {
  if (days === 1) {
    const first = firstSegmentStart(V.event);
    if (first) {
      for (const margin of [120, 60, 30, 10, 1].map((m) => m * MINUTE).concat(30 * SECOND, SECOND)) {
        const shifted = shiftVelada(V, now.getTime() + PRE_WINDOW_MS + margin - first.getTime());
        if (diasHastaLaVelada(shifted.event, now) === 1) return shifted;
      }
    }
  }
  return shiftVelada(V, now.getTime() + days * 24 * 60 * MINUTE - ms(V.event.startTime as string));
}

// «Sin velada»: the next event is the same 1100 placed four days ahead (its
// main event, pre-fight), and the last one is the 1100 as it ended (its main
// card with the results). Canned, like everything here.
function nextHero(now: Date, days = 4): NextEventHero {
  const ahead = aheadVelada(now, days);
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
    // [d-20] the segments' times, as getLastEventResults reads them (the replay's group hours)
    startTime: V.event.startTime,
    prelimsTime: V.event.prelimsTime,
    earlyPrelimsTime: V.event.earlyPrelimsTime,
    bouts: V.event.bouts.filter((bout) => bout.cardSegment === "main"),
    // The whole card by section, as getLastEventResults builds it (D1, portada-res).
    sections: groupBoutsBySegment(V.event.bouts),
    modelForecastKept: false,
  };
}

// ── [d-20] «La sala», canned ────────────────────────────────────────────────
// The forecasts are made up from the odds (no base here): the model a few points
// off the bookmakers, one way or the other, so the night has hits and misses.
function cannedForecast(source: "model" | "casas", bout: EventBout, i: number): FrozenForecast[] {
  const market = marketFavorite(bout.oddsRed, bout.oddsBlue);
  if (!market || bout.red.id == null || bout.blue.id == null) return [];
  const tilt = source === "casas" ? 0 : [0.08, -0.12, 0.05, -0.2, 0.1][i % 5];
  const pRed = Math.min(0.85, Math.max(0.15, market.redImplied + tilt));
  return [
    { source, fightId: bout.fightId, redId: bout.red.id, blueId: bout.blue.id, pRed, reason: null, lowConfidence: false, factors: [] },
  ];
}

function cannedForecasts(bouts: EventBout[], only?: (b: EventBout) => boolean): EventForecasts {
  const list = only ? bouts.filter(only) : bouts;
  return {
    ours: [],
    model: list.flatMap((b, i) => cannedForecast("model", b, i)),
    casas: list.flatMap((b, i) => cannedForecast("casas", b, i)),
  };
}

function cannedPreviewOf(bout: EventBout, i: number, at: Date): FightPreview {
  const pRed = [0.62, 0.41, 0.55, 0.7, 0.36, 0.5][i % 6];
  const computedAt = at.toISOString();
  return {
    computedAt,
    model: {
      redProbability: pRed,
      blueProbability: 1 - pRed,
      lowConfidence: i % 4 === 3,
      topFeatures: [],
      methodPrediction: null,
      featureContributions: null,
      modelTrainedAt: null,
      frozenAt: computedAt,
    },
  };
}

function samplesOf(fightId: number): FightTimelineSample[] {
  return V.samples
    .filter((row) => row.fight_id === fightId)
    .map(mapFightTimelineSample)
    .filter((x): x is FightTimelineSample => x != null);
}

/**
 * [d-20] «Revive la última», canned: the record per round of the whole 1100
 * (what getCardRoundStats reads from fight_stats_rounds), DERIVED from the
 * night's stored ESPN samples: significant strikes per round as the live film
 * cuts them (filmRoundStrikes), takedowns from the cumulative `tdl`. Not
 * UFCStats' official record, but real figures of that night. A fight whose
 * samples do not reach its official last round gets no rows (as a fight with
 * an incomplete record: its result, no film).
 */
export function cannedCardRounds(): CardRoundRow[] {
  const rows: CardRoundRow[] = [];
  for (const bout of V.event.bouts) {
    const redId = bout.red.id;
    const blueId = bout.blue.id;
    if (redId == null || blueId == null || bout.endRound == null) continue;
    const samples = samplesOf(bout.fightId);
    const rounds = filmRoundStrikes(samples, redId, blueId);
    if (rounds.length !== bout.endRound) continue;
    const td = { red: filmRoundTakedowns(samples, redId, rounds.length), blue: filmRoundTakedowns(samples, blueId, rounds.length) };
    rounds.forEach((r, i) => {
      rows.push(
        { fightId: bout.fightId, fighterId: redId, round: r.round, sigStrikesLanded: r.red.ssl, takedownsLanded: td.red[i] ?? 0 },
        { fightId: bout.fightId, fighterId: blueId, round: r.round, sigStrikesLanded: r.blue.ssl, takedownsLanded: td.blue[i] ?? 0 },
      );
    });
  }
  // getCardRoundStats' order: fight, round, fighter.
  return rows.sort((a, b) => a.fightId - b.fightId || a.round - b.round || a.fighterId - b.fighterId);
}

/** «revive»: the 1100's main event (its last sample as the figures' source), its card's record per round and made-up forecasts. */
function cannedSalaRevive(): SalaExtras {
  const main = mainBoutOf(V.event.bouts);
  const raw = main ? V.samples.filter((row) => row.fight_id === main.fightId) : [];
  const last = raw[raw.length - 1];
  return {
    last: {
      mainRaw: last ? { official: [], sample: last.stats, scorecards: [] } : null,
      samples: main ? samplesOf(main.fightId) : [],
      acta: [],
      forecasts: cannedForecasts(V.event.bouts),
      cardRounds: cannedCardRounds(),
    },
    next: null,
  };
}

// [d-20] «sin-viernes»: EVERY fight frozen, so the block is «El pronóstico, congelado» (cards
// on the Friday). The model's figure for a fight with no odds (21570) is a fixed made-up 0.58;
// the bookmakers' line only where there are odds.
function cannedFrozenAll(bouts: EventBout[], now: Date): EventForecasts {
  const model = bouts.flatMap((b, i) => {
    const fromOdds = cannedForecast("model", b, i);
    if (fromOdds.length > 0 || b.red.id == null || b.blue.id == null) return fromOdds;
    const pRed = 0.58;
    return [{ source: "model" as const, fightId: b.fightId, redId: b.red.id, blueId: b.blue.id, pRed, reason: null, lowConfidence: false, factors: [] }];
  });
  // [d-20] «Guardado el … · ya no se mueve»: frozen an hour before the canned now, to the minute.
  const frozenAt = new Date(Math.floor((now.getTime() - 3_600_000) / 60_000) * 60_000).toISOString();
  const stamp = (f: FrozenForecast): FrozenForecast => ({ ...f, frozenAt });
  return { ours: [], model: model.map(stamp), casas: bouts.flatMap((b, i) => cannedForecast("casas", b, i)).map(stamp) };
}

/**
 * «semana»: the 1100 `days` ahead with no results, its weigh-in, the main event
 * frozen and the rest as previews (Thursday, 2 days); with `frozenAll` (Friday,
 * 1 day: «Pesaje y pronóstico») every fight frozen and no preview.
 */
function cannedSalaSemana(now: Date, days = 2, frozenAll = false): SalaExtras {
  const ahead = aheadVelada(now, days).event;
  const bouts = ahead.bouts.map((b) => ({ ...b, winnerId: null, method: null, endRound: null, endTime: null }));
  const event: EventDetail = { ...ahead, status: "upcoming", bouts, 
    // Made-up ids (no such videos): the e2e fake YouTube, and the facade mounts no iframe until played.
    pressVideoId: "fixturePres",
    pressVideoTitle: "Rueda de prensa | UFC Fight Night: Prochazka vs. Stirling",
    faceoffVideoId: "fixtureCare",
    faceoffVideoTitle: "Careos | UFC Fight Night: Prochazka vs. Stirling",
  };
  const main = mainBoutOf(bouts);
  const previews: Record<number, FightPreview> = {};
  bouts
    .filter((b) => !frozenAll && b !== main)
    .forEach((b, i) => {
      previews[b.fightId] = cannedPreviewOf(b, i, now);
    });
  return {
    last: null,
    next: {
      event,
      weighIns: ((V as unknown as { weighIns?: EventWeighIn[] }).weighIns ?? []) as EventWeighIn[],
      forecasts: frozenAll ? cannedFrozenAll(bouts, now) : cannedForecasts(bouts, (b) => b === main),
      previews,
    },
  };
}

export function enVivoFixtureExtras(
  state: EnVivoFixtureState,
  hasFocus: boolean,
  now: Date,
): LiveExtras {
  const idle = state === "sin" || state === "sin-semana" || state === "sin-viernes";
  // Days to the next night: Friday 1, Thursday 2, Tuesday («revive») 4.
  const days = state === "sin-viernes" ? 1 : state === "sin-semana" ? 2 : 4;
  const semana = days <= 2;
  return {
    bodies: hasFocus ? { red: NO_BODY, blue: NO_BODY } : null,
    nextHero: idle ? nextHero(now, days) : null,
    lastEvent: idle ? lastEvent() : null,
    // The 1100's main event has a winner: his figure is drawn from his headshot (no base, no network).
    lastWinnerBody: idle ? NO_BODY : null,
    sala: idle ? (semana ? cannedSalaSemana(now, days, days === 1) : cannedSalaRevive()) : null,
  };
}

// ── [t6-4] The model's forecast frozen before the night, canned ─────────────
// The live canned states read no base: the model's frozen p is made up here
// (p for each fight's red corner, as fight_forecasts stores it), so the page's
// model pieces (mejora 2: «Casas y modelo», the row's mark) can be seen. It
// disagrees with the bookmakers on four fights: the focus (18724, Luna, the
// underdog who wins), 18722 (Teixeira, who wins: «✓ Acertó»), 21482 (Motta,
// who loses: «✗ Falló») and 18721 (Cannonier, the fight after the focus, up
// next in «entre»). The rest backs the bookmakers' favourite.
const CANNED_MODEL_RED: Record<number, number> = {
  18718: 0.38,
  18719: 0.47,
  18720: 0.63,
  18725: 0.61,
  18721: 0.52,
  18724: 0.43,
  18722: 0.45,
  18726: 0.51,
  18723: 0.6,
  21482: 0.56,
  21483: 0.66,
  21570: 0.58,
};

/**
 * [t6-4] Mejora 1: the factors frozen with the model's pick (fight_forecasts.detail
 * → topFeatures: value = red minus blue, the corner it favours, by weight), for
 * «Por qué el modelo va con X». The focus (18724, the model with Luna) and the
 * next fight of «entre» (18721, with Cannonier); each carries one factor with no
 * sentence written (sig_strike_defense), which must be skipped.
 */
const CANNED_WHY: Record<number, { name: string; value: number; side: "red" | "blue"; weight: number }[]> = {
  18724: [
    { name: "age_diff", value: 3.1, side: "blue", weight: 0.29 },
    { name: "sig_strikes_landed_per_fight_diff", value: 12.4, side: "red", weight: 0.21 },
    { name: "sig_strike_defense_diff", value: -0.05, side: "blue", weight: 0.17 },
    { name: "reach_cm_diff", value: -8, side: "blue", weight: 0.12 },
    { name: "wins_last_5_diff", value: 1, side: "red", weight: 0.08 },
  ],
  18721: [
    { name: "total_prior_fights_diff", value: 14, side: "red", weight: 0.27 },
    { name: "age_diff", value: 7.2, side: "blue", weight: 0.24 },
    { name: "sig_strike_defense_diff", value: 0.03, side: "red", weight: 0.16 },
    { name: "takedowns_landed_per_fight_diff", value: -1.4, side: "blue", weight: 0.13 },
    { name: "sig_strikes_landed_per_fight_diff", value: 9.3, side: "red", weight: 0.09 },
  ],
};

export function enVivoFixtureModel(bouts: readonly EventBout[]): ModelForecastWhy[] {
  return bouts.flatMap((b) => {
    const pRed = CANNED_MODEL_RED[b.fightId];
    const redId = b.red.id;
    const blueId = b.blue.id;
    if (pRed == null || redId == null || blueId == null) return [];
    const why = (CANNED_WHY[b.fightId] ?? []).map(({ name, value, side, weight }) => ({
      name,
      value,
      weight,
      fighterId: side === "red" ? redId : blueId,
    }));
    return [{ fightId: b.fightId, redId, blueId, pRed, why }];
  });
}
