import { EARLY_PRELIMS_LABEL, type BoutSection } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import { mainBoutOf } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { boutOutcome } from "@/lib/fight-result";
import {
  brierOf,
  buildForecastBlock,
  confidenceTier,
  favoriteOf,
  type ConfidenceTier,
  type Corner,
  type EventForecasts,
  type ForecastLine,
} from "@/lib/forecasts";
import { firstSegmentStart, type LiveEventTimes } from "@/lib/live-event";
import { modelTally, type TallyRow } from "@/lib/model-tally";
import { marketFavorite } from "@/lib/odds";
import type { FightPreview } from "@/lib/previews";
import type { EventBout } from "@/lib/types";
import { HORA_CORTE_MADRUGADA, diaLogicoDeVelada, diasHastaLaVelada } from "@/lib/ufc-today";

// [d-20] «La sala»: /en-vivo with no event (phase 1 of the mock-up approved on
// 8-dic-2026, maqueta-envivo). The page stops looking like the home: a short
// head («Se enciende sola el sábado a las 23:00», the countdown, the next main
// event's faces) and, under it, what TODAY is for:
//   · «revive» (3 days or more to the night, Sunday to Wednesday for a
//     Saturday): «Así acabó la última», the last night told as the live page
//     tells it (its figures, the main event's film, the model's hits);
//   · «semana» (2 days or fewer: Thursday and Friday): the next night's week
//     (press conference, face-off, weigh-in), its schedule in Spain's time,
//     where to watch it and the model's preview of each fight.
// The days are counted on Spain's LOGICAL day of the night (diasHastaLaVelada:
// the 03:00 main event of a Las Vegas card is still «Saturday»).
// Pure: the data in, what to draw out (components/live/live-idle.tsx draws it).

export type SalaPhase = "revive" | "semana";

/** From this many days to the night (inclusive) the room is the week of the night. */
export const SEMANA_FROM_DAYS = 2;

function daysLeft(times: LiveEventTimes | null, now: Date): number | null {
  return times ? diasHastaLaVelada(times, now) : null;
}

export function salaPhase(times: LiveEventTimes | null, now: Date): SalaPhase {
  const days = daysLeft(times, now);
  return days != null && days >= 0 && days <= SEMANA_FROM_DAYS ? "semana" : "revive";
}

/**
 * [d-20] The day before the night and the night's own day («Pesaje y
 * pronóstico»): the ONE threshold of the h1, the week's block title, the
 * weigh-in first and the preview as cards (components/live/live-idle.tsx).
 */
export function salaPesaje(times: LiveEventTimes | null, now: Date): boolean {
  if (salaPhase(times, now) !== "semana") return false;
  const days = daysLeft(times, now);
  return days != null && days <= 1;
}

/**
 * What the room shows in «revive»: with the replay on the page (the card's
 * record per round was read, so live-idle draws «Revive la última») its name;
 * without it, only the recap («Así acabó la última»). The page knows it
 * (reviveCard's result), so it is passed in: this stays pure.
 */
export type SalaOptions = { replay?: boolean };
const reviveWhat = (opts: SalaOptions) => (opts.replay ? "Revive la última" : "Así acabó la última");

/** The h1's second line: what the room is today. */
export function salaTitle(times: LiveEventTimes | null, now: Date, opts: SalaOptions = {}): string {
  if (salaPhase(times, now) === "revive") return reviveWhat(opts);
  return salaPesaje(times, now) ? "Pesaje y pronóstico" : "Semana de la velada";
}

const MADRID = "Europe/Madrid";
const WEEKDAY = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, weekday: "long" });
const HOUR = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const SHORT_DAY = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, weekday: "short", day: "numeric" });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «a las 23:00», «a la 01:00» (RAE: «a la una»). */
function atHour(hour: string): string {
  return hour.startsWith("01:") ? `a la ${hour}` : `a las ${hour}`;
}

const DAY_MS = 86_400_000;
const WEEKDAY_UTC = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "long" });
const WEEKDAY_SHORT_UTC = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "short" });
const DAY_OF_MONTH_UTC = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", day: "numeric" });
const MONTH_UTC = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", month: "long" });

export type SalaLights = { day: string; hour: string; text: string };

/** Beyond this many days the night is not «this week»: its text carries the date, and no strip. */
export const SALA_WEEK_MAX_DAYS = 6;

const DAY_OF_MONTH = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, day: "numeric" });
const MONTH = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, month: "long" });

/** Before 06:00 in Madrid the start belongs to the night before (lib/ufc-today.ts, /ufc-hoy). */
function isMadrugada(hour: string): boolean {
  return Number(hour.slice(0, 2)) < HORA_CORTE_MADRUGADA;
}

/**
 * When the page turns into the live one by itself: the first segment's start,
 * in Spain's time. The day is the night's LOGICAL day, as the strip and the
 * countdown name it: a 02:00 start on Sunday is «en la madrugada del sábado al
 * domingo, a las 02:00», never «el domingo». With `now` and the night more
 * than a week away the text carries its date («el sábado 16 de enero a las
 * 23:00»), so it is not read as this Saturday. Null with no time: never a guess.
 */
export function salaLights(times: LiveEventTimes | null, now?: Date): SalaLights | null {
  const first = times ? firstSegmentStart(times) : null;
  if (!first || !times) return null;
  const hour = HOUR.format(first);
  const key = diaLogicoDeVelada(times);
  const day = key ? WEEKDAY_UTC.format(new Date(`${key}T00:00:00Z`)) : WEEKDAY.format(first);
  const days = now ? diasHastaLaVelada(times, now) : null;
  const far = days != null && days > SALA_WEEK_MAX_DAYS;
  if (!isMadrugada(hour)) {
    const date = far ? ` ${DAY_OF_MONTH.format(first)} de ${MONTH.format(first)}` : "";
    return { day, hour, text: `el ${day}${date} ${atHour(hour)}` };
  }
  const civil = WEEKDAY.format(first);
  if (!far || !key) return { day, hour, text: `en la madrugada del ${day} al ${civil}, ${atHour(hour)}` };
  const eve = new Date(`${key}T12:00:00Z`);
  const eveMonth = MONTH_UTC.format(eve);
  const month = MONTH.format(first);
  const eveDate = `${DAY_OF_MONTH_UTC.format(eve)}${eveMonth === month ? "" : ` de ${eveMonth}`}`;
  return {
    day,
    hour,
    text: `en la madrugada del ${day} ${eveDate} al ${civil} ${DAY_OF_MONTH.format(first)} de ${month}, ${atHour(hour)}`,
  };
}

export type SalaDay = { key: string; day: string; what: string; today: boolean };

/**
 * The strip of four days under the head (the mock-up's «semana»): what the
 * room shows each day, named from the night's own logical day (a Saturday
 * night: Dom-mié, Jueves, Viernes, Sábado), today marked.
 */
export function salaWeek(times: LiveEventTimes | null, now: Date, opts: SalaOptions = {}): SalaDay[] {
  const key = times ? diaLogicoDeVelada(times) : null;
  if (!key || !times) return [];
  const days = daysLeft(times, now);
  // A night more than a week away: the strip's «Hoy» would put it this week.
  if (days != null && days > SALA_WEEK_MAX_DAYS) return [];
  const night = Date.parse(`${key}T00:00:00Z`);
  const at = (d: number) => new Date(night - d * DAY_MS);
  const short = (d: number) => cap(WEEKDAY_SHORT_UTC.format(at(d)).replace(".", "").slice(0, 3));
  const long = (d: number) => cap(WEEKDAY_UTC.format(at(d)));
  const lights = salaLights(times);
  const live = lights
    ? `Directo, desde ${lights.hour.startsWith("01:") ? "la" : "las"} ${lights.hour}${isMadrugada(lights.hour) ? ` del ${WEEKDAY.format(firstSegmentStart(times)!)}` : ""}`
    : "Directo";
  const reviveToday = days != null && days >= 3;
  return [
    // Today, the same words as the h1; on the other days, the mock-up's name for those days (the owner, 8-dec).
    { key: "revive", day: `${short(6)}-${short(3).toLowerCase()}`, what: reviveToday ? reviveWhat(opts) : "Revive la última", today: reviveToday },
    { key: "semana", day: long(2), what: "Semana de la velada", today: days === 2 },
    { key: "pesaje", day: long(1), what: "Pesaje y pronóstico", today: days === 1 },
    { key: "directo", day: long(0), what: live, today: days === 0 },
  ];
}

// ── The schedule ─────────────────────────────────────────────────────────────

export type ScheduleBout = { fightId: number; red: string; blue: string; main: boolean; rounds: number | null };
export type ScheduleCard = {
  key: string;
  label: string;
  /** «23:00» in Madrid, null without the segment's time. */
  hour: string | null;
  /** «Sáb 12». */
  day: string | null;
  main: boolean;
  bouts: ScheduleBout[];
};

const SEGMENT: Record<string, { label: string; time: keyof LiveEventTimes }> = {
  early_prelims: { label: EARLY_PRELIMS_LABEL, time: "earlyPrelimsTime" },
  prelims: { label: "Preliminares", time: "prelimsTime" },
  main: { label: "Cartelera estelar", time: "startTime" },
};
const EARLIEST_FIRST = ["early_prelims", "prelims", "main"];

const surname = (name: string) => displayLastName(name) || name;

/** The segment's own label («Preliminares tempranas»…), else the section's. */
export function segmentLabel(section: Pick<BoutSection, "key" | "label">): string {
  return SEGMENT[section.key]?.label ?? section.label;
}

/**
 * When a segment of the card starts (a real instant, never a guess): its own
 * column, or for a card with no segments («cartelera») the first segment's.
 */
export function segmentStart(key: string, times: LiveEventTimes): Date | null {
  const seg = SEGMENT[key];
  return seg ? parseEventTimestamp(times[seg.time]) : key === "cartelera" ? firstSegmentStart(times) : null;
}

/** The card's sections with fights, earliest segment first (the schedule's order, and the .ics's). */
export function sectionsEarliestFirst(sections: BoutSection[]): BoutSection[] {
  const order = (key: string) => {
    const i = EARLIEST_FIRST.indexOf(key);
    return i < 0 ? EARLIEST_FIRST.length : i;
  };
  return [...sections].filter((s) => s.bouts.length > 0).sort((a, b) => order(a.key) - order(b.key));
}

/**
 * [d-20] A segment's start in Spain's time («23:00»), null without it: the
 * schedule's hour, and the replay's card groups (lib/live-revive-card.ts).
 */
export function segmentHour(key: string, times: LiveEventTimes): string | null {
  const at = segmentStart(key, times);
  return at ? HOUR.format(at) : null;
}

/** The schedule by segments, earliest first, each with its hour and day in Spain. */
export function scheduleCards(sections: BoutSection[], times: LiveEventTimes): ScheduleCard[] {
  return sectionsEarliestFirst(sections)
    .map((s) => {
      const at = segmentStart(s.key, times);
      const main = s.key === "main" || s.key === "cartelera";
      return {
        key: s.key,
        label: segmentLabel(s),
        hour: segmentHour(s.key, times),
        day: at ? cap(SHORT_DAY.format(at).replace(".", "").replace(",", "")) : null,
        main,
        bouts: s.bouts.map((b, i) => ({
          fightId: b.fightId,
          red: surname(b.red.name),
          blue: surname(b.blue.name),
          main: main && i === 0,
          rounds: b.scheduledRounds,
        })),
      };
    });
}

// ── «El modelo acertó X de N» ────────────────────────────────────────────────

export type Pip = "hit" | "miss" | "even";
export type ModelScore = {
  model: { ok: number; n: number };
  casas: { ok: number; n: number };
  pips: Pip[];
  /** [d-20] The Brier of each over its decided fights (lib/forecasts.ts brierOf); null with none. */
  brier: { model: number | null; casas: number | null };
  /** [d-20] The model and the bookmakers counted exactly the same fights (not only as many): the Brier phrase needs it. */
  sameFights: boolean;
};

function tallyRows(sections: BoutSection[]): TallyRow[] {
  return sections.flatMap((s) =>
    s.bouts.map((bout) => ({
      bout,
      outcome: boutOutcome({ winnerId: bout.winnerId, method: bout.method, redId: bout.red.id, blueId: bout.blue.id }),
    })),
  );
}

/**
 * The model's frozen forecasts against the night's results, with the
 * bookmakers' frozen ones beside it: the same rules as the event's block and
 * /en-vivo's «La noche» (lib/model-tally.ts: a draw or a no contest is out, «a
 * la par» counts and is never a hit). Null with nothing decided.
 */
export function modelScore(sections: BoutSection[], forecasts: EventForecasts): ModelScore | null {
  const rows = tallyRows(sections);
  const model = modelTally(rows, forecasts.model);
  if (model.n === 0) return null;
  const casas = modelTally(rows, forecasts.casas);
  const pips: Pip[] = [];
  for (const row of rows) {
    if (!model.hits.has(row.bout.fightId)) continue;
    const hit = model.hits.get(row.bout.fightId);
    pips.push(hit == null ? "even" : hit ? "hit" : "miss");
  }
  // brierOf counts the same fights as modelTally (lib/forecasts.ts scoreOf): its keys are the Brier's fights too.
  const sameFights = model.n === casas.n && [...model.hits.keys()].every((id) => casas.hits.has(id));
  return {
    model: { ok: model.ok, n: model.n },
    casas: { ok: casas.ok, n: casas.n },
    pips,
    brier: { model: brierOf(rows, forecasts.model), casas: brierOf(rows, forecasts.casas) },
    sameFights,
  };
}

/** «0,216»: three decimals, the Spanish comma. */
const brier3 = (b: number) => b.toFixed(3).replace(".", ",");

/**
 * [d-20] The sentence under the model's and the bookmakers' bars in «Así acabó
 * la última» (the owner's pick on maqueta-envivo, 8-dic-2026): who hit more,
 * and who was less wrong with their % (Brier: the mean of (p - outcome)²,
 * lower is better). The Brier figures are compared as they are SHOWN (three
 * decimals), so «the same» is never two different printed numbers. Null when
 * there is nothing honest to say: no bookmakers or no model counted, or the
 * two counted over different fights (9 of 14 against 9 of 12 is not a tie,
 * and 2 of 2 against 1 of 2 over fights 1-2 and 2-3 is not a head-to-head:
 * sameFights compares the fights themselves, not only how many).
 */
export function brierPhrase(score: ModelScore): string | null {
  const { model, casas, brier } = score;
  if (model.n === 0 || casas.n === 0 || model.n !== casas.n || !score.sameFights) return null;
  if (brier.model == null || brier.casas == null) return null;
  const bm = Math.round(brier.model * 1000);
  const bc = Math.round(brier.casas * 1000);
  const figures = `(Brier ${brier3(bm / 1000)} contra ${brier3(bc / 1000)})`;
  const less = `el modelo se equivocó menos con sus % ${figures}`;
  const more = `el modelo se equivocó más con sus % ${figures}`;
  if (model.ok === casas.ok) {
    if (bm === bc) return `Empate con las casas en aciertos y en Brier (${brier3(bm / 1000)}).`;
    return `Empate con las casas en aciertos, pero ${bm < bc ? less : more}.`;
  }
  const hits = model.ok > casas.ok ? "Más" : "Menos";
  const lead = `${hits} aciertos que las casas (${model.ok} contra ${casas.ok})`;
  if (bm === bc) return `${lead}, con el mismo Brier (${brier3(bm / 1000)}).`;
  // The Brier backs the hits («y además») or goes against them («pero»).
  const agrees = (model.ok > casas.ok) === (bm < bc);
  return `${lead}, ${agrees ? "y además" : "pero"} ${bm < bc ? less : more}.`;
}

// ── When the forecast was frozen ─────────────────────────────────────────────

const FROZEN_DAY = new Intl.DateTimeFormat("es-ES", { timeZone: MADRID, weekday: "short", day: "numeric", month: "short" });

/**
 * [d-20] The latest freeze of the event's frozen rows (fight_forecasts.frozen_at,
 * any source: every figure the block shows was frozen by then); null with no
 * readable mark.
 */
export function latestFrozenAt(forecasts: EventForecasts | null): string | null {
  if (!forecasts) return null;
  let latest: number | null = null;
  for (const f of [...forecasts.ours, ...forecasts.model, ...forecasts.casas]) {
    const t = f.frozenAt ? Date.parse(f.frozenAt) : Number.NaN;
    if (Number.isFinite(t) && (latest == null || t > latest)) latest = t;
  }
  return latest == null ? null : new Date(latest).toISOString();
}

/** «Guardado el vie 11 dic · 18:00 · ya no se mueve» in Spain's time; without a mark, the words of before. */
export function frozenMeta(frozenAt: string | null): string {
  const at = frozenAt ? new Date(frozenAt) : null;
  if (!at || Number.isNaN(at.getTime())) return "Guardado antes de la velada · ya no se mueve";
  const day = FROZEN_DAY.format(at).replace(/\./g, "").replace(",", "");
  return `Guardado el ${day} · ${HOUR.format(at)} · ya no se mueve`;
}

// ── The model's preview of the next card ─────────────────────────────────────

export type PreviaRow = {
  bout: EventBout;
  /** «congelado»: fight_forecasts (said before the night, it wins); «previa»: this morning's. */
  source: "congelado" | "previa";
  corner: Corner | null;
  /** The favourite's %, null behind the Pro switch. */
  pct: number | null;
  /** The red corner's % for the meter, null behind the Pro switch. */
  redPct: number | null;
  tier: ConfidenceTier;
  lowConfidence: boolean;
  /** The bookmakers' favourite (frozen, or today's odds without the margin); null without odds or behind Pro. */
  casas: { corner: Corner | null; pct: number } | null;
  /** The bookmakers back the other corner. */
  differs: boolean;
};

export type PreviaView = {
  /** EVERY row is the frozen forecast: only then the block is «El pronóstico, congelado». */
  frozen: boolean;
  /** Some rows frozen and some from this morning: a neutral title. */
  mixed: boolean;
  sections: { key: string; label: string; rows: PreviaRow[] }[];
  /** The main event's line (the first row of the first section), by surname. */
  headline: { model: string | null; casas: string | null; differs: boolean; tier: ConfidenceTier } | null;
};

function lineOf(p: number, lowConfidence: boolean) {
  const { corner, pct } = favoriteOf(p);
  return { corner, pct, tier: confidenceTier(pct, lowConfidence) };
}

/**
 * Per fight of the next card, the model's figure: the frozen one when there is
 * one (fight_forecasts always wins), else this morning's preview
 * (fight_previews); a fight with neither is left out. `pro` is the switch of
 * lib/pro.ts: on, no figure leaves the server (the favourite and the tier are
 * free, as frozenModelForClient keeps them).
 */
export function previaView(
  sections: BoutSection[],
  forecasts: EventForecasts | null,
  previews: Record<number, FightPreview>,
  pro: boolean,
): PreviaView | null {
  const block = forecasts ? buildForecastBlock(sections, forecasts) : null;
  const frozenRows = new Map(block?.sections.flatMap((s) => s.rows.map((r) => [r.bout.fightId, r] as const)) ?? []);
  let allFrozen = true;
  let anyFrozen = false;
  const out: PreviaView["sections"] = [];
  for (const s of sections) {
    const rows: PreviaRow[] = [];
    for (const bout of s.bouts) {
      const fr = frozenRows.get(bout.fightId);
      let main: { corner: Corner | null; pct: number; tier: ConfidenceTier } | null = null;
      let lowConfidence = false;
      let redP: number | null = null;
      let source: PreviaRow["source"] = "previa";
      let casasLine: ForecastLine | null = null;
      // A row of «ours» with no model under it is not the model's figure: this morning's preview instead.
      const frozenModel = fr ? (fr.source === "model" ? fr.main : fr.model) : null;
      if (fr && frozenModel) {
        const line = frozenModel;
        main = { corner: line.corner, pct: line.pct, tier: line.tier };
        lowConfidence = line.lowConfidence;
        redP = line.corner === "blue" ? 100 - line.pct : line.pct;
        source = "congelado";
        anyFrozen = true;
        casasLine = fr.casas;
      } else {
        const pv = previews[bout.fightId];
        if (!pv) continue;
        allFrozen = false;
        lowConfidence = pv.model.lowConfidence;
        main = lineOf(pv.model.redProbability, lowConfidence);
        redP = Math.round(pv.model.redProbability * 100);
      }
      let casas: PreviaRow["casas"] = casasLine ? { corner: casasLine.corner, pct: casasLine.pct } : null;
      if (!casas) {
        const market = marketFavorite(bout.oddsRed, bout.oddsBlue);
        if (market) {
          const f = favoriteOf(market.redImplied);
          casas = { corner: f.corner, pct: f.pct };
        }
      }
      // Behind Pro the bookmakers are not compared with the model at all (lib/pro.ts).
      const differs = !pro && casas != null && casas.corner != null && main.corner != null && casas.corner !== main.corner;
      rows.push({
        bout,
        source,
        corner: main.corner,
        pct: pro ? null : main.pct,
        redPct: pro ? null : redP,
        tier: main.tier,
        lowConfidence,
        casas: pro ? null : casas,
        differs,
      });
    }
    if (rows.length > 0) out.push({ key: s.key, label: s.label, rows });
  }
  if (out.length === 0) return null;
  // Review of 8-dic-2026, finding 5: the headline is the MAIN EVENT's line. It is
  // found on the whole card (mainBoutOf: its bout order, else its belt), never as
  // «the first row with a forecast»: with none for the main event that was the
  // co-main, told as «En el estelar…». No row for it → the list, no headline.
  const allBouts = sections.flatMap((s) => s.bouts);
  const mainFightId = (mainBoutOf(allBouts) ?? allBouts[0] ?? null)?.fightId;
  const first = out.flatMap((s) => s.rows).find((r) => r.bout.fightId === mainFightId) ?? null;
  return {
    frozen: allFrozen,
    mixed: anyFrozen && !allFrozen,
    sections: out,
    headline: first ? mainHeadline(first, frozenRows, pro) : null,
  };
}

function mainHeadline(
  first: PreviaRow,
  frozenRows: Map<number, { casas: ForecastLine | null }>,
  pro: boolean,
): NonNullable<PreviaView["headline"]> {
  const who = (corner: Corner | null) =>
    corner === "red" ? surname(first.bout.red.name) : corner === "blue" ? surname(first.bout.blue.name) : null;
  // Behind Pro the headline does not set the model against the bookmakers either
  // (that comparison is what lib/pro.ts keeps for Pro): no «las casas», no «coinciden».
  const firstCasas = (() => {
    if (pro) return null;
    const fr = frozenRows.get(first.bout.fightId);
    if (fr?.casas) return fr.casas.corner;
    const market = marketFavorite(first.bout.oddsRed, first.bout.oddsBlue);
    return market ? favoriteOf(market.redImplied).corner : null;
  })();
  return {
    model: who(first.corner),
    casas: who(firstCasas),
    differs: first.corner != null && firstCasas != null && first.corner !== firstCasas,
    tier: first.tier,
  };
}
