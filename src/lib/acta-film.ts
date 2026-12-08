import { methodKind } from "@/lib/event-figures";
import {
  computeGripRounds,
  fightDurationSeconds,
  roundDurationSeconds,
  type GripRoundInput,
} from "@/lib/fight-grip";
import { gripSegments, type GripSegment } from "@/lib/fight-grip-view";
import { displayLastName } from "@/lib/fight-headline";
import { formatControlTime } from "@/lib/live-stats";
import type { FightRoundStats } from "@/lib/types";

// «La pelea» (slot 5 of the fight page) for a fight WITHOUT live samples:
// «la película del acta» (owner's pick 8-dic-2026, mock-up option A
// «Retransmisión», maqueta-combate/opcion-a.html §HUECO 5). Everything comes
// from the official record per round (fight_stats_rounds, UFCStats):
//   · the reel: the scheduled rounds, the ones never fought in grey stripes,
//     and the mark of the end («KO · 2:27»);
//   · per round fought: significant strikes landed of attempted per corner,
//     who held whom (the grip as a red / nobody / blue band) and «lo que pasó»
//     (knockdowns, takedowns, submission attempts) as chips.
// It replaces the flat bar of FightGrip. Pure: the .tsx only draws (vitest runs
// in node, so any logic left in the JSX would go untested).
//
// 🪤 House words: «agarre», «sujeta». Never «control» on screen.

export type ActaFilmInput = {
  rounds: readonly FightRoundStats[];
  /** The grip per round with its nulls alive (getFightGripStats().rounds). */
  grip: readonly GripRoundInput[];
  redId: number | null;
  blueId: number | null;
  redName: string;
  blueName: string;
  winnerId: number | null;
  method: string | null;
  endRound: number | null;
  endTime: string | null;
  scheduledRounds: number | null;
};

export type ActaSeg = string | { b: string };
export type ActaCorner = "red" | "blue";

export type ActaReelSlot = {
  round: number;
  fought: boolean;
  /** 0..1 of a five-minute round that was fought. */
  share: number;
  clock: string;
  /** «KO · 2:27» on the round where it ended before the distance. */
  finish: string | null;
};

export type ActaGrip =
  | { kind: "split"; segments: GripSegment[]; label: string }
  | { kind: "unmeasured"; text: string };

export type ActaEvent = { corner: ActaCorner; segs: ActaSeg[] };

export type ActaFilmRound = {
  round: number;
  finish: string | null;
  red: { landed: number; attempted: number };
  blue: { landed: number; attempted: number };
  /** The bars' full width: the most strikes thrown by either corner in this round. */
  scale: number;
  grip: ActaGrip | null;
  events: ActaEvent[];
};

export type ActaFilmView = {
  headline: { segs: ActaSeg[]; tone: "red" | "blue" | "plain" };
  lede: ActaSeg[];
  reel: ActaReelSlot[];
  finishCorner: ActaCorner | null;
  rounds: ActaFilmRound[];
  names: { red: string; blue: string };
};

const ROUND = 300;
const MAX_ROUNDS = 5;

function cornerOf(
  winnerId: number | null,
  redId: number | null,
  blueId: number | null,
): ActaCorner | null {
  if (winnerId == null) return null;
  if (redId != null && winnerId === redId) return "red";
  if (blueId != null && winnerId === blueId) return "blue";
  return null;
}

/**
 * The record counts only when it is WHOLE (the rule of fichaFilmRoundStrikes):
 * both corners in every round from 1 to its last, and its last round is the
 * official end. Anything less is a record still being loaded → no film.
 */
function wholeRecord(
  input: ActaFilmInput,
): Map<string, FightRoundStats> | null {
  const { redId, blueId, endRound } = input;
  if (redId == null || blueId == null || endRound == null) return null;
  const cell = new Map<string, FightRoundStats>();
  for (const r of input.rounds) {
    if (r.fighterId !== redId && r.fighterId !== blueId) continue;
    if (!Number.isInteger(r.round) || r.round < 1) return null;
    cell.set(`${r.fighterId}-${r.round}`, r);
  }
  const last = Math.max(0, ...[...cell.values()].map((r) => r.round));
  if (last === 0 || last !== endRound) return null;
  for (let round = 1; round <= last; round++) {
    if (!cell.has(`${redId}-${round}`) || !cell.has(`${blueId}-${round}`))
      return null;
  }
  return cell;
}

function finishWord(kind: ReturnType<typeof methodKind>): string {
  if (kind === "ko") return "KO";
  if (kind === "sub") return "Sumisión";
  return "Final";
}

function gripOf(
  round: number,
  rows: ReturnType<typeof computeGripRounds>,
  names: { red: string; blue: string },
): ActaGrip | null {
  const row = rows.find((r) => r.round === round);
  if (!row) return null;
  if (!row.split) {
    return {
      kind: "unmeasured",
      text:
        row.unmeasured === "no-cuadra"
          ? "Los datos del agarre de este asalto no cuadran"
          : "Sin acta del agarre de este asalto",
    };
  }
  const segments = gripSegments(row.split);
  const say: Record<GripSegment["corner"], (clock: string) => string> = {
    red: (clock) => `${names.red} tuvo sujeto a ${names.blue} ${clock}`,
    nobody: (clock) => `nadie sujetó a nadie ${clock}`,
    blue: (clock) => `${names.blue} tuvo sujeto a ${names.red} ${clock}`,
  };
  return {
    kind: "split",
    segments,
    label: segments.map((s) => say[s.corner](s.clock)).join("; "),
  };
}

function eventsOf(
  red: FightRoundStats,
  blue: FightRoundStats,
  names: { red: string; blue: string },
): ActaEvent[] {
  const out: ActaEvent[] = [];
  const sides: [ActaCorner, FightRoundStats, string, string][] = [
    ["red", red, names.red, names.blue],
    ["blue", blue, names.blue, names.red],
  ];
  for (const [corner, s, me, other] of sides) {
    if (s.knockdowns > 0) {
      out.push({
        corner,
        segs: [
          `${me} tumbó a ${other} `,
          { b: s.knockdowns === 1 ? "1 vez" : `${s.knockdowns} veces` },
        ],
      });
    }
  }
  for (const [corner, s, me] of sides) {
    if (s.takedownsAttempted > 0) {
      const word = s.takedownsAttempted === 1 ? "derribo" : "derribos";
      out.push({
        corner,
        segs: [
          { b: `${s.takedownsLanded} de ${s.takedownsAttempted}` },
          ` ${word} de ${me}`,
        ],
      });
    }
  }
  for (const [corner, s, me] of sides) {
    if (s.submissionAttempts > 0) {
      const word = s.submissionAttempts === 1 ? "intento" : "intentos";
      out.push({
        corner,
        segs: [
          { b: `${s.submissionAttempts}` },
          ` ${word} de sumisión de ${me}`,
        ],
      });
    }
  }
  return out;
}

export function buildActaFilm(input: ActaFilmInput): ActaFilmView | null {
  const cell = wholeRecord(input);
  const total = fightDurationSeconds(input.endRound, input.endTime);
  if (!cell || total == null || input.endRound == null || input.endTime == null)
    return null;
  const last = input.endRound;
  const redId = input.redId as number;
  const blueId = input.blueId as number;

  const names = {
    red: displayLastName(input.redName) || input.redName,
    blue: displayLastName(input.blueName) || input.blueName,
  };
  const winner = cornerOf(input.winnerId, redId, blueId);
  const kind = methodKind(input.method, input.winnerId);
  const sched =
    input.scheduledRounds != null &&
    Number.isInteger(input.scheduledRounds) &&
    input.scheduledRounds >= last
      ? Math.min(input.scheduledRounds, Math.max(MAX_ROUNDS, last))
      : null;
  const distance = (sched ?? last) * ROUND;
  // Ended before the distance: a KO or a submission always; «other» (a DQ, an
  // overturned result) only when the schedule says it was cut short.
  const early =
    kind === "ko" ||
    kind === "sub" ||
    (kind != null && kind !== "dec" && sched != null && total < distance);
  const finish = early ? `${finishWord(kind)} · ${input.endTime}` : null;

  const reel: ActaReelSlot[] = [];
  for (let round = 1; round <= (sched ?? last); round++) {
    const seconds = roundDurationSeconds(round, last, input.endTime);
    if (seconds == null) {
      reel.push({
        round,
        fought: false,
        share: 0,
        clock: "No se peleó",
        finish: null,
      });
      continue;
    }
    const partial = round === last && seconds < ROUND;
    reel.push({
      round,
      fought: true,
      share: Math.round((1000 * Math.min(seconds, ROUND)) / ROUND) / 1000,
      clock: partial
        ? `${formatControlTime(seconds)} de 5:00`
        : formatControlTime(seconds),
      finish: round === last ? finish : null,
    });
  }

  const gripRows = computeGripRounds([...input.grip], last, input.endTime);
  const rounds: ActaFilmRound[] = [];
  for (let round = 1; round <= last; round++) {
    const red = cell.get(`${redId}-${round}`) as FightRoundStats;
    const blue = cell.get(`${blueId}-${round}`) as FightRoundStats;
    const side = (s: FightRoundStats) => ({
      landed: Math.max(0, s.sigStrikesLanded),
      attempted: Math.max(s.sigStrikesLanded, s.sigStrikesAttempted),
    });
    const r = side(red);
    const b = side(blue);
    rounds.push({
      round,
      finish: round === last ? finish : null,
      red: r,
      blue: b,
      scale: Math.max(1, r.attempted, b.attempted),
      grip: gripOf(round, gripRows, names),
      events: eventsOf(red, blue, names),
    });
  }

  const clock = formatControlTime(total);
  const tone = winner ?? "plain";
  const headline: ActaFilmView["headline"] =
    kind === "ko" || kind === "sub"
      ? total < ROUND
        ? {
            segs: ["Así lo resolvió en ", { b: `${total}` }, " segundos"],
            tone,
          }
        : { segs: ["Así lo resolvió en el asalto ", { b: `${last}` }], tone }
      : kind === "dec"
        ? {
            segs:
              total % 60 === 0
                ? [
                    "Se fue a los jueces tras ",
                    { b: `${total / 60}` },
                    " minutos",
                  ]
                : ["Se fue a los jueces tras ", { b: clock }],
            tone,
          }
        : { segs: ["Duró ", { b: clock }], tone: "plain" };

  const unfought = reel.some((slot) => !slot.fought);
  const tail = unfought
    ? " Cada franja es un asalto de cinco minutos: lo gris rayado es lo que no se llegó a pelear."
    : " Cada franja es un asalto de cinco minutos.";
  const lede: ActaSeg[] =
    sched == null
      ? ["Duró ", { b: clock }, `.${tail}`]
      : total >= distance
        ? ["Se pelearon los ", { b: `${distance / 60}` }, ` minutos.${tail}`]
        : [
            "Duró ",
            { b: clock },
            ` de los ${distance / 60} minutos posibles.${tail}`,
          ];

  return {
    headline,
    lede,
    reel,
    finishCorner: finish ? winner : null,
    rounds,
    names,
  };
}

export type ActaGripRound = { round: number; grip: ActaGrip };

/**
 * The grip per round as bands, for the film WITH live samples (fight-film.tsx):
 * the same three-part band as «la película del acta», in place of the flat bar
 * FightGrip drew beside the chart. Empty while the record has no grip (a fight
 * on tonight, before UFCStats) or when no round has a split to draw.
 */
export function actaGripRounds(input: {
  grip: readonly GripRoundInput[];
  redName: string;
  blueName: string;
  endRound: number | null;
  endTime: string | null;
}): ActaGripRound[] {
  const rows = computeGripRounds(
    [...input.grip],
    input.endRound,
    input.endTime,
  );
  if (!rows.some((r) => r.split !== null)) return [];
  const names = {
    red: displayLastName(input.redName) || input.redName,
    blue: displayLastName(input.blueName) || input.blueName,
  };
  return rows.flatMap((r) => {
    const grip = gripOf(r.round, rows, names);
    return grip ? [{ round: r.round, grip }] : [];
  });
}
