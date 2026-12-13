import { displayLastName } from "@/lib/fight-headline";
import { isNoContestMethod } from "@/lib/fight-result";
import { formatControlTime, isDecisionMethod } from "@/lib/format";
import { mapLiveStatsByFighter } from "@/lib/live-stats";
import { marketFavorite } from "@/lib/odds";
import type { MirrorRow } from "@/lib/tale-tape";
import type { EventBout, FightScorecard } from "@/lib/types";

// The gap under a past event's headline (t1/estelar-cifras, mock-up A of
// 6-dic-2026): «El estelar, en cifras» and «La noche, en 4 cifras». Pure, so
// every rule has its named case in event-figures.test.ts. Nothing is invented:
// a figure that is not in the data is a box (or a line) that is not drawn.

// ── Sources ────────────────────────────────────────────────────────────────

/** One fighter's row of fight_stats (the official record, UFCStats). */
export type OfficialStatRow = {
  fighter_id: number;
  sig_strikes_landed: number | null;
  sig_strikes_attempted: number | null;
  takedowns_landed: number | null;
  takedowns_attempted: number | null;
  control_time_seconds: number | null;
  knockdowns: number | null;
  sig_str_head_landed: number | null;
  sig_str_body_landed: number | null;
  sig_str_leg_landed: number | null;
};

/** What getMainFightFigures reads for the main event, raw. */
export type MainFightRaw = {
  official: OfficialStatRow[];
  /**
   * The `stats` JSON of the LAST sample of live_fight_stat_samples (same format
   * as live_fight_stats.stats: keys = fighter_id). 🪤 Not live_fight_stats:
   * that table is pruned 48 h after the event (prune_live_fight_stats).
   */
  sample: unknown;
  scorecards: FightScorecard[];
};

/** One corner's figures, whatever the source. null = the source lacks it. */
export type CornerFigures = {
  ssl: number | null;
  ssa: number | null;
  tdl: number | null;
  tda: number | null;
  ctrl: number | null;
  kd: number | null;
  hl: number | null;
  bl: number | null;
  ll: number | null;
};

export type MainStats = {
  source: "official" | "sample";
  red: CornerFigures;
  blue: CornerFigures;
};

function fromOfficial(row: OfficialStatRow): CornerFigures {
  return {
    ssl: row.sig_strikes_landed,
    ssa: row.sig_strikes_attempted,
    tdl: row.takedowns_landed,
    tda: row.takedowns_attempted,
    ctrl: row.control_time_seconds,
    kd: row.knockdowns,
    hl: row.sig_str_head_landed,
    bl: row.sig_str_body_landed,
    ll: row.sig_str_leg_landed,
  };
}

/**
 * The main event's figures: the official record when it has BOTH corners with
 * their significant strikes, otherwise the last live sample (ESPN) with both
 * corners. Neither → null (and no «El estelar, en cifras» block).
 */
export function resolveMainStats(
  raw: MainFightRaw,
  redId: number | null,
  blueId: number | null,
): MainStats | null {
  if (redId == null || blueId == null) return null;
  const red = raw.official.find((row) => row.fighter_id === redId);
  const blue = raw.official.find((row) => row.fighter_id === blueId);
  if (red && blue && red.sig_strikes_landed != null && blue.sig_strikes_landed != null) {
    return { source: "official", red: fromOfficial(red), blue: fromOfficial(blue) };
  }
  const byFighter = mapLiveStatsByFighter(raw.sample);
  const r = byFighter[String(redId)];
  const b = byFighter[String(blueId)];
  if (!r || !b || r.ssl == null || b.ssl == null) return null;
  const pick = (s: typeof r): CornerFigures => ({
    ssl: s.ssl,
    ssa: s.ssa,
    tdl: s.tdl,
    tda: s.tda,
    ctrl: s.ctrl,
    kd: s.kd,
    hl: s.hl,
    bl: s.bl,
    ll: s.ll,
  });
  return { source: "sample", red: pick(r), blue: pick(b) };
}

// ── Small helpers ──────────────────────────────────────────────────────────

/** «4:58» → seconds, or null. */
export function clockSeconds(time: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * Seconds fought: (end_round - 1) × 300 + end_time. Not scheduled_rounds (wrong
 * on some fights: Garry vs Amosov, 3 scheduled, ended in the 4th).
 */
export function elapsedSeconds(endRound: number | null, endTime: string | null): number | null {
  const at = clockSeconds(endTime);
  if (endRound == null || endRound < 1 || at == null) return null;
  return (endRound - 1) * 300 + at;
}

/** «1.er», «2.º»… */
export function ordinal(round: number): string {
  return round === 1 ? "1.er" : `${round}.º`;
}

/** 11439 s → «3 h 10 min»; 2880 s → «48 min» (whole minutes, rounded down). */
export function formatFightTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** 112 s → «casi 2 minutos»: a control time a reader can picture. */
export function controlWords(seconds: number): string {
  if (seconds < 60) return `${seconds} segundos`;
  const whole = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const min = (n: number) => (n === 1 ? "un minuto" : `${n} minutos`);
  // Bands centred on the half minute: 1:15 is not «minuto y medio» (review of
  // 6-dic), 1:25-1:44 is.
  if (rest >= 45) return `casi ${min(whole + 1)}`;
  if (rest >= 25) return whole === 1 ? "minuto y medio" : `${whole} minutos y medio`;
  return rest === 0 ? min(whole) : `algo más de ${min(whole)}`;
}

export type MethodKind = "ko" | "sub" | "dec" | "other";

/**
 * KO/TKO, submission, decision or «other»: a DQ, an overturned result, a no
 * contest, «Other», and a decision with no winner (a draw) are «other», so they
 * never swell the three figures of «La noche».
 */
export function methodKind(method: string | null, winnerId: number | null): MethodKind | null {
  const key = (method ?? "").trim().toLowerCase();
  if (!key) return winnerId != null ? "other" : null;
  if (isNoContestMethod(key) || /^dq\b|disqualif|could not continue|^other\b/u.test(key)) return "other";
  if (isDecisionMethod(key)) return winnerId != null ? "dec" : "other";
  if (/^ko\b|^ko\/tko|\btko\b/u.test(key)) return "ko";
  if (/^sub\b|^submission\b/u.test(key)) return "sub";
  return "other";
}

function winnerCornerOf(bout: Pick<EventBout, "winnerId" | "red" | "blue">): "red" | "blue" | null {
  if (bout.winnerId == null) return null;
  if (bout.winnerId === bout.red.id) return "red";
  if (bout.winnerId === bout.blue.id) return "blue";
  return null;
}

const lastName = (name: string) => displayLastName(name) || name;

// ── «El estelar, en cifras» ────────────────────────────────────────────────

export type FiguresHeadline = {
  pre: string;
  /** The red figure («entonación» B); "" for the neutral line. */
  figure: string;
  post: string;
};

export type ScorecardLine =
  | { kind: "cards"; cards: FightScorecard[] }
  | { kind: "pending" };

export type MainFigures = {
  source: MainStats["source"];
  headline: FiguresHeadline;
  lede: string | null;
  redName: string;
  blueName: string;
  winnerCorner: "red" | "blue" | null;
  rows: MirrorRow[];
  /** null = no line at all. */
  scorecards: ScorecardLine | null;
};

/** Below this gap the strikes are «igualados»: no red figure. */
export const MIN_STRIKE_GAP = 5;
/** …and «igualados» only if the lesser figure is at least this share of the greater. */
export const EVEN_STRIKE_RATIO = 0.7;
/** Days after the event during which missing cards are «on their way». */
export const CARDS_PENDING_DAYS = 7;

/** «56 %» with a no-break space: the sign never drops to the next line. */
export function percent(value: number): string {
  return `${Math.round(value * 100)}${String.fromCharCode(0xa0)}%`;
}

function pct(landed: number | null, attempted: number | null): string | undefined {
  if (landed == null || attempted == null || attempted <= 0) return undefined;
  return percent(landed / attempted);
}

const count = (value: number | null) => (value == null ? "—" : String(value));
const pair = (landed: number | null, attempted: number | null) =>
  landed == null ? "—" : attempted == null ? String(landed) : `${landed} de ${attempted}`;

/** Whole days from the event's civil date to `now` (UTC), or null. */
function daysSince(eventDate: string | null, now: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDate ?? "");
  if (!m) return null;
  const event = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((today - event) / 86_400_000);
}

export function buildMainFigures(input: {
  bout: EventBout;
  raw: MainFightRaw;
  eventDate: string | null;
  now: Date;
}): MainFigures | null {
  const { bout, raw } = input;
  const stats = resolveMainStats(raw, bout.red.id, bout.blue.id);
  if (!stats) return null;
  const { red, blue } = stats;
  const redName = lastName(bout.red.name);
  const blueName = lastName(bout.blue.name);
  const winnerCorner = winnerCornerOf(bout);
  const kind = methodKind(bout.method, bout.winnerId);

  // The headline: who landed more significant strikes, and by how many.
  const rs = red.ssl ?? 0;
  const bs = blue.ssl ?? 0;
  const gap = Math.abs(rs - bs);
  let headline: FiguresHeadline;
  if (gap < MIN_STRIKE_GAP) {
    // «Igualados» only when the split is even too: a 3-0 flash KO (or 0-0)
    // is not «igualados», it is that there was hardly any striking.
    const even = Math.min(rs, bs) >= EVEN_STRIKE_RATIO * Math.max(rs, bs) && Math.max(rs, bs) > 0;
    headline = { pre: `${even ? "Igualados en el golpeo" : "Apenas hubo golpeo"}: ${rs} a ${bs}`, figure: "", post: "" };
  } else {
    const more: "red" | "blue" = rs > bs ? "red" : "blue";
    const who = more === "red" ? redName : blueName;
    const lost = winnerCorner != null && winnerCorner !== more;
    headline = { pre: `${who} conectó `, figure: String(gap), post: lost ? " golpes más, y perdió" : " golpes más" };
  }

  // The lede: how the winner won when it was not with the hands.
  let lede: string | null = null;
  if (winnerCorner) {
    const w = winnerCorner === "red" ? red : blue;
    const name = winnerCorner === "red" ? redName : blueName;
    const tdl = w.tdl ?? 0;
    const ctrl = w.ctrl ?? 0;
    // A KO is not «won with the wrestling», whatever the takedowns before it.
    if (kind !== "ko" && (tdl >= 2 || ctrl >= 60)) {
      const parts = [
        tdl > 0 ? `${tdl} ${tdl === 1 ? "derribo" : "derribos"}${w.tda != null ? ` de ${w.tda}` : ""}` : null,
        ctrl > 0 ? `${controlWords(ctrl)} de control` : null,
      ].filter(Boolean);
      lede = `${name} ganó con la lucha: ${parts.join(" y ")}.`;
    } else if ((kind === "ko" || kind === "sub") && bout.endRound != null) {
      lede = `Lo acabó en el ${ordinal(bout.endRound)} asalto.`;
    }
  }

  const row = (
    key: string,
    label: string,
    r: number | null,
    b: number | null,
    show: (v: number | null) => string = count,
    subs?: [string | undefined, string | undefined],
  ): MirrorRow => ({
    key,
    label,
    red: show(r),
    blue: show(b),
    ...(subs?.[0] ? { redSub: subs[0] } : {}),
    ...(subs?.[1] ? { blueSub: subs[1] } : {}),
    redNum: r,
    blueNum: b,
  });
  const rows: MirrorRow[] = [
    row("sig", "Golpes significativos", red.ssl, blue.ssl, count, [pct(red.ssl, red.ssa), pct(blue.ssl, blue.ssa)]),
    {
      key: "td",
      label: "Derribos",
      red: pair(red.tdl, red.tda),
      blue: pair(blue.tdl, blue.tda),
      redNum: red.tdl,
      blueNum: blue.tdl,
    },
    row("ctrl", "Control en el suelo", red.ctrl, blue.ctrl, (v) => formatControlTime(v)),
    row("head", "A la cabeza", red.hl, blue.hl),
    row("body", "Al cuerpo", red.bl, blue.bl),
    row("leg", "A las piernas", red.ll, blue.ll),
  ];

  // The judges' cards: the real ones; or, on a decision without them yet and
  // within a week of the event, the empty slots; after that, no line.
  let scorecards: ScorecardLine | null = null;
  if (raw.scorecards.length > 0) {
    scorecards = { kind: "cards", cards: raw.scorecards };
  } else if (isDecisionMethod(bout.method)) {
    const days = daysSince(input.eventDate, input.now);
    if (days != null && days <= CARDS_PENDING_DAYS) scorecards = { kind: "pending" };
  }

  return { source: stats.source, headline, lede, redName, blueName, winnerCorner, rows, scorecards };
}

// ── «La noche, en 4 cifras» ────────────────────────────────────────────────

export type NightBox = {
  key: "methods" | "fastest" | "upset" | "time";
  /** The figure («3 · 2 · 9», «3:24», «27 %», «3 h 10 min»). */
  figure: string;
  /** The bold lead-in of the text («La más rápida.»), if any. */
  lead: string | null;
  /** The sentence, desktop. */
  text: string;
  /** The short sentence of the phone (mock-up A, 390 px). */
  short: string;
  /** Only the methods box: the segmented bar. */
  split?: { ko: number; sub: number; dec: number };
  /** [cartel] Whose figure it is, when it has an owner: his bust beside it. */
  who?: { name: string; headshotUrl: string | null; corner: "red" | "blue"; division: string | null };
};

export type NightFigures = { boxes: NightBox[] };

const owner = (b: EventBout, corner: "red" | "blue"): NightBox["who"] => ({
  name: b[corner].name,
  headshotUrl: b[corner].headshotUrl,
  corner,
  division: b.weightClass,
});

export function buildNightFigures(bouts: EventBout[]): NightFigures | null {
  const done = bouts
    .filter((b) => b.status !== "cancelled")
    .map((b) => ({ b, kind: methodKind(b.method, b.winnerId), corner: winnerCornerOf(b) }))
    .filter((x): x is typeof x & { kind: MethodKind } => x.kind != null);
  const boxes: NightBox[] = [];
  const n = done.length;
  if (n === 0) return null;

  // 1 · How they ended. A DQ, an overturned result or a draw is «other»: it
  // counts in the n and is said apart, never inside the three figures.
  const ko = done.filter((x) => x.kind === "ko").length;
  const sub = done.filter((x) => x.kind === "sub").length;
  const dec = done.filter((x) => x.kind === "dec").length;
  const other = n - ko - sub - dec;
  const otherText =
    other === 0 ? "" : other === 1 ? " (1 acabó de otra forma)" : ` (${other} acabaron de otra forma)`;
  boxes.push({
    key: "methods",
    figure: `${ko} · ${sub} · ${dec}`,
    lead: null,
    text: `por KO/TKO · por sumisión · a los puntos, de ${n} ${n === 1 ? "combate" : "combates"}${otherText}`,
    short: "KO/TKO · sumisión · a los puntos",
    split: { ko, sub, dec },
  });

  // 2 · The quickest finish (KO/TKO or submission), by time fought.
  let fastest: { x: (typeof done)[number]; t: number } | null = null;
  for (const x of done) {
    if ((x.kind !== "ko" && x.kind !== "sub") || !x.corner) continue;
    const t = elapsedSeconds(x.b.endRound, x.b.endTime);
    if (t == null) continue;
    if (!fastest || t < fastest.t) fastest = { x, t };
  }
  if (fastest) {
    const { b, kind, corner } = fastest.x;
    const w = corner === "red" ? b.red.name : b.blue.name;
    const l = lastName(corner === "red" ? b.blue.name : b.red.name);
    const round = ordinal(b.endRound as number);
    boxes.push({
      key: "fastest",
      figure: (b.endTime ?? "").trim(),
      lead: "La más rápida.",
      text: `${w} ${kind === "sub" ? "somete" : "tumba"} a ${l} en el ${round} asalto.`,
      short: `La más rápida: ${w}, ${round} asalto`,
      who: owner(b, corner as "red" | "blue"),
    });
  }

  // 3 · The biggest upset: the winner the bookmakers gave least (vig removed).
  let upset: { x: (typeof done)[number]; p: number } | null = null;
  for (const x of done) {
    if (!x.corner) continue;
    const market = marketFavorite(x.b.oddsRed, x.b.oddsBlue);
    if (!market) continue;
    const p = x.corner === "red" ? market.redImplied : market.blueImplied;
    if (!upset || p < upset.p) upset = { x, p };
  }
  if (upset && Math.round(upset.p * 100) < 50) {
    const { b, kind, corner } = upset.x;
    const w = corner === "red" ? b.red.name : b.blue.name;
    const l = lastName(corner === "red" ? b.blue.name : b.red.name);
    const when = b.endRound != null ? ` en el ${ordinal(b.endRound)} asalto` : "";
    const how =
      kind === "ko"
        ? `tumba a ${l}${when}`
        : kind === "sub"
          ? `somete a ${l}${when}`
          : kind === "dec"
            ? `gana a ${l} a los puntos`
            : `gana a ${l}`;
    const shortHow =
      kind === "ko" && b.endRound != null
        ? `, KO en el ${ordinal(b.endRound)}`
        : kind === "sub" && b.endRound != null
          ? `, sumisión en el ${ordinal(b.endRound)}`
          : kind === "dec"
            ? ", a los puntos"
            : "";
    boxes.push({
      key: "upset",
      figure: percent(upset.p),
      // «para las casas» is what says the «27 %» is theirs
      lead: "La mayor sorpresa para las casas.",
      text: `${w} ${how}.`,
      short: `Sorpresa para las casas: ${w}${shortHow}`,
      who: owner(b, corner as "red" | "blue"),
    });
  }

  // 4 · Time fought in the cage, from end_round/end_time. A result without
  // its time would make it a lie: then no box.
  const times = done.map((x) => elapsedSeconds(x.b.endRound, x.b.endTime));
  if (times.every((t): t is number => t != null)) {
    const total = times.reduce((a, t) => a + t, 0);
    boxes.push({
      key: "time",
      figure: formatFightTime(total),
      lead: "De pelea",
      text: `dentro de la jaula, ${n === 1 ? "en su único combate" : `sumando los ${n} combates`}.`,
      short: "De pelea en la jaula",
    });
  }

  return { boxes };
}

/** «La noche, en 4 cifras» / «en 3 cifras» / «en una cifra». */
export function nightTitle(boxes: number): string {
  return boxes === 1 ? "La noche, en una cifra" : `La noche, en ${boxes} cifras`;
}
