import {
  buildMainFigures,
  elapsedSeconds,
  methodKind,
  ordinal,
  resolveMainStats,
  type CornerFigures,
  type MainFightRaw,
} from "@/lib/event-figures";
import { displayLastName } from "@/lib/fight-headline";
import { isNoContestMethod } from "@/lib/fight-result";
import type { DirectMatchupFight, EventBout, EventBoutFighter, FighterComparisonProfile } from "@/lib/types";

// «La clave» (hueco 2 of the fight page; mock-up A «Retransmisión» with
// headline-sentences, chosen by the owner on 8-dic-2026): a headline written
// from the data and up to three giant figures on slanted plates of the corner
// they belong to. Three variants:
//   · past fight   → how it was decided (official record, else the live sample);
//   · upcoming     → how each one fights (career figures, UFC fights);
//   · enfrentamiento → the same, plus «Ya se vieron…» when they already met.
// Pure, so every rule has its named case in fight-key.test.ts. Nothing is
// invented: without data the piece is null and the page draws nothing.

export type KeyCorner = "red" | "blue";

/** A piece of a headline; `corner` paints it (null = neutral emphasis). */
export type KeyPart = { text: string; em?: boolean; corner?: KeyCorner | null };

export type KeyHeadline = { parts: KeyPart[]; sub: string | null };

/** A figure on its plate: «81<small>%</small>», «0<small>de</small>2». */
export type KeyFigure = {
  key: "time" | "zone" | "td" | "kd" | "ctrl" | "ssl" | "sub" | "ko";
  corner: KeyCorner;
  who: string;
  value: string;
  small?: string;
  tail?: string;
  label: string;
};

export type LedePart = { text: string; strong?: boolean };

export type RematchLine = { text: string; fightId: number };

export type FightKey = {
  mode: "past" | "upcoming" | "matchup";
  meta: string;
  headline: KeyHeadline;
  lede: LedePart[] | null;
  figures: KeyFigure[];
  rematch: RematchLine | null;
};

const lastName = (name: string) => displayLastName(name) || name;

const NUMBER_WORDS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const ORDINAL_WORDS = ["", "primer", "segundo", "tercer", "cuarto", "quinto"];
// «tarjeta» is feminine: «una tarjeta», «dos tarjetas».
const CARD_WORDS = ["ninguna", "una", "dos", "tres", "cuatro", "cinco"];

/**
 * How the cards split for the winner of a decision, after «ganó a los puntos».
 * Review of 8-dic-2026, finding 9: a card scored level is NOT a card for the
 * loser, so the three kinds are counted apart. Without a level card the split
 * keeps its old words («: 2 tarjetas a 1»); with one, «: dos tarjetas a favor y
 * una empatada». Every card for the winner (or none at all) → "".
 */
function cardsSplit(cards: { redScore: number; blueScore: number }[], winner: "red" | "blue"): string {
  const mine = (c: { redScore: number; blueScore: number }) => (winner === "red" ? c.redScore : c.blueScore);
  const theirs = (c: { redScore: number; blueScore: number }) => (winner === "red" ? c.blueScore : c.redScore);
  const forW = cards.filter((c) => mine(c) > theirs(c)).length;
  const against = cards.filter((c) => mine(c) < theirs(c)).length;
  const level = cards.length - forW - against;
  if (cards.length === 0 || forW === cards.length) return "";
  if (level === 0) return `: ${forW} tarjetas a ${against}`;
  const words = (n: number) => CARD_WORDS[n] ?? String(n);
  const parts = [`${words(forW)} ${forW === 1 ? "tarjeta" : "tarjetas"} a favor`];
  if (against > 0) parts.push(`${words(against)} en contra`);
  const tail = `${words(level)} ${level === 1 ? "empatada" : "empatadas"}`;
  return `: ${parts.join(", ")} y ${tail}`;
}

/** 1 → «una vez», 2 → «dos veces», 12 → «12 veces». */
export function timesWords(n: number): string {
  if (n === 1) return "una vez";
  return `${n <= 10 ? NUMBER_WORDS[n] : n} veces`;
}

/** 0.6 → «0,6» (Spanish decimal comma, one decimal). */
function decimal(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

/** m:ss of a number of seconds. */
function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

// The fractions a reader says out loud, from a half up.
const FRACTIONS: [number, number][] = [
  [1, 2],
  [3, 5],
  [2, 3],
  [3, 4],
  [4, 5],
  [9, 10],
];

/**
 * A share as «4 de cada 5»: the nearest fraction a person would say. Every
 * one → «todos»; below a half → null (then it is not «where he hit»).
 */
export function fractionWords(share: number): string | null {
  if (share >= 0.97) return "todos";
  if (share < 0.5) return null;
  let best = FRACTIONS[0];
  for (const f of FRACTIONS) {
    if (Math.abs(f[0] / f[1] - share) < Math.abs(best[0] / best[1] - share)) best = f;
  }
  return `${best[0]} de cada ${best[1]}`;
}

/** How many times more, in words: «el triple», «casi el triple», «el doble», «casi el doble»; else null. */
export function multiplierWords(more: number, less: number): string | null {
  if (!(less > 0)) return null;
  const ratio = more / less;
  if (ratio >= 3.5) return "más del triple";
  if (ratio >= 2.8) return "el triple";
  if (ratio >= 2.5) return "casi el triple";
  if (ratio >= 1.9) return "el doble";
  if (ratio >= 1.6) return "casi el doble";
  return null;
}

// ── Past fight ─────────────────────────────────────────────────────────────

export type PastKeyInput = {
  redId: number | null;
  blueId: number | null;
  redName: string;
  blueName: string;
  winnerId: number | null;
  method: string | null;
  endRound: number | null;
  endTime: string | null;
  scheduledRounds: number | null;
  raw: MainFightRaw;
  /** «Women's Bantamweight» → the rival is «la», not «lo». Optional: unknown → «lo». */
  weightClass?: string | null;
};

/** Below this control-time edge the leader's control is not «the key». */
const MIN_CTRL_EDGE = 30;

const ZONES = [
  { key: "hl", words: "a la cabeza", noun: "la cabeza" },
  { key: "bl", words: "al cuerpo", noun: "el cuerpo" },
  { key: "ll", words: "a las piernas", noun: "las piernas" },
] as const;

/** Below this many landed strikes a «where he hit» share says nothing. */
export const MIN_ZONE_STRIKES = 8;

function dominantZone(f: CornerFigures) {
  const total = (f.hl ?? 0) + (f.bl ?? 0) + (f.ll ?? 0);
  if (total < MIN_ZONE_STRIKES) return null;
  const top = ZONES.map((z) => ({ ...z, n: f[z.key] ?? 0 })).sort((a, b) => b.n - a.n)[0];
  const share = top.n / total;
  const frac = fractionWords(share);
  if (!frac) return null;
  return { ...top, total, share, frac, line: `${frac === "todos" ? "Todos sus" : frac} golpes, ${top.words}` };
}

// A minimal EventBout so buildMainFigures (the event's «El estelar, en cifras»)
// writes the decision headline and lede with ITS rules, not a copy of them.
function asBout(input: PastKeyInput): EventBout {
  const fighter = (id: number | null, name: string): EventBoutFighter => ({
    id: id as number,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 0,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  });
  return {
    fightId: 0,
    weightClass: null,
    method: input.method,
    endRound: input.endRound,
    endTime: input.endTime,
    scheduledRounds: input.scheduledRounds,
    winnerId: input.winnerId,
    boutOrder: null,
    cardSegment: null,
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: fighter(input.redId, input.redName),
    blue: fighter(input.blueId, input.blueName),
  };
}

export function buildPastFightKey(input: PastKeyInput): FightKey | null {
  const stats = resolveMainStats(input.raw, input.redId, input.blueId);
  if (!stats) return null;
  const name = { red: lastName(input.redName), blue: lastName(input.blueName) };
  const fig = { red: stats.red, blue: stats.blue };
  const winner: KeyCorner | null =
    input.winnerId == null ? null : input.winnerId === input.redId ? "red" : input.winnerId === input.blueId ? "blue" : null;
  const other = (c: KeyCorner): KeyCorner => (c === "red" ? "blue" : "red");
  const rs = stats.red.ssl ?? 0;
  const bs = stats.blue.ssl ?? 0;
  const more: KeyCorner = rs >= bs ? "red" : "blue";
  // The corner the piece is about: the winner, or (no winner) who landed more.
  const lead = winner ?? more;
  const loser = other(lead);
  const kind = methodKind(input.method, input.winnerId);
  const finish = winner != null && (kind === "ko" || kind === "sub");
  const elapsed = elapsedSeconds(input.endRound, input.endTime);
  const zone = dominantZone(fig[lead]);
  const main = buildMainFigures({ bout: asBout(input), raw: input.raw, eventDate: null, now: new Date(0) });
  // 🪤 967 women's fights: the rival is «la» (la tumbó, la llevó al suelo).
  const pro = /\bwomen/iu.test(input.weightClass ?? "") ? "la" : "lo";
  // 🪤 A stoppage logged at 5:00 (the bell: the corner or the doctor, 27 fights)
  // was not a knockdown at 5:00: «ganó al acabar el 1.er asalto».
  const atBell = elapsed != null && input.endRound != null && elapsed >= input.endRound * 300;
  // Without a winner, what happened instead of who won (review of 8-dic-2026).
  const noWinner =
    winner == null && input.method != null
      ? isNoContestMethod(input.method)
        ? /^overturn/iu.test(input.method.trim())
          ? ("overturned" as const)
          : ("nc" as const)
        : kind === "other" && /decision|^[ums]-dec$/iu.test(input.method.trim())
          ? ("draw" as const)
          : null
      : null;

  // Headline.
  let headline: KeyHeadline;
  if (finish && input.endRound != null && elapsed != null) {
    const verb = kind === "ko" ? `${pro} tumbó` : `${pro} sometió`;
    const parts: KeyPart[] = atBell
      ? [
          { text: `${name[lead]} ganó al acabar el ` },
          { text: ordinal(input.endRound), em: true, corner: lead },
          { text: " asalto" },
        ]
      : input.endRound === 1
        ? [{ text: `${name[lead]} ${verb} en ` }, { text: (input.endTime ?? "").trim(), em: true, corner: lead }]
        : [
            { text: `${name[lead]} ${verb} en el ` },
            { text: ordinal(input.endRound), em: true, corner: lead },
            { text: " asalto" },
          ];
    headline = { parts, sub: zone?.line ?? null };
  } else if (main) {
    const h = main.headline;
    const parts: KeyPart[] = h.figure
      ? [{ text: h.pre }, { text: h.figure, em: true, corner: more }, { text: h.post }]
      : [{ text: h.pre }];
    let sub: string | null = null;
    if (winner && kind === "dec") {
      const split = cardsSplit(input.raw.scorecards, winner);
      sub = h.figure && winner === more ? `Y ganó a los puntos${split}` : `${name[winner]} ganó a los puntos${split}`;
    } else if (winner) {
      sub = null;
    } else if (noWinner) {
      sub =
        noWinner === "draw" ? "Y acabó en empate" : noWinner === "nc" ? "Y acabó sin resultado" : "Y el resultado se anuló";
    } else if (zone) {
      sub = zone.line;
    }
    headline = { parts, sub };
  } else {
    return null;
  }

  // Figures: up to three.
  const figures: KeyFigure[] = [];
  if (finish && elapsed != null && input.endRound != null) {
    const sched = input.scheduledRounds;
    const label =
      input.endRound === 1
        ? `Lo que tardó en ganar: ${elapsed < 150 ? "ni medio asalto" : elapsed >= 300 ? "un asalto entero" : "ni un asalto"}${
            sched && sched > 1 ? ` de los ${NUMBER_WORDS[sched] ?? sched} que había` : ""
          }.`
        : `Lo que tardó en ganar: ${Math.floor(elapsed / 60)} minutos de pelea, en el ${ordinal(input.endRound)} asalto${
            sched ? ` de ${sched}` : ""
          }.`;
    figures.push({ key: "time", corner: lead, who: name[lead], value: clock(elapsed), label });
  } else if (fig[lead].ssl != null && fig[lead].ssl! > 0 && (winner == null || winner === more)) {
    figures.push({
      key: "ssl",
      corner: lead,
      who: name[lead],
      value: String(fig[lead].ssl),
      label: `Golpes significativos que conectó. ${name[loser]}, ${fig[loser].ssl ?? 0}.`,
    });
  }
  if (zone) {
    figures.push({
      key: "zone",
      corner: lead,
      who: name[lead],
      value: String(Math.round(zone.share * 100)),
      small: "%",
      label: `De sus golpes que entraron fueron a ${zone.noun} (${zone.n} de ${zone.total}).`,
    });
  }
  // The third: the ground game, the most telling first.
  const L = fig[loser];
  const W = fig[lead];
  if ((L.tda ?? 0) >= 1 && (L.tdl ?? 0) === 0) {
    figures.push({
      key: "td",
      corner: loser,
      who: name[loser],
      value: "0",
      small: "de",
      tail: String(L.tda),
      label: `Derribos: lo intentó ${timesWords(L.tda!)} y nunca ${pro} llevó al suelo.`,
    });
  } else if ((W.tdl ?? 0) >= 1) {
    figures.push({
      key: "td",
      corner: lead,
      who: name[lead],
      value: String(W.tdl),
      ...(W.tda != null ? { small: "de", tail: String(W.tda) } : {}),
      label: `Derribos: ${pro} llevó al suelo ${timesWords(W.tdl!)}.`,
    });
  } else if ((W.kd ?? 0) >= 1) {
    figures.push({ key: "kd", corner: lead, who: name[lead], value: String(W.kd), label: `Veces que ${pro} tumbó.` });
  }
  // 🪤 Only when the leader held MORE (18659: 4:10 against 5:55 is not her key
  // figure). The record's control counts the cage too, not just the ground.
  if (figures.length < 3 && (W.ctrl ?? 0) >= 60 && (W.ctrl ?? 0) - (L.ctrl ?? 0) >= MIN_CTRL_EDGE) {
    figures.push({
      key: "ctrl",
      corner: lead,
      who: name[lead],
      value: clock(W.ctrl!),
      label: `De control (suelo o valla). ${name[loser]}, ${clock(L.ctrl ?? 0)}.`,
    });
  }
  if (figures.length === 0) return null;

  // Lede.
  const lede: LedePart[] = [];
  if ((L.tda ?? 0) >= 1 && (L.tdl ?? 0) === 0) {
    lede.push({ text: `${name[loser]} buscó el derribo ` }, { text: timesWords(L.tda!), strong: true }, { text: " y no lo consiguió. " });
  }
  if (finish && input.endRound != null) {
    lede.push({ text: `${name[lead]} acertó ` });
    lede.push({ text: `${W.ssl ?? 0} de sus ${W.ssa ?? W.ssl ?? 0} golpes`, strong: true });
    if ((W.kd ?? 0) >= 1 && kind === "ko") lede.push({ text: `, ${pro} tumbó ${timesWords(W.kd!)}` });
    lede.push({ text: ` y acabó en el ${ORDINAL_WORDS[input.endRound] ?? ordinal(input.endRound)} asalto.` });
  } else if (main?.lede) {
    lede.push({ text: main.lede });
  } else if (noWinner) {
    lede.push({
      text:
        noWinner === "draw"
          ? "Los jueces no dieron ganador."
          : noWinner === "nc"
            ? "El combate quedó sin resultado: no cuenta para ninguno."
            : "El resultado se anuló después: no cuenta para ninguno.",
    });
  }

  return {
    mode: "past",
    meta: `${noWinner ? "Lo que pasó en el combate" : "Lo que decidió el combate"} · ${
      stats.source === "official" ? "acta oficial" : "datos del directo"
    }`,
    headline,
    lede: lede.length > 0 ? trimLede(lede) : null,
    figures: figures.slice(0, 3),
    rematch: null,
  };
}

function trimLede(parts: LedePart[]): LedePart[] {
  const last = parts[parts.length - 1];
  return [...parts.slice(0, -1), { ...last, text: last.text.trimEnd() }];
}

// ── Upcoming bout and /enfrentamiento ─────────────────────────────────────

/** One fighter's career, as getFighterComparisonDetail gives it. */
export type CareerInput = {
  name: string;
  /** Career wins (the record of the hero). */
  wins: number;
  /** Career finishes from ufc.com; null = unknown. */
  winsByKo: number | null;
  winsBySubmission: number | null;
  /** UFC fights with an official record: the base of the averages (0 = none). */
  fights: number;
  sslPerFight: number;
  kdPerFight: number;
  tdPerFight: number;
};

/** A comparison profile (getFighterComparisonDetail) as the piece's input. Pure:
 *  the /enfrentamiento client can call it with the detail it already has. */
export function careerInputOf(p: FighterComparisonProfile): CareerInput {
  return {
    name: p.name,
    wins: p.wins,
    winsByKo: p.winsByKo ?? null,
    winsBySubmission: p.winsBySubmission ?? null,
    fights: p.aggregateStats.totalFightStats,
    sslPerFight: p.aggregateStats.sigStrikesLandedPerFight,
    kdPerFight: p.aggregateStats.knockdownsPerFight,
    tdPerFight: p.aggregateStats.takedownsLandedPerFight,
  };
}

export type Style = "suelo" | "intercambio";

/** A finish share only counts with this many wins behind it. */
const MIN_WINS_FOR_SHARE = 3;

function finishShare(wins: number, by: number | null): number {
  return by != null && wins >= MIN_WINS_FOR_SHARE ? by / wins : 0;
}

/**
 * Where a fighter wants the fight: «suelo» (submissions, takedowns) or
 * «intercambio» (strikes, KOs, knockdowns). Each side scores 0-1; the style is
 * the clearly higher one (≥ 0.4 and 0.15 above the other); else null.
 */
export function styleOf(c: CareerInput): Style | null {
  const stats = c.fights > 0;
  const g = Math.max(finishShare(c.wins, c.winsBySubmission), stats ? Math.min(c.tdPerFight / 2.5, 1) : 0);
  const s = Math.max(
    finishShare(c.wins, c.winsByKo),
    stats ? Math.min(c.sslPerFight / 60, 1) : 0,
    stats ? Math.min(c.kdPerFight / 0.6, 1) : 0,
  );
  if (g >= 0.4 && g - s >= 0.15) return "suelo";
  if (s >= 0.4 && s - g >= 0.15) return "intercambio";
  return null;
}

const METRIC_ORDER: KeyFigure["key"][] = ["sub", "ko", "ssl", "kd", "td"];

type Candidate = KeyFigure & {
  strength: number;
  clause: LedePart[];
  headline: KeyPart[];
  /** The second line under its OWN headline (a fragment: «Ortega, 8»). */
  sub: string;
  /** A whole sentence with both, for the line under «Los dos quieren el …». */
  pair: string;
};

/** A career finish share worth a plate. */
const MIN_FINISH_SHARE = 0.4;

function careerCandidates(red: CareerInput, blue: CareerInput, styles: Record<KeyCorner, Style | null>): Candidate[] {
  const c = { red, blue };
  const n = { red: lastName(red.name), blue: lastName(blue.name) };
  const out: Candidate[] = [];
  for (const corner of ["red", "blue"] as const) {
    const f = c[corner];
    for (const kind of ["sub", "ko"] as const) {
      const by = kind === "sub" ? f.winsBySubmission : f.winsByKo;
      const share = finishShare(f.wins, by);
      if (by == null || by < 3 || share < MIN_FINISH_SHARE) continue;
      const how = kind === "sub" ? "sumisión" : "KO";
      const tail =
        kind === "sub" && styles[corner] === "suelo"
          ? " Si la pelea va al suelo, está en casa."
          : kind === "ko" && styles[corner] === "intercambio"
            ? " De pie, tiene con qué acabarlo."
            : "";
      out.push({
        key: kind,
        corner,
        who: n[corner],
        value: String(by),
        label: `Victorias por ${how}, de ${f.wins}.${tail}`,
        strength: share * 4,
        clause: [{ text: `ha ganado por ${how} ` }, { text: `${by} de sus ${f.wins} victorias`, strong: true }],
        headline: [{ text: `${n[corner]} ha ganado por ${how} ` }, { text: String(by), em: true, corner }, { text: ` de ${f.wins}` }],
        sub: `${n[corner === "red" ? "blue" : "red"]}, ${(kind === "sub" ? c[corner === "red" ? "blue" : "red"].winsBySubmission : c[corner === "red" ? "blue" : "red"].winsByKo) ?? 0}`,
        pair: (() => {
          const o = corner === "red" ? "blue" : "red";
          const oBy = (kind === "sub" ? c[o].winsBySubmission : c[o].winsByKo) ?? 0;
          return `${n[corner]} ha ganado ${by} de ${f.wins} por ${how}; ${n[o]}, ${oBy} de ${c[o].wins}`;
        })(),
      });
    }
  }
  if (red.fights > 0 && blue.fights > 0) {
    const ratioMetric = (
      key: "ssl" | "kd" | "td",
      get: (x: CareerInput) => number,
      minLeader: number,
      minRatio: number,
      weight: number,
      fmt: (v: number) => string,
    ) => {
      const lead: KeyCorner = get(red) >= get(blue) ? "red" : "blue";
      const trail: KeyCorner = lead === "red" ? "blue" : "red";
      const a = get(c[lead]);
      const b = get(c[trail]);
      const ratio = b > 0 ? a / b : Infinity;
      if (a < minLeader || ratio < minRatio) return;
      const mult = multiplierWords(a, b);
      const A = fmt(a);
      const B = fmt(b);
      const base = { corner: lead, who: n[lead], value: A, strength: Math.min(ratio, 3) * weight };
      if (key === "ssl") {
        out.push({
          ...base,
          key,
          label: `Golpes que conecta por pelea. ${n[trail]}, ${B}.`,
          clause: [
            { text: `conecta ${mult ? `${mult} de golpes` : "más golpes"} por pelea (` },
            { text: `${A} contra ${B}`, strong: true },
            { text: ")" },
          ],
          headline: mult
            ? [{ text: `${n[lead]} conecta ` }, { text: mult, em: true, corner: lead }, { text: " de golpes" }]
            : [{ text: `${n[lead]} conecta ` }, { text: A, em: true, corner: lead }, { text: " golpes por pelea" }],
          sub: mult ? `${n[lead]} conecta ${mult} de golpes por pelea` : `${n[trail]}, ${B}`,
          pair: mult
            ? `${n[lead]} conecta ${mult} de golpes por pelea`
            : `${n[lead]} conecta ${A} golpes por pelea; ${n[trail]}, ${B}`,
        });
      } else if (key === "kd") {
        out.push({
          ...base,
          key,
          label: `Veces que tumba al rival por pelea. ${n[trail]}, ${B}${mult ? `: ${n[lead]}, ${mult}` : ""}.`,
          clause: mult
            ? [{ text: `tumba al rival ${mult} de veces` }]
            : [{ text: "tumba al rival " }, { text: `${A} veces por pelea`, strong: true }],
          headline: mult
            ? [{ text: `${n[lead]} tumba al rival ` }, { text: mult, em: true, corner: lead }, { text: " de veces" }]
            : [{ text: `${n[lead]} tumba al rival ` }, { text: A, em: true, corner: lead }, { text: " veces por pelea" }],
          sub: `${n[trail]}, ${B} veces por pelea`,
          pair: `${n[lead]} tumba al rival ${A} veces por pelea; ${n[trail]}, ${B}`,
        });
      } else {
        out.push({
          ...base,
          key,
          label: `Derribos por pelea. ${n[trail]}, ${B}.`,
          clause: mult
            ? [{ text: `derriba ${mult} de veces` }]
            : [{ text: "derriba " }, { text: `${A} veces por pelea`, strong: true }],
          headline: [{ text: `${n[lead]} derriba ` }, { text: A, em: true, corner: lead }, { text: " veces por pelea" }],
          sub: `${n[trail]}, ${B}`,
          pair: `${n[lead]} derriba ${A} veces por pelea; ${n[trail]}, ${B}`,
        });
      }
    };
    ratioMetric("kd", (x) => x.kdPerFight, 0.3, 1.5, 0.8, decimal);
    ratioMetric("ssl", (x) => x.sslPerFight, 20, 1.25, 1, (v) => String(Math.round(v)));
    ratioMetric("td", (x) => x.tdPerFight, 1, 1.5, 0.5, decimal);
  }
  return out;
}

export function buildCareerFightKey(input: {
  red: CareerInput;
  blue: CareerInput;
  mode: "upcoming" | "matchup";
  direct?: DirectMatchupFight[];
  redId?: number | null;
  blueId?: number | null;
}): FightKey | null {
  const { red, blue } = input;
  const styles = { red: styleOf(red), blue: styleOf(blue) };
  const n = { red: lastName(red.name), blue: lastName(blue.name) };
  const all = careerCandidates(red, blue, styles).sort((a, b) => b.strength - a.strength);
  if (all.length === 0) return null;

  // One per corner first (the best of each), then the strongest left.
  const picked: Candidate[] = [];
  for (const corner of ["red", "blue"] as const) {
    const best = all.find((x) => x.corner === corner);
    if (best) picked.push(best);
  }
  for (const x of all) {
    if (picked.length >= 3) break;
    if (!picked.includes(x)) picked.push(x);
  }
  // Red first; within a corner, finishes, then strikes, knockdowns, takedowns.
  const figures = [...picked].sort((a, b) =>
    a.corner === b.corner ? METRIC_ORDER.indexOf(a.key) - METRIC_ORDER.indexOf(b.key) : a.corner === "red" ? -1 : 1,
  );

  // Headline.
  let headline: KeyHeadline;
  if (styles.red && styles.blue && styles.red !== styles.blue) {
    headline = {
      parts: [
        { text: `${n.red} busca el ` },
        { text: styles.red, em: true, corner: "red" },
        { text: `; ${n.blue}, el ` },
        { text: styles.blue, em: true, corner: "blue" },
      ],
      sub: "El que imponga su terreno se lo lleva",
    };
  } else if (styles.red && styles.red === styles.blue) {
    const keys = styles.red === "intercambio" ? ["ssl", "kd", "ko"] : ["sub", "td"];
    const edge = keys.map((k) => all.find((x) => x.key === k)).find(Boolean);
    // 🪤 Its own sentence: a candidate's `sub` only reads under its own headline.
    headline = { parts: [{ text: "Los dos quieren el " }, { text: styles.red, em: true, corner: null }], sub: edge?.pair ?? null };
  } else {
    const top = all[0];
    headline = { parts: top.headline, sub: top.sub };
  }

  // Lede: one sentence per fighter, from his figures.
  const lede: LedePart[] = [];
  for (const corner of ["red", "blue"] as const) {
    const mine = figures.filter((f) => f.corner === corner) as Candidate[];
    if (mine.length === 0) continue;
    if (lede.length > 0) lede.push({ text: " " });
    lede.push({ text: `${n[corner]}${styles[corner] === "intercambio" && mine.some((m) => m.key === "ssl" || m.key === "kd") ? " es de pegar:" : ""} ` });
    mine.forEach((m, i) => {
      if (i > 0) lede.push({ text: i === mine.length - 1 ? " y " : ", " });
      lede.push(...m.clause);
    });
    lede.push({ text: "." });
  }

  const rematch =
    input.mode === "matchup" && input.direct && input.redId != null && input.blueId != null
      ? buildRematchLine(input.direct, { id: input.redId, name: red.name }, { id: input.blueId, name: blue.name })
      : null;

  return {
    mode: input.mode,
    meta: "Cómo pelea cada uno · sus peleas en la UFC",
    headline,
    lede: mergeLede(lede),
    figures: figures.map(
      (f): KeyFigure => ({
        key: f.key,
        corner: f.corner,
        who: f.who,
        value: f.value,
        ...(f.small ? { small: f.small } : {}),
        ...(f.tail ? { tail: f.tail } : {}),
        label: f.label,
      }),
    ),
    rematch,
  };
}

/** Joins neighbouring plain parts so the text reads as written. */
function mergeLede(parts: LedePart[]): LedePart[] | null {
  const out: LedePart[] = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (prev && !prev.strong && !p.strong) prev.text += p.text;
    else out.push({ ...p });
  }
  return out.length > 0 ? out : null;
}

// ── «Ya se vieron» ────────────────────────────────────────────────────────

/**
 * The line over «Ver esa pelea»: their last fight WITH a result (the list
 * comes newest first). A fight still scheduled is not «ya se vieron».
 */
export function buildRematchLine(
  direct: DirectMatchupFight[],
  red: { id: number; name: string },
  blue: { id: number; name: string },
): RematchLine | null {
  const done = direct.filter((f) => f.winnerId != null || (f.method ?? "").trim() !== "");
  const last = done[0];
  if (!last) return null;
  const winner = last.winnerId === red.id ? red : last.winnerId === blue.id ? blue : null;
  const kind = methodKind(last.method, last.winnerId);
  const how = kind === "ko" ? " por KO" : kind === "sub" ? " por sumisión" : kind === "dec" ? " a los puntos" : "";
  const result = winner ? `${lastName(winner.name)}${how}` : "sin ganador";
  // «UFC 317: Topuria vs. Oliveira» is «UFC 317»; a Fight Night keeps its name.
  const numbered = /^(UFC [0-9]+)(?=:| |$)/u.exec(last.eventName ?? "");
  const event = numbered ? numbered[1] : last.eventName;
  const where = event ? ` en ${event}` : "";
  const text =
    done.length === 1 ? `Ya se vieron: ${result}${where}` : `Ya se vieron ${done.length} veces; la última, ${result}${where}`;
  return { text, fightId: last.fightId };
}
