import { cardPick, favoriteTally, favoriteWord, mainBoutOf, mainResultHeadline } from "@/lib/event-card";
import { parseEventTimestamp } from "@/lib/event-time";
import { displayLastName } from "@/lib/fight-headline";
import { boutOutcome } from "@/lib/fight-result";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import { formatMethod } from "@/lib/format";
import {
  computeBoutStates,
  isMainEventFinished,
  liveSignals,
  stoppageHeld,
  type LiveEventTimes,
} from "@/lib/live-event";
import type { LiveSnapshot } from "@/lib/live-snapshot";
import { formatControlTime, type LiveFightStats } from "@/lib/live-stats";
import {
  RESULT_MAX_MS,
  RESULT_MIN_AFTER_WINNER_MS,
  type LiveHeadline,
  type LivePageState,
  type LiveRow,
  type LiveView,
} from "@/lib/live-view-types";
import { sealingTitle } from "@/lib/live-clock";
import { closedRoundCalls, resultStory } from "@/lib/live-round-winner";
import type { EventBout } from "@/lib/types";
import type { EventVideo } from "@/lib/ufc-tv";
import { diasHastaLaVelada } from "@/lib/ufc-today";

// The model of /en-vivo (tanda 6b, B3): the snapshot the page read, turned into
// what it draws. Pure, server-only, and imported by no client component (the
// layout's JS budget): lib/live-event.ts imports nothing from here.
//
// Page state, by priority (plan-t6b B3 + amendment 2 + D9):
//   terminado > combate > sellando > resultado > entre > previa > sin
// - «combate» needs a fight ESPN CONFIRMS (in liveSignals' inProgressIds). A
//   «live» that computeBoutStates only DEDUCED from the running order is shown
//   as the next fight: «sellando» and «resultado» beat it.
// - «sellando» / «resultado» / «entre» look at the LAST fight that ended, by
//   ESPN's end time and not by the running order (lastEndedRow): sealing →
//   «sellando»; finished with an outcome and less than RESULT_MAX_MS since
//   ESPN's end (or no known end at all) → «resultado»; otherwise «entre».
// Every text is written from the data; nothing is copied from the mock-up
// except the fixed sentences of its srMessage table (t6b-mapa-maqueta §3).

const HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const last = (name: string) => displayLastName(name) || name;

/** «Decisión mayoritaria» → «decisión mayoritaria»; «KO/TKO» stays. */
function methodWords(method: string | null): string | null {
  const text = method?.trim() ? formatMethod(method) : null;
  if (!text || text === "—") return null;
  return /^[A-ZÁÉÍÓÚ]{2}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

// ── Slots of the card ───────────────────────────────────────────────────────

export type CardSegmentNow = "early_prelims" | "prelims" | "main";

// The start of a fight's slot: the same rule as segmentStart in
// lib/live-event.ts (not exported there, and nothing new goes into that file).
function slotStart(cardSegment: string | null, times: LiveEventTimes): Date | null {
  const start = parseEventTimestamp(times.startTime);
  const prelims = parseEventTimestamp(times.prelimsTime);
  const early = parseEventTimestamp(times.earlyPrelimsTime);
  switch (cardSegment) {
    case "main":
      return start;
    case "prelims":
      return prelims ?? start;
    case "early_prelims":
      return early ?? prelims ?? start;
    default:
      return [early, prelims, start].find((d): d is Date => d != null) ?? null;
  }
}

/** The slot on the air at `now` (the latest one that has started), or null before the first. */
export function liveSegmentAt(times: LiveEventTimes, now: Date): CardSegmentNow | null {
  const slots: [CardSegmentNow, Date | null][] = [
    ["main", parseEventTimestamp(times.startTime)],
    ["prelims", parseEventTimestamp(times.prelimsTime)],
    ["early_prelims", parseEventTimestamp(times.earlyPrelimsTime)],
  ];
  for (const [slot, at] of slots) {
    if (at && at.getTime() <= now.getTime()) return slot;
  }
  return null;
}

// ── The off screen (P0-3) ───────────────────────────────────────────────────

/**
 * Why the player shows its off screen, or null when it plays. It NEVER reads
 * the page state: «entre» between two prelims keeps the free stream (the same
 * player node), and only the event video, the event's end and the slot on the
 * air decide.
 * - «terminado»: the event is over (EventLiveEmbed paints nothing then);
 * - null: there is a video;
 * - «estelar»: the main card, which the UFC does not stream for free;
 * - «previa»: before the first slot, the signal is not open yet;
 * - «sin-senal»: a prelims slot with no free video.
 */
export type ScreenOffReason = "terminado" | "estelar" | "previa" | "sin-senal";

export function screenOff(
  video: EventVideo | null | "off",
  eventOver: boolean,
  segmentNow: CardSegmentNow | null,
): ScreenOffReason | null {
  if (eventOver) return "terminado";
  // EventLiveEmbed paints nothing without a title (a hand-written id with no
  // title), so a video with no title is no video for the off screen either.
  if (video && video !== "off" && video.title) return null;
  if (segmentNow === "main") return "estelar";
  if (segmentNow == null) return "previa";
  return "sin-senal";
}

// ── Rows ────────────────────────────────────────────────────────────────────

const ended = (row: LiveRow) => row.state === "finished" || row.state === "sealing";

/** Running order: the highest bout_order opens the night (position 1). */
function positions(bouts: EventBout[]): Map<number, number> {
  const order = [...bouts].sort((a, b) => {
    if (a.boutOrder == null) return b.boutOrder == null ? 0 : 1;
    if (b.boutOrder == null) return -1;
    return b.boutOrder - a.boutOrder;
  });
  return new Map(order.map((b, i) => [b.fightId, i + 1]));
}

/**
 * The card as the page lists it: the official order (main card first, then
 * the prelims; bout_order ascending in each), except that the prelims go
 * first while they are on the air: some prelim not finished yet (a sealing
 * one still counts) AND no main card fight confirmed on or ended. Never once
 * the event is over. So a prelim withdrawn mid-night and left «pending» (event
 * 1062) does not keep the prelims on top for the whole main card. Then, in
 * each block, the fight on or up next goes first (liftOnNow).
 */
function cardOrder(rows: LiveRow[], over: boolean): LiveRow[] {
  const isMain = (r: LiveRow) => r.bout.cardSegment === "main";
  const mainStarted = rows.some((r) => isMain(r) && (r.confirmed || ended(r)));
  const prelimsOnAir =
    !over && !mainStarted && rows.some((r) => !isMain(r) && r.state !== "finished");
  const group = (r: LiveRow) => (isMain(r) === prelimsOnAir ? 1 : 0);
  const sorted = [...rows].sort((a, b) => {
    const g = group(a) - group(b);
    if (g !== 0) return g;
    // Same group: bout_order ascending is the running order backwards.
    return b.position - a.position;
  });
  return liftOnNow(sorted);
}

/** The block a row is listed in: the page's cardGroups key (an unknown segment goes with the main card). */
function blockOf(row: LiveRow): string {
  const segment = row.bout.cardSegment;
  return segment === "prelims" || segment === "early_prelims" ? segment : "main";
}

const ON_NOW = (row: LiveRow) => row.state === "live" || row.state === "next";

/**
 * s22 (the owner, 3-dic, «en móvil tiene que quedar muy bien estructurado»):
 * inside its block (each run of the same slot, as the page cuts them), the
 * fight on or up next (state live/next) goes FIRST, so on the phone it is not
 * found under the pending ones; the rest of the block keeps its order. Only
 * within its run: the blocks themselves never move.
 */
function liftOnNow(rows: LiveRow[]): LiveRow[] {
  const out: LiveRow[] = [];
  let start = 0;
  while (start < rows.length) {
    let end = start + 1;
    while (end < rows.length && blockOf(rows[end]) === blockOf(rows[start])) end++;
    const run = rows.slice(start, end);
    out.push(...run.filter(ON_NOW), ...run.filter((r) => !ON_NOW(r)));
    start = end;
  }
  return out;
}

// ── Texts ───────────────────────────────────────────────────────────────────

function vs(b: EventBout): string {
  return `${last(b.red.name)} vs. ${last(b.blue.name)}`;
}

/** «1.er», «2.º», «3.er», «4.º», «5.º». */
function roundOrdinal(n: number): string {
  return `${n}.${n === 1 || n === 3 ? "er" : "º"}`;
}

/** The headline of the fight on (or just closed), from its live numbers. */
function statsHeadline(row: LiveRow, stats: LiveFightStats | undefined): LiveHeadline | null {
  const { red, blue } = row.bout;
  const r = red.id != null ? stats?.byFighter[String(red.id)] : undefined;
  const b = blue.id != null ? stats?.byFighter[String(blue.id)] : undefined;
  if (r?.ssl == null || b?.ssl == null) return null;
  const hi = Math.max(r.ssl, b.ssl);
  const lo = Math.min(r.ssl, b.ssl);
  const strikes = r.ssl === b.ssl ? null : r.ssl > b.ssl ? last(red.name) : last(blue.name);
  const rc = r.ctrl ?? 0;
  const bc = b.ctrl ?? 0;
  const control = rc === bc ? null : rc > bc ? { name: last(red.name), s: rc } : { name: last(blue.name), s: bc };
  const small = !control
    ? null
    : control.name === strikes
      ? `También manda en el control: ${formatControlTime(control.s)}.`
      : `${control.name} suma ${formatControlTime(control.s)} de control.`;
  return {
    lead: strikes ? `${strikes} va por delante en golpes significativos:` : "Igualados en golpes significativos:",
    strong: `${hi} a ${lo}`,
    small,
  };
}

/**
 * mainResultHeadline split so the sentence ends on the strong part. [t6-4]
 * Mejora 4: with the samples of every round, the sentence that best tells the
 * fight (resultStory) is added and its figure becomes the strong part.
 */
function resultHeadline(b: EventBout, samples: readonly FightTimelineSample[] = []): LiveHeadline {
  const h = mainResultHeadline(b);
  if (!h) return { lead: vs(b), strong: null, small: null };
  const story = storyOf(b, samples);
  if (story) {
    const lead = `${h.pre}${h.figure}${h.post}`.trim();
    return { lead: `${lead}${story.text}`, strong: story.strong, ...(story.tail ? { tail: story.tail } : {}), small: h.lede || null };
  }
  const strong = `${h.figure}${h.post}`.trim();
  return { lead: h.pre.trim(), strong: strong || null, small: h.lede || null };
}

function storyOf(b: EventBout, samples: readonly FightTimelineSample[]) {
  const winner = b.winnerId == null ? null : b.winnerId === b.red.id ? "red" : b.winnerId === b.blue.id ? "blue" : null;
  if (!winner || b.endRound == null) return null;
  return resultStory({
    winner,
    method: b.method,
    endRound: b.endRound,
    calls: closedRoundCalls(samples, b.red.id, b.blue.id, b.endRound),
    redName: b.red.name,
    blueName: b.blue.name,
  });
}

/** «entre»: the last result, and whether the bookmakers' favourite fell. */
function lastResultHeadline(row: LiveRow): LiveHeadline {
  const { bout, outcome, pick } = row;
  if ((outcome === "red" || outcome === "blue") && pick.kind === "fav" && pick.hit != null) {
    const w = last(outcome === "red" ? bout.red.name : bout.blue.name);
    const l = last(outcome === "red" ? bout.blue.name : bout.red.name);
    const fav = favoriteWord(bout);
    return pick.hit
      ? { lead: `${w} gana a ${l} y cumple como ${fav} de las casas, con un`, strong: `${pick.pct} %`, small: null }
      : {
          lead: `${w} gana a ${l} y cae ${fav === "favorita" ? "la" : "el"} ${fav}: las casas daban a ${last(pick.name)} un`,
          strong: `${pick.pct} %`,
          small: null,
        };
  }
  return resultHeadline(bout);
}

function previaHeadline(rows: LiveRow[]): LiveHeadline {
  let top: { row: LiveRow; pct: number; corner: "red" | "blue"; name: string } | null = null;
  for (const row of rows) {
    const p = row.pick;
    if (p.kind === "fav" && (top == null || p.pct > top.pct)) {
      top = { row, pct: p.pct, corner: p.corner, name: p.name };
    }
  }
  if (!top) {
    return { lead: "En la cartelera,", strong: `${rows.length} combate${rows.length === 1 ? "" : "s"}`, small: null };
  }
  const under = top.corner === "red" ? top.row.bout.blue : top.row.bout.red;
  return {
    lead: "Las casas ven más claro a",
    strong: last(top.name),
    small: `${top.pct} % ante ${last(under.name)}.`,
  };
}

function previaMessage(times: LiveEventTimes, now: Date): string {
  const first = slotStart(null, times);
  // The window is open but nothing is on yet (walkouts, a delay): no start
  // time that has already gone by.
  if (first && first.getTime() <= now.getTime()) return "La velada está a punto de empezar.";
  const days = diasHastaLaVelada(times, now);
  const day = days === 0 ? " hoy" : days === 1 ? " mañana" : "";
  return `La velada empieza${day}${first ? ` a las ${HOUR.format(first)}` : ""}.`;
}

function resultMessage(row: LiveRow): string {
  const { bout, outcome, pick } = row;
  const how = methodWords(bout.method);
  const tail = [
    how ? ` por ${how}` : "",
    bout.endRound != null ? `, asalto ${bout.endRound}` : "",
    bout.endTime ? `, ${bout.endTime}` : "",
  ].join("");
  if (outcome === "red" || outcome === "blue") {
    const w = outcome === "red" ? bout.red.name : bout.blue.name;
    const l = outcome === "red" ? bout.blue.name : bout.red.name;
    const market =
      pick.kind === "fav" && pick.hit != null
        ? pick.hit
          ? " Ganó el favorito de las casas."
          : " Perdió el favorito de las casas."
        : "";
    return `Resultado provisional: ${w} gana a ${l}${tail}.${market}`;
  }
  if (outcome === "nc") {
    return `Resultado provisional: el combate entre ${bout.red.name} y ${bout.blue.name} queda sin resultado.`;
  }
  return `Resultado provisional: ${bout.red.name} y ${bout.blue.name} empatan${tail}.`;
}

function entreMessage(next: LiveRow | null, times: LiveEventTimes, now: Date): string {
  if (!next) return "Entre combates.";
  const start = slotStart(next.bout.cardSegment, times);
  const at = start && start.getTime() > now.getTime() ? `, a las ${HOUR.format(start)}` : "";
  return `Entre combates. Siguiente: ${next.bout.red.name} contra ${next.bout.blue.name}${at}.`;
}

// ── The view ────────────────────────────────────────────────────────────────

/**
 * D9b (the owner, 6-dic): the instant «resultado» gives way, unless ESPN
 * confirms the next fight first. ~5 min from the end (ESPN's, or the end of
 * the last scheduled round when that came first: a slow decision does not
 * stretch it), but never under 3 min after the winner (the first `post`;
 * without one, ESPN's end): a decision's Final can come 12,5 min after the
 * bell, and 5 min from the bell alone would never show it.
 */
export function resultUntil(endedAt: Date, lastRoundEndAt: Date | null, postAt: Date | null): number {
  const end = Math.min(endedAt.getTime(), lastRoundEndAt?.getTime() ?? Infinity);
  const winner = Math.max(endedAt.getTime(), postAt?.getTime() ?? -Infinity);
  return Math.max(end + RESULT_MAX_MS, winner + RESULT_MIN_AFTER_WINNER_MS);
}

/** The rounds a fight is scheduled for: the base's, else 5 for the main event or a title fight, else 3 (as live-head). */
function scheduledRoundsOf(bout: EventBout, main: EventBout | null): number {
  const n = bout.scheduledRounds;
  if (n != null && n > 0) return n;
  return (main != null && main.fightId === bout.fightId) || bout.isTitleFight ? 5 : 3;
}

/** The fight after `lastEnded`: the next one, else the first pending one later in the running order. */
function nextAfter(byPosition: LiveRow[], lastEnded: LiveRow): LiveRow | null {
  return (
    byPosition.find((r) => r.state === "next") ??
    byPosition.find((r) => r.state === "pending" && r.position > lastEnded.position) ??
    null
  );
}

/**
 * The fight «sellando» / «resultado» / «entre» are about, NOT by the running
 * order (UFC reshuffles a card, the stored order can lag): any sealing fight
 * first (the latest to end); otherwise the finished one ESPN closed last;
 * only with no end time at all, the last ended one in the running order. A
 * fight later in the order with no end time (its result was written with no
 * ESPN sample) still beats an earlier timed one: nothing says it is older.
 */
function lastEndedRow(byPosition: LiveRow[]): LiveRow | null {
  const endedRows = byPosition.filter(ended);
  if (endedRows.length === 0) return null;
  const latest = (rs: LiveRow[]) =>
    rs.reduce((a, b) =>
      (b.endedAt?.getTime() ?? -Infinity) >= (a.endedAt?.getTime() ?? -Infinity) ? b : a,
    );
  const sealing = endedRows.filter((r) => r.state === "sealing");
  if (sealing.length > 0) return latest(sealing);
  const byOrder = endedRows[endedRows.length - 1];
  const timed = endedRows.filter((r) => r.endedAt != null);
  if (timed.length === 0) return byOrder;
  const lastTimed = latest(timed);
  return byOrder.endedAt == null && byOrder.position > lastTimed.position ? byOrder : lastTimed;
}

const SIN: LiveView = {
  state: "sin",
  focus: null,
  rows: [],
  resolved: 0,
  total: 0,
  tally: null,
  headline: { lead: "Ahora no hay", strong: "velada en directo", small: null },
  srMessage: "Ahora no hay velada en directo.",
  refreshSeconds: null,
};

export function buildLiveView(s: LiveSnapshot, now: Date = s.now): LiveView {
  const { candidate, event, phase } = s;
  if (!candidate || !event) return SIN;

  const mainBout = mainBoutOf(event.bouts);
  const rounds = new Map(event.bouts.map((b) => [b.fightId, scheduledRoundsOf(b, mainBout)]));
  const signals = liveSignals(s.liveStats.values(), s.sampleSeries, now, rounds);
  // The same «over» as page.tsx: a main event still sealing keeps it live.
  const over = isMainEventFinished(event.bouts, signals.closedIds);
  if (phase === "none" && !over) return SIN;

  const states = computeBoutStates(
    event.bouts,
    over ? "none" : phase,
    candidate,
    now,
    signals.closedIds,
    signals.inProgressIds,
    signals.endedAt,
    signals.lastRoundWait,
  );
  const place = positions(event.bouts);
  const total = event.bouts.length;

  const rows: LiveRow[] = event.bouts.map((bout) => {
    const computed = states.get(bout.fightId) ?? "pending";
    const confirmed = computed === "live" && signals.inProgressIds.has(bout.fightId);
    const wait = computed === "sealing" ? signals.lastRoundWait.get(bout.fightId) : undefined;
    // Amendment 2: a deduced «live» is the next fight, not «En curso».
    const state = computed === "live" && !confirmed ? "next" : computed;
    return {
      bout,
      state,
      confirmed,
      outcome: boutOutcome({
        winnerId: bout.winnerId,
        method: bout.method,
        redId: bout.red.id,
        blueId: bout.blue.id,
      }),
      pick: cardPick(bout),
      position: place.get(bout.fightId) ?? total,
      total,
      clock: confirmed ? (s.liveStats.get(bout.fightId)?.displayClock ?? null) : null,
      endedAt: signals.endedAt.get(bout.fightId) ?? null,
      status: confirmed ? (s.liveStats.get(bout.fightId)?.statusName ?? null) : null,
      lastRound: wait ? { round: wait.round, judges: wait.judges } : null,
      ...(confirmed &&
      stoppageHeld(s.sampleSeries.get(bout.fightId) ?? [], now, s.liveStats.get(bout.fightId)?.updatedAt)
        ? { stopped: true as const }
        : {}),
    };
  });

  const ordered = cardOrder(rows, over);
  // «Fights with a result» (the contract): a D8 fight closed with no winner
  // nor method is «Finalizada · Sin ganador aún», not resolved.
  const resolved = rows.filter((r) => r.outcome != null).length;
  const base = { rows: ordered, resolved, total, tally: favoriteTally(event.bouts) };
  const byPosition = [...rows].sort((a, b) => a.position - b.position);

  const view = (
    state: LivePageState,
    focus: LiveRow | null,
    headline: LiveHeadline,
    srMessage: string,
    refreshSeconds: LiveView["refreshSeconds"],
  ): LiveView => ({ state, focus, ...base, headline, srMessage, refreshSeconds });

  if (over) {
    const main = mainBoutOf(event.bouts);
    const focus = rows.find((r) => r.bout === main) ?? null;
    return view(
      "terminado",
      focus,
      focus
        ? resultHeadline(focus.bout, s.sampleSeries.get(focus.bout.fightId))
        : { lead: "Velada terminada", strong: null, small: null },
      `Velada terminada: ${resolved} de ${total} combates resueltos.`,
      null,
    );
  }

  if (phase === "pre") {
    const opener = byPosition.find((r) => !ended(r)) ?? null;
    return view("previa", opener, previaHeadline(rows), previaMessage(candidate, now), 90);
  }

  // Phase «live» from here on.
  const onAir = byPosition.filter((r) => r.confirmed);
  if (onAir.length > 0) {
    // Two confirmed at once would be an ESPN glitch: the later one is the fight on.
    const focus = onAir[onAir.length - 1];
    return view(
      "combate",
      focus,
      statsHeadline(focus, s.liveStats.get(focus.bout.fightId)) ?? {
        lead: "En curso:",
        strong: vs(focus.bout),
        small: null,
      },
      `En curso: ${focus.bout.red.name} contra ${focus.bout.blue.name}.`,
      20,
    );
  }

  const lastEnded = lastEndedRow(byPosition);
  if (!lastEnded) {
    const opener = byPosition.find((r) => !ended(r)) ?? null;
    return view("previa", opener, previaHeadline(rows), previaMessage(candidate, now), 20);
  }

  if (lastEnded.state === "sealing") {
    const stats = s.liveStats.get(lastEnded.bout.fightId);
    const numbers = statsHeadline(lastEnded, stats);
    // After the prefix, «Igualados …» goes in lower case; a surname never does.
    const lead = (text: string) =>
      stats?.period
        ? `Al final del ${roundOrdinal(stats.period)} asalto, ${text.replace(/^Igualados /, "igualados ")}`
        : text;
    const wait = lastEnded.lastRound ?? null;
    const title = sealingTitle(lastEnded);
    const headline = numbers
      ? { ...numbers, lead: lead(numbers.lead) }
      : { lead: `${title}:`, strong: vs(lastEnded.bout), small: null };
    return view(
      "sellando",
      lastEnded,
      headline,
      // 5-dic: a decision's Final came 12,5 min after the bell, not «uno o dos minutos»;
      // 6-dic: the owner's «Esperando al ganador» (option 3 of directo-1-sellando);
      // 7-dic [b-jueces]: at the end of the last round, which round, and the judges when it went the distance.
      `${wait ? `Fin del ${roundOrdinal(wait.round)} asalto` : "Combate terminado"}. ${title}: ` +
        (wait?.judges ? "ESPN aún no publica el ganador." : "ESPN puede tardar varios minutos en darlo."),
      20,
    );
  }

  // D9b: the result stays until the next fight is confirmed (handled above) or
  // resultUntil(); with no known end, until the next one.
  const id = lastEnded.bout.fightId;
  const fresh =
    lastEnded.endedAt == null ||
    now.getTime() <
      resultUntil(lastEnded.endedAt, signals.lastRoundEndAt.get(id) ?? null, signals.postAt.get(id) ?? null);
  const next = nextAfter(byPosition, lastEnded);
  if (lastEnded.outcome != null && fresh) {
    return {
      ...view(
        "resultado",
        lastEnded,
        resultHeadline(lastEnded.bout, s.sampleSeries.get(id)),
        resultMessage(lastEnded),
        20,
      ),
      upNext: next,
    };
  }

  const headline =
    lastEnded.outcome != null
      ? lastResultHeadline(lastEnded)
      : next
        ? { lead: "Siguiente:", strong: vs(next.bout), small: null }
        : { lead: "Entre combates", strong: null, small: null };
  return view("entre", next, headline, entreMessage(next, candidate, now), 20);
}
