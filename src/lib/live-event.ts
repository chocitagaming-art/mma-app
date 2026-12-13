import { parseEventTimestamp } from "@/lib/event-time";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import { isCancelledLiveStatus } from "@/lib/live-status";
import type { LiveFightStats } from "@/lib/live-stats";

// T3-A (fase A): estado "en directo" derivado de la BD. live-results (mma-ingesta)
// rellena fights.winner_id/method/end_round/end_time durante el evento; aquí solo
// se INFIERE qué pelea está en curso a partir del orden del cartel y los horarios
// de cada tramo — la BD no guarda ningún estado "live" por pelea.

export type LivePhase = "none" | "pre" | "live";

// "sealing": ESPN already closed the fight ('post', or STATUS_END_OF_FIGHT,
// which arrives with state 'in') but `fights` has neither winner nor method
// yet. It lasts SEALING_MAX_MS at most (D8 of tanda 6): a draw or a no
// contest arrives live with no method, so without a cap it would never end.
export type BoutLiveState = "finished" | "sealing" | "live" | "next" | "pending";

export const SEALING_MAX_MS = 10 * 60_000;

// [b-jueces] (the owner, 7-dic): the end of the LAST scheduled round with ESPN
// still 'in' and no Final is a fight over too (the judges, or a stoppage ESPN
// has not closed yet). It waits longer than D8: a decision's Final took 12,6
// min on 5-dic (21254), over SEALING_MAX_MS. The cap is for an ESPN stuck at
// «End R5» (18250, 15-nov: 8 h): then it is D8's «Sin ganador aún».
export const LAST_ROUND_WAIT_MAX_MS = 20 * 60_000;

// Horarios de un evento tal y como llegan de las queries (timestamptz ::text).
export type LiveEventTimes = {
  eventDate: string | null;
  startTime: string | null;
  prelimsTime: string | null;
  earlyPrelimsTime: string | null;
};

// Subconjunto de EventBout que necesita la inferencia (compatible con EventBout).
export type LiveBoutInput = {
  fightId: number;
  boutOrder: number | null;
  cardSegment: string | null;
  method: string | null;
  winnerId: number | null;
};

// Respuesta de /api/live/now (la consumen el chip de nav y el banner de la home).
export type LiveNowPayload = {
  phase: LivePhase;
  live: boolean;
  eventId: number | null;
  eventName: string | null;
  // Días lógicos (Madrid, con corte de madrugada) hasta la velada: 0 = hoy,
  // 1 = mañana, null = sin fecha. Lo calcula la ruta con `diasHastaLaVelada`.
  //
  // POR QUÉ HACE FALTA: `phase === "pre"` significa «faltan menos de 24 h», que
  // NO es «hoy». El chip y el CTA lo traducían mal, así que el viernes por la
  // noche anunciaban "Hoy" un evento del sábado. El cálculo vive en la ruta y
  // no aquí para no importar `ufc-today.ts`, que ya importa este módulo.
  daysUntil: number | null;
  // Remodelación s22: the header strip («Próxima velada · Sáb 5 dic · Riad» and
  // its countdown) and the footer headline («Volvemos el sábado…»). OPTIONAL on
  // purpose: a cached response from before the deploy, or a test that mocks
  // `{ phase: "none" }`, simply has no countdown.
  // [n-1b] Despite its name, `prelimsAt` is the FIRST block of the card (early
  // prelims → prelims → main), the instant the hero's countdown uses too.
  prelimsAt?: string | null;
  mainAt?: string | null;
  city?: string | null;
};

// La ventana "live" se abre un poco antes del primer combate (la gente llega
// pronto) y se cierra unas horas después del inicio del main card (los eventos
// más largos rondan las 4-5 h de cartelera estelar + prelims ya consumidos).
export const LIVE_EARLY_MARGIN_MS = 30 * 60_000;
const LIVE_AFTER_MAIN_MS = 8 * 3_600_000;
// "pre" = el evento arranca dentro de las próximas 24 h.
export const PRE_WINDOW_MS = 24 * 3_600_000;

// ── Qué dicen el chip del header y el CTA de la home ────────────────────────
//
// EL BUG QUE ARREGLAN (31-jul, cazado de nuevo el 2-ago): estos dos rótulos se
// decidían con `payload.live`, así que TODO lo que no fuera "en directo" se
// etiquetaba como «hoy» — y "no live" incluye la fase `pre`, que son las 24 h
// previas. El viernes por la noche el header anunciaba "Hoy" un evento del
// sábado, mientras /ufc-hoy decía "dentro de 1 día": la web se contradecía a sí
// misma. Ahora el "cuándo" sale de `daysUntil`, que usa el día lógico de
// Madrid, el MISMO criterio que /ufc-hoy.
//
// `daysUntil` puede ser null (evento sin fecha) o >1 (la fase `pre` no llega
// tan lejos, pero el chip también se pinta desde caché de sesión): en los dos
// casos se cae a un rótulo que no afirma ningún día.

export function etiquetaChipDirecto(live: boolean, daysUntil: number | null): string {
  if (live) {
    // One word for the live, everywhere (remodelación s22, DESIGN rule 13).
    return "En directo";
  }
  if (daysUntil === 0) {
    return "Hoy";
  }
  if (daysUntil === 1) {
    return "Mañana";
  }
  return "Pronto";
}

export function etiquetaCtaDirecto(live: boolean, daysUntil: number | null): string {
  if (live) {
    return "Ver en directo";
  }
  if (daysUntil === 0) {
    return "Ver en directo (hoy)";
  }
  if (daysUntil === 1) {
    return "Ver en directo (mañana)";
  }
  return "Ver en directo";
}

// Primer tramo con horario conocido: early prelims → prelims → main card.
export function firstSegmentStart(times: LiveEventTimes): Date | null {
  const candidates = [times.earlyPrelimsTime, times.prelimsTime, times.startTime]
    .map(parseEventTimestamp)
    .filter((date): date is Date => date != null);
  if (candidates.length === 0) {
    return null;
  }
  return candidates.reduce((min, date) => (date < min ? date : min));
}

// Fase del evento respecto a `now`. Sin ningún timestamptz (evento histórico o
// muy lejano sin horarios), cae al día natural UTC de event_date: es la mejor
// aproximación disponible y solo afecta a eventos que el scraper aún no enriqueció.
export function resolveLivePhase(times: LiveEventTimes, now: Date): LivePhase {
  const first = firstSegmentStart(times);

  if (first == null) {
    if (!times.eventDate) {
      return "none";
    }
    const dayIso = times.eventDate.slice(0, 10);
    const nowIso = now.toISOString().slice(0, 10);
    return dayIso === nowIso ? "live" : "none";
  }

  const main = parseEventTimestamp(times.startTime) ?? first;
  const liveFrom = first.getTime() - LIVE_EARLY_MARGIN_MS;
  const liveTo = main.getTime() + LIVE_AFTER_MAIN_MS;
  const nowMs = now.getTime();

  if (nowMs >= liveFrom && nowMs <= liveTo) {
    return "live";
  }
  if (nowMs < liveFrom && first.getTime() - nowMs <= PRE_WINDOW_MS) {
    return "pre";
  }
  return "none";
}

// Horario del tramo de una pelea; sin card_segment usamos el primer tramo del
// evento (mejor pecar de "ya empezó" que retrasar el EN CURSO indefinidamente).
function segmentStart(
  cardSegment: string | null,
  times: LiveEventTimes,
): Date | null {
  switch (cardSegment) {
    case "main":
      return parseEventTimestamp(times.startTime);
    case "prelims":
      return parseEventTimestamp(times.prelimsTime) ?? parseEventTimestamp(times.startTime);
    case "early_prelims":
      return (
        parseEventTimestamp(times.earlyPrelimsTime) ??
        parseEventTimestamp(times.prelimsTime) ??
        parseEventTimestamp(times.startTime)
      );
    default:
      return firstSegmentStart(times);
  }
}

// Estado por pelea. Reglas:
// - "finished": ya hay resultado (winner_id o method; empates/NC llegan solo
//   con method — mismo criterio que FightLastResult), O ESPN ya dio la pelea
//   por terminada en su fila viva (liveFinishedIds: state='post'). Esto último
//   cubre empates/NC, que el pipeline de resultados deja sin escribir en
//   `fights` hasta ufcstats — sin la señal, la pelea acabada seguía saliendo
//   "En curso" con punto rojo mientras su panel decía "Final" (hallazgo 6).
// - "live": si ESPN dice qué combate se está disputando (liveInProgressIds:
//   state='in' Y asalto >= 1), ESE es, y no hay nada que deducir. Es el DATO.
// - "live"/"next" (respaldo, sin esa señal): la CRONOLÓGICAMENTE siguiente sin
//   resultado. El cartel corre en bout_order DESCENDENTE (1 = estelar cierra la
//   noche), así que la próxima es la de MAYOR bout_order sin terminar. Si su
//   tramo aún no ha empezado (huecos entre prelims y estelares) es "next"; si ya
//   empezó, "live".
// - "pending": el resto. Con fase != "live" nadie está en curso.
// - "sealing" (tanda 6): ESPN cerró la pelea (liveEndedAt, ver liveSignals) y
//   aún no hay ni ganador ni método. A los SEALING_MAX_MS pasa a "finished".
//   Un resultado escrito o liveFinishedIds mandan sobre ella.
// Vía de escape (revisión adversarial): si una pelea con bout_order MENOR que
// la candidata ya terminó, la cronología demuestra que la candidata fue SALTADA
// (cancelación del día no marcada aún, o live-results sin match para ella) —
// sin esto el puntero EN CURSO se estancaría en ella el resto de la noche.
// Las saltadas quedan "pending" y el puntero avanza a la siguiente real.
// Las peleas con bout_order NULL (no debería pasar en eventos upcoming) nunca
// se marcan live: no hay forma fiable de ordenarlas en la cronología.
//
// ⚠️ POR QUÉ LA DEDUCCIÓN NO BASTA (evento 1062, 25-jul, visto en producción):
// ESPN retiró Dulatov-Turman (#3) de la cartelera EN MITAD de la velada. Se
// quedó sin resultado y sin marcar cancelada, así que era la de mayor
// bout_order sin terminar por debajo de la #4 → la web la pintó "EN CURSO" con
// punto rojo mientras Erceg (#2) peleaba de verdad con sus stats en pantalla.
// La vía de escape de arriba no salta porque exige que una pelea POSTERIOR haya
// terminado, y la #2 aún no había acabado. La lección, que en esa jornada
// apareció cinco veces en sitios distintos: mirar el dato, no deducirlo del
// orden, y no dar por hecho que lo programado se celebra.
//
// ⚠️ Y state='in' NO basta por sí solo: ESPN lo marca ya en los paseíllos
// (STATUS_FIGHTERS_WALKING, con todas las stats a 0). Por eso quien construye
// liveInProgressIds debe exigir además asalto >= 1.
export function computeBoutStates(
  bouts: LiveBoutInput[],
  phase: LivePhase,
  times: LiveEventTimes,
  now: Date,
  liveFinishedIds?: ReadonlySet<number>,
  liveInProgressIds?: ReadonlySet<number>,
  liveEndedAt?: ReadonlyMap<number, Date>,
  // [b-jueces] fights waiting at the end of their last round (liveSignals'
  // lastRoundWait): their sealing lasts LAST_ROUND_WAIT_MAX_MS, not SEALING_MAX_MS.
  lastRoundWait?: ReadonlyMap<number, unknown>,
): Map<number, BoutLiveState> {
  const states = new Map<number, BoutLiveState>();

  for (const bout of bouts) {
    const hasResult = bout.method != null || bout.winnerId != null;
    const endedAt = liveEndedAt?.get(bout.fightId);
    if (hasResult || (liveFinishedIds?.has(bout.fightId) ?? false)) {
      states.set(bout.fightId, "finished");
    } else if (endedAt) {
      const cap = lastRoundWait?.has(bout.fightId) ? LAST_ROUND_WAIT_MAX_MS : SEALING_MAX_MS;
      states.set(bout.fightId, now.getTime() - endedAt.getTime() >= cap ? "finished" : "sealing");
    } else {
      states.set(bout.fightId, "pending");
    }
  }

  if (phase !== "live") {
    return states;
  }

  // For the chronology a sealing fight is OVER (P0-7): it is never a
  // candidate and it counts for minFinishedOrder. Otherwise, with no 'in'
  // signal, the fallback below picks it again and paints it «En curso».
  const closed = (fightId: number) => {
    const state = states.get(fightId);
    return state === "finished" || state === "sealing";
  };

  // El dato manda sobre la deducción. Un resultado ya escrito gana igualmente:
  // un snapshot 'in' rancio no debe resucitar una pelea cerrada.
  const enCurso = bouts.filter(
    (bout) =>
      (liveInProgressIds?.has(bout.fightId) ?? false) && !closed(bout.fightId),
  );
  if (enCurso.length > 0) {
    for (const bout of enCurso) {
      states.set(bout.fightId, "live");
    }
    return states;
  }

  let minFinishedOrder = Infinity;
  for (const bout of bouts) {
    if (
      closed(bout.fightId) &&
      bout.boutOrder != null &&
      bout.boutOrder < minFinishedOrder
    ) {
      minFinishedOrder = bout.boutOrder;
    }
  }

  let candidate: LiveBoutInput | null = null;
  for (const bout of bouts) {
    if (closed(bout.fightId) || bout.boutOrder == null) {
      continue;
    }
    if (bout.boutOrder >= minFinishedOrder) {
      // Saltada: una pelea posterior en la cronología ya tiene resultado.
      continue;
    }
    if (candidate == null || bout.boutOrder > (candidate.boutOrder as number)) {
      candidate = bout;
    }
  }

  if (candidate) {
    const start = segmentStart(candidate.cardSegment, times);
    const started = start == null || now.getTime() >= start.getTime();
    states.set(candidate.fightId, started ? "live" : "next");
  }

  return states;
}

// Un cartel se considera TERMINADO cuando su combate estelar (el de MENOR
// bout_order — 1 = estelar, cierra la noche) ya tiene resultado. Es la señal
// de dato que faltaba: la fase 'live' es solo temporal (main + 8 h) y no sabe
// que la velada acabó, así que sin esto la web seguía anunciando "EN DIRECTO",
// "¡ES HOY!" y "Ver en directo" horas después del último combate. Con el
// estelar resuelto (o cerrado por ESPN en su fila viva 'post', que cubre
// empates/NC sin resultado en `fights`) el evento deja de estar en directo.
// bout_order NULL se ignora (no situable en la cronología); sin ningún
// bout_order no se afirma "terminado". Las canceladas ya vienen excluidas de
// `bouts` (getEventDetail las separa), así que el menor bout_order presente es
// el estelar efectivo aunque el nº1 original se cayera.
export function isMainEventFinished(
  bouts: LiveBoutInput[],
  liveFinishedIds?: ReadonlySet<number>,
): boolean {
  let main: LiveBoutInput | null = null;
  for (const bout of bouts) {
    if (bout.boutOrder == null) {
      continue;
    }
    if (main == null || bout.boutOrder < (main.boutOrder as number)) {
      main = bout;
    }
  }
  if (main == null) {
    return false;
  }
  return (
    main.method != null ||
    main.winnerId != null ||
    (liveFinishedIds?.has(main.fightId) ?? false)
  );
}

const END_OF_FIGHT_STATUS = "STATUS_END_OF_FIGHT";

function endsFight(state: "in" | "post", statusName: string | null): boolean {
  return state === "post" || statusName === END_OF_FIGHT_STATUS;
}

export type LiveSignals = {
  // Fights ESPN gave as over, with WHEN: the first 'post'/END_OF_FIGHT sample,
  // else `now` for END_OF_FIGHT. A 'post' row without one is only in closedIds.
  endedAt: Map<number, Date>;
  // ESPN says it is being fought: state 'in', round >= 1 and not END_OF_FIGHT.
  inProgressIds: Set<number>;
  // Ended SEALING_MAX_MS ago or more, or 'post' with no end sample: finished
  // for computeBoutStates (liveFinishedIds) and what may close the main event
  // (isMainEventFinished). A main event still sealing keeps the page live.
  closedIds: Set<number>;
  // D9b (the owner, 6-dic): for fights ESPN ended, the first END_OF_ROUND
  // sample of the LAST SCHEDULED round, when it came before the end (a
  // decision: the cards can take 12 min). Only with the fight's scheduled
  // rounds; a round over them («si hubo R4, era a 5») makes it 5.
  lastRoundEndAt: Map<number, Date>;
  // D9b: for fights ESPN ended, the first 'post' sample (when ESPN gave the winner).
  postAt: Map<number, Date>;
  // [b-jueces]: fights ESPN still gives 'in' at the END of their last scheduled
  // round (also in endedAt, never in inProgressIds). Only with scheduledRounds.
  lastRoundWait: Map<number, LastRoundWait>;
};

/**
 * [b-jueces] A fight over at the end of its last scheduled round, before ESPN's
 * Final: since when (the first «End R{round}» sample, else `now`), which round,
 * and `judges` when the round went the distance (roundWentDistance): a decision
 * is coming. Without it, a stoppage in the last round that ESPN left at
 * «End R3 · 2:06» (18255): over, but no judges.
 */
export type LastRoundWait = { at: Date; round: number; judges: boolean };

const END_OF_ROUND_STATUS = "STATUS_END_OF_ROUND";

/**
 * ESPN closed the round at the bell: «End of round» with the clock run out
 * («-», empty, or 0:01 at most; 4 decisions came with «0:01»). A stoppage
 * leaves the time it happened at instead (21249, KO in R2: «End R2 · 4:15»),
 * 23 of the 24 last-round finishes measured (7-dic). But not the other way
 * round: ESPN also tags a round still being fought «End of round» with its
 * clock running (15409), so time left alone is no stoppage (STOPPAGE_HELD_MS).
 * The break and the judges' wait read it (roundBell). No import: this file is
 * in the layout's budget.
 */
export function roundWentDistance(statusName: string | null, displayClock: string | null): boolean {
  if (statusName !== END_OF_ROUND_STATUS) return false;
  const match = /^(\d+):(\d\d)$/.exec(displayClock?.trim() ?? "");
  return !match || Number(match[1]) * 60 + Number(match[2]) <= 1;
}

/**
 * The bell of a round, in any of ESPN's two ways (review 7-dic): «End of
 * round» with the clock run out (roundWentDistance), or STATUS_IN_PROGRESS /
 * _2 with the clock «-». 23 samples of 21 fights came so, always the sample
 * after one at ≤ 1:00 of the same round (21253: its whole R1 break; 15990: the
 * end of its R3, no «End R3» before the Final). Not END_OF_FIGHT: that is over.
 */
export function roundBell(statusName: string | null, displayClock: string | null): boolean {
  if (roundWentDistance(statusName, displayClock)) return true;
  return (statusName?.startsWith("STATUS_IN_PROGRESS") ?? false) && displayClock?.trim() === "-";
}

/**
 * [e-ko-mitad] review 7-dic: how long ESPN must hold a round ended with time
 * left («End R2 · 4:15») before the page calls it a stoppage (stoppageHeld).
 * Measured up to NOW, not to the last sample: the ingest stores a sample only
 * when something changes, so a KO may leave just one (21249: one «End R2 ·
 * 4:15», END_OF_FIGHT 3,5 min later). Over the whole base, until ESPN changed
 * it: of 54 such «End» in rounds that went on (15409, 12872…), none held
 * 90 s (89 s at most, a «0:03» bell; 15 held 45 s or more); 82 of the 117
 * stoppages did, up to 277 s.
 */
export const STOPPAGE_HELD_MS = 90_000;

/**
 * [e-ko-mitad] Codex review (R3): the time up to which ESPN can be said to
 * hold a sample: `now`, but never past the writer's last pass. mma-ingesta
 * rewrites live_fight_stats.updated_at on EVERY pass while the row is not
 * final (repositories/live_stats.py), even when nothing changed; with the
 * ingest down, «held» would otherwise grow from nothing (12872's false
 * «End R2 · 4:34» would turn into a stoppage 90 s later). Without a mark
 * (none, unparseable, or after `now`): `now`, as before.
 */
export function heldUntil(now: Date, lastPass: string | null | undefined): Date {
  const pass = parseEventTimestamp(lastPass ?? null);
  return pass && pass.getTime() < now.getTime() ? pass : now;
}

/**
 * [e-ko-mitad] Codex review (R3, 2nd pass): the writer's last pass we can
 * prove. The live row's `updated_at` when there is a row; without one (the
 * fight page reads it through getLiveFightStats, which drops an 'in' row older
 * than 30 min), the last sample: the writer was there at least then. So an
 * ingest down for long cannot turn a held «End» into a stoppage via `now`.
 */
export function lastKnownPass(
  rowUpdatedAt: string | null | undefined,
  series: readonly FightTimelineSample[],
): string | null {
  return rowUpdatedAt ?? series[series.length - 1]?.sampledAt ?? null;
}

/**
 * [e-ko-mitad] ESPN's last sample is a round ended with time left (not the
 * bell: roundWentDistance), and that same clock has stood STOPPAGE_HELD_MS by
 * `now` (but no later than the writer's last pass, `lastPass`: heldUntil): a
 * stoppage ESPN has not closed yet. A single «End» with time left is not one:
 * ESPN also tags a round still being fought so (15409, 12872).
 */
export function stoppageHeld(
  series: readonly FightTimelineSample[],
  now: Date = new Date(),
  lastPass?: string | null,
): boolean {
  const tail = series[series.length - 1];
  if (!tail || tail.state !== "in" || roundWentDistance(tail.statusName, tail.displayClock)) return false;
  const clock = tail.displayClock?.trim() ?? "";
  const since = trailingRunStart(
    series,
    (s) =>
      s.state === "in" && s.statusName === END_OF_ROUND_STATUS && s.period === tail.period && (s.displayClock?.trim() ?? "") === clock,
  );
  return since != null && heldUntil(now, lastPass).getTime() - since.getTime() >= STOPPAGE_HELD_MS;
}

/**
 * [n-20] ESPN's row is in progress with time left, and that same clock of the
 * same round has stood STOPPAGE_HELD_MS (no later than the writer's last pass:
 * heldUntil). ESPN marks a pause late (22271: 3:31 for five minutes before its
 * second mark), but it can also be the end or a delay of ESPN's (16353, 17440,
 * 18250): it says the clock is still, never that the fight is stopped.
 */
export function clockHeld(
  row: Pick<LiveFightStats, "state" | "statusName" | "period" | "displayClock" | "updatedAt">,
  series: readonly FightTimelineSample[],
  now: Date,
): boolean {
  const on = (s: { state: string; statusName: string | null }) =>
    s.state === "in" && (s.statusName?.startsWith("STATUS_IN_PROGRESS") ?? false);
  const clock = row.displayClock?.trim() ?? "";
  if (!on(row) || !/^\d+:\d\d$/.test(clock) || clockRanOut(clock)) return false;
  const since = trailingRunStart(series, (s) => on(s) && s.period === row.period && s.displayClock?.trim() === clock);
  return since != null && heldUntil(now, row.updatedAt).getTime() - since.getTime() >= STOPPAGE_HELD_MS;
}

/**
 * Codex c1 (W1/W2): a sample's clock run out (m:ss, ≤ 0:01), the only one that
 * may stand for a bell the dedup dropped. A KO with 1 s left reads the same
 * (W1): as with a sampled «End R3 · 0:01» (roundWentDistance), it is the bell.
 */
function clockRanOut(displayClock: string | null): boolean {
  const clock = displayClock?.trim() ?? "";
  return /^\d+:\d\d$/.test(clock) && roundWentDistance(END_OF_ROUND_STATUS, clock);
}

/** The last scheduled round, once the rounds seen are known: 5 if one over the stored count was seen. */
function lastRoundOf(scheduled: number | undefined, seen: number): number | null {
  if (scheduled == null || !Number.isFinite(scheduled) || scheduled < 1) return null;
  return seen > scheduled ? Math.max(5, seen) : scheduled;
}

/** The first END_OF_ROUND of the last scheduled round (5 once a round over the stored count was seen), before `end`. */
function lastScheduledRoundEnd(
  series: readonly FightTimelineSample[],
  scheduled: number | undefined,
  end: Date,
): Date | null {
  const last = lastRoundOf(scheduled, series.reduce((max, sample) => Math.max(max, sample.period), 0));
  if (last == null) return null;
  const sample = series.find((s) => s.statusName === END_OF_ROUND_STATUS && s.period >= last);
  const at = parseEventTimestamp(sample?.sampledAt ?? null);
  return at && at.getTime() < end.getTime() ? at : null;
}

// The live rows and sample series of /en-vivo turned into the signals
// computeBoutStates and isMainEventFinished read. Cancelled rows are neither.
// `scheduledRounds` (fight id → rounds) feeds lastRoundEndAt; without it there is none.
export function liveSignals(
  liveStats: Iterable<LiveFightStats>,
  samples: ReadonlyMap<number, readonly FightTimelineSample[]>,
  now: Date,
  scheduledRounds?: ReadonlyMap<number, number>,
): LiveSignals {
  const endedAt = new Map<number, Date>();
  const inProgressIds = new Set<number>();
  const closedIds = new Set<number>();
  const lastRoundEndAt = new Map<number, Date>();
  const postAt = new Map<number, Date>();
  const lastRoundWait = new Map<number, LastRoundWait>();

  for (const stats of liveStats) {
    if (isCancelledLiveStatus(stats.statusName)) {
      continue;
    }
    if (endsFight(stats.state, stats.statusName)) {
      const series = samples.get(stats.fightId) ?? [];
      // Review 7-dic: ESPN often goes «End R3 · -» → END_OF_FIGHT 'in' → Final
      // (8 of 92 decisions; 21250, 18253): the judges' wait carries on, from
      // that «End R3», not from END_OF_FIGHT (the count and the title held).
      const carried =
        stats.state === "in"
          ? waitBeforeFightEnd(series, scheduledRounds?.get(stats.fightId), now, heldUntil(now, stats.updatedAt))
          : null;
      if (carried) {
        lastRoundWait.set(stats.fightId, carried);
        endedAt.set(stats.fightId, carried.at);
        if (now.getTime() - carried.at.getTime() >= LAST_ROUND_WAIT_MAX_MS) closedIds.add(stats.fightId);
        continue;
      }
      const endIndex = series.findIndex((sample) => endsFight(sample.state, sample.statusName));
      const firstEnd = endIndex < 0 ? undefined : series[endIndex];
      const sampledEnd = parseEventTimestamp(firstEnd?.sampledAt ?? null);
      // the first 'post' is the first end sample or one after it (END_OF_FIGHT comes 'in')
      let postIndex = endIndex;
      while (postIndex >= 0 && postIndex < series.length && series[postIndex].state !== "post") postIndex += 1;
      const firstPost = parseEventTimestamp(series[postIndex]?.sampledAt ?? null);
      if (firstPost) postAt.set(stats.fightId, firstPost);
      // No end sample means no stable end time: updated_at is NOT one, because
      // mma-ingesta rewrites it every pass (~2 min) while is_final is false,
      // so the fight would seal all night. A 'post' row is then closed at once
      // (as before "Sellando"); END_OF_FIGHT still 'in' seals from `now` until
      // ESPN moves it to 'post'.
      if (!sampledEnd && stats.state === "post") {
        closedIds.add(stats.fightId);
        continue;
      }
      const at = sampledEnd ?? now;
      endedAt.set(stats.fightId, at);
      const roundEnd = lastScheduledRoundEnd(series, scheduledRounds?.get(stats.fightId), at);
      if (roundEnd) lastRoundEndAt.set(stats.fightId, roundEnd);
      if (now.getTime() - at.getTime() >= SEALING_MAX_MS) {
        closedIds.add(stats.fightId);
      }
    } else if (stats.state === "in" && (stats.period ?? 0) >= 1) {
      // [n-20] Stopped by a foul, ESPN may say «End R3» with the clock held for
      // minutes (401937587, 13-dic): the fight is on, not waiting for a winner.
      const wait = stats.pause
        ? null
        : lastRoundWaitOf(
            stats,
            samples.get(stats.fightId) ?? [],
            scheduledRounds?.get(stats.fightId),
            now,
            heldUntil(now, stats.updatedAt),
          );
      if (!wait) {
        inProgressIds.add(stats.fightId);
        continue;
      }
      // Over, as a sealing fight: ESPN sending a later round brings it back on
      // (a stored count that was wrong, 21246), since this is redone each pass.
      lastRoundWait.set(stats.fightId, wait);
      endedAt.set(stats.fightId, wait.at);
      if (now.getTime() - wait.at.getTime() >= LAST_ROUND_WAIT_MAX_MS) closedIds.add(stats.fightId);
    }
  }

  return { endedAt, inProgressIds, closedIds, lastRoundEndAt, postAt, lastRoundWait };
}

type RoundSample = { state?: "in" | "post"; statusName: string | null; period: number | null; displayClock: string | null };

/** The time of the first of the samples at the end of `series` that `keep` accepts; undefined with none. */
function trailingRunStart(series: readonly FightTimelineSample[], keep: (s: FightTimelineSample) => boolean): Date | null | undefined {
  let i = series.length;
  while (i > 0 && keep(series[i - 1])) i -= 1;
  return i < series.length ? parseEventTimestamp(series[i].sampledAt) : undefined;
}

/**
 * [b-jueces] ESPN's row ('in') at the end of the LAST round: the wait, else
 * null (a break, a KO in an earlier round, a fight on).
 * - At the bell (roundBell): the judges, since the first sample of the bell
 *   ESPN still holds (not a first «End R3» with time left: 15409, 21155).
 * - «End R3» with time left: a stoppage only once ESPN held that clock
 *   STOPPAGE_HELD_MS up to `heldUntil` (18255), no judges; before, still on.
 *   As stoppageHeld, up to NOW (default) and not to the last sample: a KO may
 *   leave a single «End» sample (21249), and the clock's «Fin del R3 ·
 *   esperando a ESPN» and the sealing come at the same time. The caller
 *   caps it at the writer's last pass (heldUntil), as stoppageHeld does.
 */
function lastRoundWaitOf(
  current: RoundSample,
  series: readonly FightTimelineSample[],
  scheduled: number | undefined,
  now: Date,
  heldUntil: Date = now,
): LastRoundWait | null {
  const period = current.period ?? 0;
  const seen = series.reduce((max, sample) => Math.max(max, sample.period), period);
  const last = lastRoundOf(scheduled, seen);
  if (last == null || period < last) return null;
  if (roundBell(current.statusName, current.displayClock)) {
    const at = trailingRunStart(
      series,
      (s) => s.state === "in" && s.period >= last && roundBell(s.statusName, s.displayClock),
    );
    // Codex c1: no bell sample (the ingest's dedup skips a bell that only
    // changes status_name). `now` would restart the 20 min cap every pass, so
    // the last sample stands for it, but only one of the last round with its
    // clock run out: the one the dedup compared the bell with. One with time
    // left is a sampling gap (W2: «4:45» 23 min ago would close at once), and
    // one of an earlier round would bring the cap too soon: then `now`.
    const lastSample = series[series.length - 1];
    const stand =
      !at && lastSample?.state === "in" && lastSample.period >= last && clockRanOut(lastSample.displayClock)
        ? lastSample
        : null;
    return { at: at ?? parseEventTimestamp(stand?.sampledAt ?? null) ?? now, round: period, judges: true };
  }
  if (current.statusName !== END_OF_ROUND_STATUS) return null;
  const clock = current.displayClock?.trim() ?? "";
  const held = trailingRunStart(
    series,
    (s) => s.state === "in" && s.statusName === END_OF_ROUND_STATUS && s.period === period && (s.displayClock?.trim() ?? "") === clock,
  );
  if (!held || heldUntil.getTime() - held.getTime() < STOPPAGE_HELD_MS) return null;
  return { at: held, round: period, judges: false };
}

/** Review 7-dic: the wait ESPN was in just before its END_OF_FIGHT ('in'), if any. */
function waitBeforeFightEnd(
  series: readonly FightTimelineSample[],
  scheduled: number | undefined,
  now: Date,
  lastPassUntil: Date = now,
): LastRoundWait | null {
  let i = series.length;
  while (i > 0 && series[i - 1].state === "in" && series[i - 1].statusName === END_OF_FIGHT_STATUS) i -= 1;
  const before = series.slice(0, i);
  const prior = before[before.length - 1];
  if (!prior || prior.state !== "in") return null;
  // A stoppage's «End» was held until ESPN's END_OF_FIGHT (or, unsampled yet,
  // `now` capped at the writer's last pass): under STOPPAGE_HELD_MS it is
  // ESPN's end, as before.
  const fightEnd = parseEventTimestamp(series[i]?.sampledAt ?? null) ?? lastPassUntil;
  const wait = lastRoundWaitOf(prior, before, scheduled, now, fightEnd);
  if (wait) return wait;
  // Codex c1 (review): the dedup also skips the bell here (IN_PROGRESS «0:01»
  // → END_OF_ROUND «0:01» → END_OF_FIGHT). A last-round sample with the clock
  // run out stands for it, as in lastRoundWaitOf: the judges' wait keeps its
  // time instead of restarting from `now`. A clock with time left (a KO) is not.
  if (!clockRanOut(prior.displayClock)) return null;
  return lastRoundWaitOf({ ...prior, statusName: END_OF_ROUND_STATUS }, before, scheduled, now);
}
