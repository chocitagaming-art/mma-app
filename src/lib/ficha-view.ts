import type { FightResult } from "@/components/broadcast/result-mark";
import { displayLastName } from "@/lib/fight-headline";
import type { FinishHighlights } from "@/lib/fighter-highlights";
import { formatDate } from "@/lib/format";
import type { FigureTone } from "@/lib/headline-segs";
import { SKILL_AXES, SKILL_DIVISION_LABELS, type SkillRadarEntry } from "@/lib/skill-radar";
import type { FighterHistoryItem, FighterRateStats } from "@/lib/types";

// The fighter page in the Retransmisión design (s22, tanda 4, «ficha-orden»,
// final/ficha.html): what it WRITES from the data. Pure, so the rules have tests
// (ficha-view.test.ts). Each block returns null when there is nothing to say,
// and the page draws its empty state: a debutant never gets a row of zeros.

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** The calendar day of a DATE column, whatever shape pg handed it in. */
function parts(value: string | Date | null | undefined): { y: number; m: number } | null {
  if (!value) return null;
  const iso = typeof value === "string" ? value.slice(0, 10) : null;
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { y: Number(iso.slice(0, 4)), m: Number(iso.slice(5, 7)) - 1 };
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : { y: date.getFullYear(), m: date.getMonth() };
}

/** «feb 25»: the short date under a square of the streak. */
function shortMonthYear(value: string | Date | null | undefined): string {
  const p = parts(value);
  return p ? `${MONTHS[p.m].slice(0, 3)} ${String(p.y).slice(2)}` : "";
}

function monthOfYear(value: string | Date | null | undefined): string | null {
  const p = parts(value);
  return p ? `${MONTHS[p.m]} de ${p.y}` : null;
}

/** «A, B y C», with «e» before an «i» sound («du Plessis e Imavov»). */
export function listEs(items: string[]): string {
  if (items.length < 2) return items.join("");
  const last = items[items.length - 1];
  const and = /^h?i(?![aeou])/i.test(last) ? "e" : "y";
  return `${items.slice(0, -1).join(", ")} ${and} ${last}`;
}

const RESULT_WORD: Record<FightResult, string> = {
  win: "Victoria",
  loss: "Derrota",
  draw: "Empate",
  nc: "Sin resultado",
};

export type RachaSquare = { result: FightResult; short: string; label: string };
export type Racha = {
  count: number;
  kind: "win" | "loss" | null;
  /** «derrotas seguidas», «victoria»… what goes next to the XL figure. */
  words: string;
  /** Up to five, NEWEST FIRST: drawn on the left (DESIGN.md §6). */
  squares: RachaSquare[];
  text: string;
};

/**
 * A draw with no method is a row whose result nobody recorded (a booked bout, or
 * an ESPN row with its data missing), not a draw. One rule for the streak, the
 * history's headline, its squares and the mark of its rows.
 */
export const isFought = (fight: Pick<FighterHistoryItem, "result" | "method">) =>
  !(fight.result === "draw" && fight.method === null);

/**
 * The streak of the presentation, over the UFC fights (the owner's note,
 * 28-nov: the streak counts the UFC only). null with no fight: the empty state.
 */
export function buildRacha(history: FighterHistoryItem[]): Racha | null {
  const fought = history.filter(isFought);
  if (fought.length === 0) return null;

  const first = fought[0].result;
  const kind = first === "win" || first === "loss" ? first : null;
  let count = 0;
  if (kind) while (count < fought.length && fought[count].result === kind) count++;

  const noun = kind === "loss" ? "derrota" : "victoria";
  const words = kind === null ? "" : count > 1 ? `${noun}s seguidas` : noun;

  const squares = fought.slice(0, 5).map((fight) => ({
    result: fight.result,
    short: shortMonthYear(fight.eventDate),
    label: `${RESULT_WORD[fight.result]} ante ${fight.opponentName ?? "rival desconocido"}${
      fight.eventDate ? `, ${formatDate(fight.eventDate)}` : ""
    }`,
  }));

  let text = "";
  if (kind) {
    const run = fought.slice(0, count);
    const since = monthOfYear(run[run.length - 1].eventDate);
    const names = run
      .slice()
      .reverse()
      .map((fight) => displayLastName(fight.opponentName) || "rival desconocido");
    text = since ? `Desde ${since}: ${listEs(names)}.` : `${listEs(names)}.`;
    const other = fought.slice(count).find((fight) => fight.result === (kind === "win" ? "loss" : "win"));
    if (other) {
      const when = monthOfYear(other.eventDate);
      text += ` La última ${kind === "win" ? "derrota" : "victoria"}, ante ${other.opponentName ?? "rival desconocido"}${
        when ? ` (${when})` : ""
      }.`;
    }
  }
  return { count, kind, words, squares, text };
}

/** `tone`: «entonación» B (lib/headline-segs.ts); without it the figure is the key one (red). */
export type Headline = { pre?: string; figure: number | string; text: string; tail?: string; tone?: FigureTone };

/** «Cómo gana»: the main way of winning over the CAREER, or null if unknown. */
export function finishHeadline(highlights: FinishHighlights, careerWins: number): Headline | null {
  const { winsByKo: ko, winsBySubmission: sub } = highlights;
  if (ko == null || sub == null || careerWins <= 0) return null;
  const dec = Math.max(careerWins - ko - sub, 0);
  const options = [
    { figure: ko, how: "por KO", other: sub === 0 ? "Ninguna por sumisión" : undefined },
    { figure: sub, how: "por sumisión", other: ko === 0 ? "Ninguna por KO" : undefined },
    { figure: dec, how: "a los puntos", other: undefined },
  ].sort((a, b) => b.figure - a.figure);
  const top = options[0];
  // «1 de sus 1 victorias»: with only one, the words are the figure.
  if (careerWins === 1) return { figure: "Su única", text: `victoria, ${top.how}` };
  const out: Headline = { figure: top.figure, text: `de sus ${careerWins} victorias, ${top.how}` };
  if (top.other) out.tail = top.other;
  return out;
}

const es2 = (value: number) => value.toFixed(2).replace(".", ",");

/** «Perfil de rendimiento»: strikes landed vs absorbed per minute, UFC only.
 *  `received` (d-7 «A + C»): the absorbed per minute apart, the blue figure of
 *  «y recibe 3,05» (the other side of the duel). */
export function performanceHeadline(
  rate: Pick<FighterRateStats, "slpm" | "sapm" | "timedFightsCount">,
): (Headline & { received: string }) | null {
  if (rate.timedFightsCount <= 0) return null;
  return {
    pre: "Conecta",
    figure: es2(rate.slpm),
    text: `golpes significativos por minuto y recibe ${es2(rate.sapm)}`,
    received: es2(rate.sapm),
  };
}

/** d-7 «A + C» (D6): a percentile from 50 up is his strength (red); under 50, grey. */
export function percentileTone(value: number): "key" | "plain" {
  return value >= 50 ? "key" : "plain";
}

/**
 * «Historial»: title fights among the last ten, or the wins among them. Only
 * the UFC belt is «el título» [b-regionales]: the regional belts of the ESPN
 * rows («Título LFA» on their plate) are not counted. Fights with no recorded
 * result are skipped, and then the headline says so.
 */
export function historyHeadline(fullHistory: FighterHistoryItem[]): Headline | null {
  const last = fullHistory.filter(isFought).slice(0, 10);
  if (last.length === 0) return null;
  const gaps = fullHistory.slice(0, 10).some((fight) => !isFought(fight));
  const known = gaps ? " con resultado conocido" : "";
  const only = last.length === 1;
  const titles = last.filter((fight) => fight.isTitleFight && fight.origin !== "espn").length;
  if (titles > 0) {
    // Title fights are about belts: gold.
    const text = only
      ? `pelea${known || " registrada"}, y fue por el título`
      : `de sus últimas ${last.length} peleas${known} ${titles === 1 ? "fue" : "fueron"} por el título`;
    return { figure: titles, text, tone: "belt" };
  }
  const wins = last.filter((fight) => fight.result === "win").length;
  const where = only ? `su única pelea${known || " registrada"}` : `sus últimas ${last.length} peleas${known}`;
  return { figure: wins, text: `${wins === 1 ? "victoria" : "victorias"} en ${where}` };
}

export type FighterPercentiles = {
  divisionLabel: string;
  axes: { key: string; label: string; value: number }[];
};

// «Striking» is «Golpeo» on the fighter page, as in the radar of the fight page
// in the new design (retransmision.css §17).
const AXIS_LABEL: Record<string, string> = { striking: "Golpeo" };

/** The five percentiles of the fighter against his division, or null. */
export function fighterPercentiles(entries: SkillRadarEntry[], fighterId: number): FighterPercentiles | null {
  const entry = entries.find((candidate) => candidate.fighterId === fighterId);
  if (!entry) return null;
  return {
    divisionLabel: SKILL_DIVISION_LABELS[entry.division] ?? entry.division,
    axes: SKILL_AXES.map(({ key, label }) => ({ key, label: AXIS_LABEL[key] ?? label, value: entry.axes[key] })),
  };
}
