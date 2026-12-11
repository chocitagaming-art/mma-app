// The one tale of the tape (s22, tanda 4 «cara-a-cara-unico»). Pure builders,
// no React and no DB, shared by the three face-offs (ficha, pelea,
// enfrentamiento) and by the mirrored tables under them (fight stats, averages
// per fight, radar axes). Until 28-nov there were two builders that disagreed
// on which rows existed (tale-of-the-tape.tsx and matchup/tale-of-tape.tsx).

import {
  ageFromBirthDate,
  formatControlTime,
  formatHeight,
  formatPercentage,
  formatRecord,
  formatReach,
  formatStance,
  formatWeight,
} from "@/lib/format";
import { SKILL_AXES, type FightSkillRadar } from "@/lib/skill-radar";
import type {
  FighterComparisonAverages,
  FightCompetitorStats,
  FightLastResult,
} from "@/lib/types";

export type ResultTone = FightLastResult["result"];
export type Corner = "red" | "blue";

/** What a corner needs for the tape: both FightCompetitor and FighterComparisonProfile fit. */
export type TapeSide = {
  wins: number;
  losses: number;
  draws: number;
  heightCm: number | null;
  reachCm: number | null;
  stance: string | null;
  weightGrams?: number | null;
  legReachCm?: number | null;
  birthDate?: string | null;
  lastFight?: FightLastResult | null;
};

export type TapeRow = {
  key: string;
  label: string;
  red: string;
  blue: string;
  /** Who leads, only where «more» is objectively better (record, height, reach). */
  adv: Corner | null;
  /** «Última pelea»: the colour of each side's result. */
  redTone?: ResultTone | null;
  blueTone?: ResultTone | null;
  /** Words, not figures: drawn a size smaller so they fit their cell. */
  text?: boolean;
  /** d-7 (T2): the numbers behind a measured row (altura, peso, alcance,
   *  pierna, edad), for the fighter page's small bars. null = that side has no
   *  data; absent = the row is not a measure (récord, última pelea, guardia). */
  redN?: number | null;
  blueN?: number | null;
};

const LAST_RESULT_LABEL: Record<ResultTone, string> = {
  win: "Victoria",
  loss: "Derrota",
  draw: "Empate",
  // A no contest is not a draw: the bout was voided and does not count. Same
  // words as its method in format.ts ('CNC' -> "Sin resultado").
  nc: "Sin resultado",
};

/** Value + tone of the «Última pelea» row (green win / red loss / ochre no contest). */
export function lastFightValue(last: FightLastResult | null | undefined): {
  text: string;
  tone: ResultTone | null;
} {
  if (!last) {
    return { text: "—", tone: null };
  }
  return { text: LAST_RESULT_LABEL[last.result], tone: last.result };
}

function higher(red: number | null | undefined, blue: number | null | undefined): Corner | null {
  if (red == null || blue == null || red === blue) return null;
  return red > blue ? "red" : "blue";
}

/** UFCStats leaves a blank stance as «--»: in the tape it is «—», like every other gap. */
function tapeStance(stance: string | null | undefined): string {
  return stance == null || /^[\s-]*$/.test(stance) ? "—" : formatStance(stance);
}

function hasAny(...values: unknown[]): boolean {
  return values.some((v) => v != null && v !== "");
}

/**
 * The rows of the tape, in the order the mock-ups draw them. A row whose data
 * is missing on BOTH sides is left out (a column of dashes says nothing); a
 * side without data shows «—».
 */
export function buildTapeRows(
  red: TapeSide,
  blue: TapeSide,
  options: { lastFight?: boolean; ref?: Date } = {},
): TapeRow[] {
  const ref = options.ref ?? new Date();
  const rows: TapeRow[] = [
    {
      key: "record",
      label: "Récord",
      red: formatRecord(red.wins, red.losses, red.draws),
      blue: formatRecord(blue.wins, blue.losses, blue.draws),
      adv: higher(red.wins, blue.wins),
    },
  ];

  if (options.lastFight) {
    const redLast = lastFightValue(red.lastFight);
    const blueLast = lastFightValue(blue.lastFight);
    rows.push({
      key: "last",
      label: "Última pelea",
      red: redLast.text,
      blue: blueLast.text,
      adv: null,
      redTone: redLast.tone,
      blueTone: blueLast.tone,
      text: true,
    });
  }

  rows.push({
    key: "height",
    label: "Altura",
    red: formatHeight(red.heightCm),
    blue: formatHeight(blue.heightCm),
    adv: higher(red.heightCm, blue.heightCm),
    redN: red.heightCm,
    blueN: blue.heightCm,
  });

  if (hasAny(red.weightGrams, blue.weightGrams)) {
    rows.push({
      key: "weight",
      label: "Peso",
      red: formatWeight(red.weightGrams ?? null),
      blue: formatWeight(blue.weightGrams ?? null),
      adv: null,
      redN: red.weightGrams ?? null,
      blueN: blue.weightGrams ?? null,
    });
  }

  rows.push({
    key: "reach",
    label: "Alcance",
    red: formatReach(red.reachCm),
    blue: formatReach(blue.reachCm),
    adv: higher(red.reachCm, blue.reachCm),
    redN: red.reachCm,
    blueN: blue.reachCm,
  });

  if (hasAny(red.legReachCm, blue.legReachCm)) {
    rows.push({
      key: "leg",
      label: "Pierna",
      red: formatReach(red.legReachCm ?? null),
      blue: formatReach(blue.legReachCm ?? null),
      adv: higher(red.legReachCm, blue.legReachCm),
      redN: red.legReachCm ?? null,
      blueN: blue.legReachCm ?? null,
    });
  }

  const redAge = ageFromBirthDate(red.birthDate, ref);
  const blueAge = ageFromBirthDate(blue.birthDate, ref);
  if (redAge != null || blueAge != null) {
    rows.push({
      key: "age",
      label: "Edad",
      red: redAge != null ? String(redAge) : "—",
      blue: blueAge != null ? String(blueAge) : "—",
      adv: null,
      redN: redAge,
      blueN: blueAge,
    });
  }

  rows.push({
    key: "stance",
    label: "Guardia",
    red: tapeStance(red.stance),
    blue: tapeStance(blue.stance),
    adv: null,
    text: true,
  });

  return rows;
}

// ── Mirrored tables (.mir): one bar per corner, red left and blue right ──────

export type MirrorRow = {
  key: string;
  label: string;
  red: string;
  blue: string;
  redSub?: string;
  blueSub?: string;
  redNum: number | null;
  blueNum: number | null;
};

/**
 * Who takes the figure and how full each bar is (0-1): the leader's bar is
 * full and the other one is drawn in proportion. Nothing is invented: a
 * missing side, or zero against zero, leads nowhere and draws no bar.
 */
export function mirrorBars(
  red: number | null,
  blue: number | null,
): { adv: Corner | "both" | null; red: number; blue: number } {
  if (red == null || blue == null) return { adv: null, red: 0, blue: 0 };
  const max = Math.max(red, blue);
  if (max <= 0) return { adv: null, red: 0, blue: 0 };
  if (red === blue) return { adv: "both", red: 1, blue: 1 };
  return { adv: red > blue ? "red" : "blue", red: red / max, blue: blue / max };
}

export function buildFightStatRows(
  red: FightCompetitorStats,
  blue: FightCompetitorStats,
): MirrorRow[] {
  return [
    {
      key: "sig",
      label: "Golpes significativos",
      red: String(red.sigStrikesLanded),
      blue: String(blue.sigStrikesLanded),
      redSub: `de ${red.sigStrikesAttempted}`,
      blueSub: `de ${blue.sigStrikesAttempted}`,
      redNum: red.sigStrikesLanded,
      blueNum: blue.sigStrikesLanded,
    },
    {
      key: "acc",
      label: "Precisión de golpeo",
      red: formatPercentage(red.sigStrikeAccuracy),
      blue: formatPercentage(blue.sigStrikeAccuracy),
      redNum: red.sigStrikeAccuracy,
      blueNum: blue.sigStrikeAccuracy,
    },
    {
      key: "kd",
      label: "Knockdowns",
      red: String(red.knockdowns),
      blue: String(blue.knockdowns),
      redNum: red.knockdowns,
      blueNum: blue.knockdowns,
    },
    {
      key: "td",
      label: "Derribos",
      red: String(red.takedownsLanded),
      blue: String(blue.takedownsLanded),
      redSub: `de ${red.takedownsAttempted}`,
      blueSub: `de ${blue.takedownsAttempted}`,
      redNum: red.takedownsLanded,
      blueNum: blue.takedownsLanded,
    },
    {
      key: "sub",
      label: "Intentos de sumisión",
      red: String(red.submissionAttempts),
      blue: String(blue.submissionAttempts),
      redNum: red.submissionAttempts,
      blueNum: blue.submissionAttempts,
    },
    {
      key: "ctrl",
      label: "Tiempo de control",
      // null = the record does not have it (1995-1999): «—», never 0:00.
      red: formatControlTime(red.controlTimeSeconds),
      blue: formatControlTime(blue.controlTimeSeconds),
      redNum: red.controlTimeSeconds,
      blueNum: blue.controlTimeSeconds,
    },
  ];
}

// Spanish decimal comma, like the tape on the same page («83,9 kg»).
const oneDecimal = (value: number) => value.toFixed(1).replace(".", ",");

/** Averages per UFC fight with stats (/enfrentamiento «Comparativa»). */
export function buildAverageRows(
  red: FighterComparisonAverages,
  blue: FighterComparisonAverages,
): MirrorRow[] {
  // Math.round(null) is 0, which would publish a false «0:00» through the back
  // door: round only when there is a number.
  const control = (s: number | null) => formatControlTime(s == null ? null : Math.round(s));
  return [
    {
      key: "sig",
      label: "Golpes sig.",
      red: oneDecimal(red.sigStrikesLandedPerFight),
      blue: oneDecimal(blue.sigStrikesLandedPerFight),
      redNum: red.sigStrikesLandedPerFight,
      blueNum: blue.sigStrikesLandedPerFight,
    },
    {
      key: "acc",
      label: "Precisión de golpeo",
      red: formatPercentage(red.sigStrikeAccuracy),
      blue: formatPercentage(blue.sigStrikeAccuracy),
      redNum: red.sigStrikeAccuracy,
      blueNum: blue.sigStrikeAccuracy,
    },
    {
      key: "kd",
      label: "Knockdowns",
      red: oneDecimal(red.knockdownsPerFight),
      blue: oneDecimal(blue.knockdownsPerFight),
      redNum: red.knockdownsPerFight,
      blueNum: blue.knockdownsPerFight,
    },
    {
      key: "td",
      label: "Derribos",
      red: oneDecimal(red.takedownsLandedPerFight),
      blue: oneDecimal(blue.takedownsLandedPerFight),
      redNum: red.takedownsLandedPerFight,
      blueNum: blue.takedownsLandedPerFight,
    },
    {
      key: "tdacc",
      label: "Precisión de derribo",
      red: formatPercentage(red.takedownAccuracy),
      blue: formatPercentage(blue.takedownAccuracy),
      redNum: red.takedownAccuracy,
      blueNum: blue.takedownAccuracy,
    },
    {
      key: "sub",
      label: "Intentos de sumisión",
      red: oneDecimal(red.submissionAttemptsPerFight),
      blue: oneDecimal(blue.submissionAttemptsPerFight),
      redNum: red.submissionAttemptsPerFight,
      blueNum: blue.submissionAttemptsPerFight,
    },
    {
      key: "ctrl",
      label: "Tiempo de control",
      red: control(red.controlTimePerFightSeconds),
      blue: control(blue.controlTimePerFightSeconds),
      redNum: red.controlTimePerFightSeconds,
      blueNum: blue.controlTimePerFightSeconds,
    },
  ];
}

/** The five radar axes as mirrored rows (percentile 0-100 against the division). */
export function buildRadarRows(radar: FightSkillRadar): MirrorRow[] {
  return SKILL_AXES.map((axis) => ({
    key: axis.key,
    label: axis.label,
    red: radar.red ? String(radar.red[axis.key]) : "—",
    blue: radar.blue ? String(radar.blue[axis.key]) : "—",
    redNum: radar.red?.[axis.key] ?? null,
    blueNum: radar.blue?.[axis.key] ?? null,
  }));
}

/**
 * Radar notice when a side is missing (function 6.18). A TBD (id null) is NOT a
 * debutant: no fights are attributed to it. «Sin datos suficientes» does not say
 * «debuta en UFC» on purpose: many are regional veterans. With BOTH sides empty
 * it is said once: the same sentence with two names read terribly.
 */
export function skillRadarNotice(
  radar: FightSkillRadar,
  red: { id: number | null; name: string },
  blue: { id: number | null; name: string },
): string {
  const MOTIVO = "menos de 3 peleas UFC con estadísticas registradas";
  const SIN_DATOS = `sin datos suficientes (${MOTIVO})`;

  if (!radar.red && !radar.blue) {
    if (red.id == null && blue.id == null) return "Rivales por confirmar.";
    if (red.id != null && blue.id != null) {
      return `Ninguno de los dos tiene datos suficientes (${MOTIVO}).`;
    }
  }

  return [
    !radar.red
      ? red.id != null
        ? `${red.name}: ${SIN_DATOS}.`
        : "Esquina roja: rival por confirmar."
      : null,
    !radar.blue
      ? blue.id != null
        ? `${blue.name}: ${SIN_DATOS}.`
        : "Esquina azul: rival por confirmar."
      : null,
  ]
    .filter(Boolean)
    .join(" ");
}
