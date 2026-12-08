import type { BoutSection } from "@/lib/event-sections";
import { boutOutcome } from "@/lib/fight-result";
import { alignForecasts, type ModelForecast, type TallyRow } from "@/lib/model-tally";
import type { EventBout } from "@/lib/types";

// [p-2] «Pronósticos de la velada» on /eventos/[id], from the forecasts frozen
// in fight_forecasts (migration 035) before the night. Pure: the card and the
// forecasts in, the block out (lib/queries/model-forecasts.ts reads them).
//
// Three sources can be frozen per fight (035): 'ours' («Pronóstico MMA
// Status», the Friday flow), 'model' and 'casas' (the bookmakers without the
// margin). The MAIN pick is ours when the night has it and the model when not
// (the 1105, the first frozen night, only has model and casas). The bookmakers
// are never the main pick: that is the card's own «Favorito de las casas».
//
// Corners and «pareja barajada» are reconciled by model-tally.ts
// (alignForecasts), the same rules as /en-vivo and as the ingesta's «medir»,
// so the event and the night never count differently.

export type ForecastSource = "ours" | "model" | "casas";

/** One reason of the model (detail.topFeatures), pointing at the FIGHTER it favours. */
export type ForecastFactor = { name: string; fighterId: number; weight: number };
/**
 * [t6-4] A model's factor with the value it saw (red minus blue AT THE FREEZE),
 * for the sentences of «Por qué el modelo va con X» on /en-vivo (lib/live-why.ts).
 */
export type WhyFactor = ForecastFactor & { value: number | null };

/** A frozen forecast with what the block shows besides p (reason, few data, factors). */
export type FrozenForecast = ModelForecast & {
  source: ForecastSource;
  /** The phrase of the why: only ours writes one (035); null otherwise, and then none is shown. */
  reason: string | null;
  /** The model's lowConfidence (fewer than 3 prior UFC fights on a side). */
  lowConfidence: boolean;
  factors: ForecastFactor[];
  /** [t6-4] Every factor frozen (up to 5), by weight, with its value: only the model's, only /en-vivo reads it. */
  why?: WhyFactor[];
  /**
   * [d-20] When it was frozen (fight_forecasts.frozen_at, an ISO instant); null
   * when the read did not bring it. Optional: a forecast built by hand has none.
   */
  frozenAt?: string | null;
};

export type EventForecasts = Record<ForecastSource, FrozenForecast[]>;

export type Corner = "red" | "blue";

/** The favourite and its % (rounded): `corner` null is «a la par» (p exactly 0.5). */
export function favoriteOf(pRed: number): { corner: Corner | null; pct: number } {
  const corner: Corner | null = pRed > 0.5 ? "red" : pRed < 0.5 ? "blue" : null;
  return { corner, pct: Math.round(Math.max(pRed, 1 - pRed) * 100) };
}

export type ConfidenceTier = "alta" | "media" | "pareja";

/**
 * The cuts of the approved mock-up (pronosticos-v2.html, 28-nov-2026): Alta
 * from 65 %, Media from 56 to 64 %, Pareja at 55 % or less. Why there:
 * - 65 % is where the bookmakers' favourite already sits on a UFC night (their
 *   favourites win 65-68 % of fights, MODEL_CARD.md): a pick at 65 % or more
 *   is as clear as the market's usual favourite.
 * - 55 % or less is a coin with a little weight: the model's out-of-sample
 *   Brier is 0.2266 against the 0.25 of saying 50 % to everything
 *   (model_metrics.md), so a few points over 50 tell little. It is «Pareja»,
 *   never a favourite with confidence.
 * - With few data (`lowConfidence`: a side with fewer than 3 prior UFC fights,
 *   prediction/api.py) the number is noisy by the model's own word, so it
 *   never says «Alta»: it stays at «Media».
 * It works on the ROUNDED % (`favoriteOf`), so the plate and the figure shown
 * never disagree (a 64.6 % reads 65 % and is Alta).
 */
export const TIER_ALTA_MIN = 65;
export const TIER_MEDIA_MIN = 56;

export function confidenceTier(pct: number, lowConfidence = false): ConfidenceTier {
  if (pct >= TIER_ALTA_MIN) return lowConfidence ? "media" : "alta";
  if (pct >= TIER_MEDIA_MIN) return "media";
  return "pareja";
}

export type ForecastLine = {
  corner: Corner | null;
  pct: number;
  tier: ConfidenceTier;
  lowConfidence: boolean;
  reason: string | null;
  factors: ForecastFactor[];
};

/** Past card only: did the main pick win? «even» = «a la par»; «nodecision» = draw or no contest. */
export type Verdict = "hit" | "miss" | "even" | "nodecision";

export type ForecastRow = {
  bout: EventBout;
  /**
   * Whose is `main`: the block's source, or the model on a fight that lacks
   * ours (a night with ours on only some fights never hides the model's rest).
   */
  source: "ours" | "model";
  main: ForecastLine;
  /** The model under the main pick: only when the main pick is ours. */
  model: ForecastLine | null;
  casas: ForecastLine | null;
  /** null = no result yet (or an upcoming card). */
  verdict: Verdict | null;
};

export type ForecastSectionView = { key: string; label: string; rows: ForecastRow[] };

export type ForecastBlock = {
  source: "ours" | "model";
  sections: ForecastSectionView[];
  /** Every row, whoever's its main pick. */
  total: number;
  /** The headline's figures (`tiers`, `tally`) count only the rows whose main pick is `source`'s. */
  tiers: Record<ConfidenceTier, number>;
  /** Fights with the bookmakers' forecast frozen too, and how many of them back the other corner. */
  withCasas: number;
  differsFromCasas: number;
  /** Over the decided fights (red or blue won), «a la par» counted and never a hit; null with none. */
  tally: { ok: number; n: number } | null;
};

function tallyRow(bout: EventBout): TallyRow {
  return {
    bout,
    outcome: boutOutcome({ winnerId: bout.winnerId, method: bout.method, redId: bout.red.id, blueId: bout.blue.id }),
  };
}

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** fight id → the aligned line of one source (p for TODAY's red corner, its forecast's extras). */
function linesOf(rows: TallyRow[], list: FrozenForecast[]): Map<number, ForecastLine> {
  const pByFight = alignForecasts(rows, list);
  // The extras go with the PAIR (alignForecasts may have moved a forecast to
  // another fight id): one pair fights once a night.
  const byPair = new Map(list.map((f) => [pairKey(f.redId, f.blueId), f]));
  const out = new Map<number, ForecastLine>();
  for (const row of rows) {
    const p = pByFight.get(row.bout.fightId);
    const { red, blue } = row.bout;
    if (p == null || red.id == null || blue.id == null) continue;
    const f = byPair.get(pairKey(red.id, blue.id));
    const { corner, pct } = favoriteOf(p);
    const lowConfidence = f?.lowConfidence ?? false;
    out.set(row.bout.fightId, {
      corner,
      pct,
      tier: confidenceTier(pct, lowConfidence),
      lowConfidence,
      reason: f?.reason?.trim() || null,
      factors: f?.factors ?? [],
    });
  }
  return out;
}

function verdictOf(row: TallyRow, main: ForecastLine): Verdict | null {
  const o = row.outcome;
  if (o == null) return null;
  if (o === "draw" || o === "nc") return "nodecision";
  if (main.corner == null) return "even";
  return main.corner === o ? "hit" : "miss";
}

/**
 * What each source is called on the page, in ONE place. «Pronóstico MMA
 * Status» is ours (the Friday flow, 035: source 'ours'), never the model's
 * figure under another name: a night with only the model frozen (the 1105)
 * shows «Modelo MMA Status». The name was provisional in the mock-up
 * (notas.md, PV_NAME): change it here.
 */
export const FORECAST_LABEL: Record<ForecastSource, string> = {
  ours: "Pronóstico MMA Status",
  model: "Modelo MMA Status",
  casas: "Favorito de las casas",
};

/** The subject of the block's headline («Nuestro pronóstico acertó…», «El modelo: …»). */
const SUBJECT: Record<"ours" | "model", string> = { ours: "Nuestro pronóstico", model: "El modelo" };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * The block's headline, written from the data (the figure in <b>): before the
 * night, the tiers; once there are results, the hits over the decided fights.
 */
export function forecastHeadline(block: ForecastBlock): { pre: string; figure: string; post: string } {
  const who = SUBJECT[block.source];
  if (block.tally) {
    return { pre: `${who} acertó `, figure: `${block.tally.ok}`, post: ` de ${block.tally.n}` };
  }
  const { alta, media, pareja } = block.tiers;
  const parejos = `${pareja} ${plural(pareja, "parejo", "parejos")}`;
  if (alta > 0) {
    const rest = [media > 0 ? `${media} de confianza media` : null, pareja > 0 ? parejos : null].filter(Boolean);
    return {
      pre: `${who}: `,
      figure: `${alta}`,
      post: ` ${plural(alta, "combate claro", "combates claros")}${rest.length ? `, ${rest.join(" y ")}` : ""}`,
    };
  }
  if (media > 0) {
    return {
      pre: `${who}: `,
      figure: `${media}`,
      post: ` de confianza media${pareja > 0 ? ` y ${parejos}` : ""}; ninguno claro`,
    };
  }
  return { pre: `${who}: `, figure: `${pareja}`, post: ` ${plural(pareja, "combate parejo", "combates parejos")}; ninguno claro` };
}

export function buildForecastBlock(sections: BoutSection[], forecasts: EventForecasts): ForecastBlock | null {
  const rows = sections.flatMap((s) => s.bouts.map(tallyRow));
  const ours = linesOf(rows, forecasts.ours);
  const model = linesOf(rows, forecasts.model);
  const casas = linesOf(rows, forecasts.casas);
  const source = ours.size > 0 ? "ours" : model.size > 0 ? "model" : null;
  if (source == null) return null;
  const mainLines = source === "ours" ? ours : model;
  const outcomeById = new Map(rows.map((r) => [r.bout.fightId, r]));

  const tiers: Record<ConfidenceTier, number> = { alta: 0, media: 0, pareja: 0 };
  let total = 0;
  let withCasas = 0;
  let differsFromCasas = 0;
  let ok = 0;
  let n = 0;
  const views: ForecastSectionView[] = [];
  for (const s of sections) {
    const list: ForecastRow[] = [];
    for (const bout of s.bouts) {
      // [codex-4] A fight without ours falls back to the model: one ours never hides the rest.
      const own = mainLines.get(bout.fightId);
      const main = own ?? model.get(bout.fightId);
      if (!main) continue;
      const rowSource: ForecastBlock["source"] = own ? source : "model";
      const c = casas.get(bout.fightId) ?? null;
      const verdict = verdictOf(outcomeById.get(bout.fightId)!, main);
      list.push({
        bout,
        source: rowSource,
        main,
        model: rowSource === "ours" ? (model.get(bout.fightId) ?? null) : null,
        casas: c,
        verdict,
      });
      total += 1;
      if (rowSource !== source) continue;
      tiers[main.tier] += 1;
      if (c) {
        withCasas += 1;
        if (c.corner != null && main.corner != null && c.corner !== main.corner) differsFromCasas += 1;
      }
      if (verdict === "hit" || verdict === "miss" || verdict === "even") {
        n += 1;
        if (verdict === "hit") ok += 1;
      }
    }
    if (list.length > 0) views.push({ key: s.key, label: s.label, rows: list });
  }
  return { source, sections: views, total, tiers, withCasas, differsFromCasas, tally: n > 0 ? { ok, n } : null };
}

// ---------------------------------------------------------------------------
// [p-5] «Historial de aciertos»: every event with something frozen, measured
// against the official results with the rules above (and those of
// congelar_pronosticos.py «medir»): «a la par» counts in n and is never a hit,
// a draw or a no contest is left out, a fight with no result yet too. Brier
// over the same n: the mean of (p for the winner's corner - 1)², i.e.
// (p_red - [red won])². Only real data: a night is measured once EVERY fight
// with a forecast has its official result (a night half way is «sin medir» and
// stays out of the totals), never a zero.

export type HistoryEvent = { eventId: number; name: string; date: string | null };
/** A non-cancelled fight of an event with forecasts, with TODAY's corners and its result. */
export type HistoryFight = {
  eventId: number;
  fightId: number;
  redId: number | null;
  blueId: number | null;
  winnerId: number | null;
  method: string | null;
};
export type HistoryForecast = ModelForecast & { source: ForecastSource; eventId: number };

export type SourceScore = {
  ok: number;
  n: number;
  /** Of `n`, the «a la par» ones (never a hit). */
  even: number;
  /** null with n = 0. */
  brier: number | null;
};

export type HistoryRow = {
  eventId: number;
  name: string;
  date: string | null;
  /** Fights of the night with a forecast of any source. */
  fights: number;
  /** [codex-6] The sources frozen that night (measured or not), in ORDER: the band's columns come from here. */
  sources: ForecastSource[];
  /**
   * [codex-5] Every fight with a forecast has its official result (a winner,
   * a draw or a no contest): the night is over. Until then it is pending, even
   * with some results in.
   */
  finished: boolean;
  /** Finished, and some source has a decided fight to count. Only these enter the totals. */
  measured: boolean;
  scores: Partial<Record<ForecastSource, SourceScore>>;
};

export type ForecastHistory = {
  /** Newest first. */
  rows: HistoryRow[];
  /** Measured nights. */
  measured: number;
  totals: Partial<Record<ForecastSource, SourceScore>>;
};

type Acc = { ok: number; n: number; even: number; sq: number };

function scoreOf(rows: readonly TallyRow[], list: readonly ModelForecast[]): Acc {
  const pByFight = alignForecasts(rows, list);
  const acc: Acc = { ok: 0, n: 0, even: 0, sq: 0 };
  for (const row of rows) {
    const p = pByFight.get(row.bout.fightId);
    if (p == null || (row.outcome !== "red" && row.outcome !== "blue")) continue;
    acc.n += 1;
    if (p === 0.5) acc.even += 1;
    else if ((p > 0.5 ? "red" : "blue") === row.outcome) acc.ok += 1;
    acc.sq += (p - (row.outcome === "red" ? 1 : 0)) ** 2;
  }
  return acc;
}

const finish = (a: Acc): SourceScore => ({ ok: a.ok, n: a.n, even: a.even, brier: a.n > 0 ? a.sq / a.n : null });

/**
 * [d-20] The Brier of one source over a card's decided fights, with the same
 * rules as the history (and as model-tally's count: the same n). Null with
 * none decided. «La sala» sets the model's against the bookmakers' with it.
 */
export function brierOf(rows: readonly TallyRow[], list: readonly ModelForecast[]): number | null {
  return finish(scoreOf(rows, list)).brier;
}

export function buildForecastHistory(
  events: readonly HistoryEvent[],
  fights: readonly HistoryFight[],
  forecasts: readonly HistoryForecast[],
): ForecastHistory {
  const totals = new Map<ForecastSource, Acc>();
  const rows: HistoryRow[] = [];
  for (const ev of events) {
    const tallyRows: TallyRow[] = fights
      .filter((f) => f.eventId === ev.eventId)
      .map((f) => ({
        bout: { fightId: f.fightId, red: { id: f.redId }, blue: { id: f.blueId } },
        outcome: boutOutcome({ winnerId: f.winnerId, method: f.method, redId: f.redId, blueId: f.blueId }),
      }));
    const mine = forecasts.filter((f) => f.eventId === ev.eventId);
    if (mine.length === 0) continue;
    const scores: Partial<Record<ForecastSource, SourceScore>> = {};
    const covered = new Set<number>();
    const accs = new Map<ForecastSource, Acc>();
    const frozen: ForecastSource[] = [];
    for (const source of ["ours", "model", "casas"] as const) {
      const list = mine.filter((f) => f.source === source);
      if (list.length === 0) continue;
      frozen.push(source);
      for (const id of alignForecasts(tallyRows, list).keys()) covered.add(id);
      const acc = scoreOf(tallyRows, list);
      if (acc.n === 0) continue;
      accs.set(source, acc);
      scores[source] = finish(acc);
    }
    const finished = covered.size > 0 && tallyRows.every((r) => !covered.has(r.bout.fightId) || r.outcome != null);
    const measured = finished && accs.size > 0;
    if (measured) {
      for (const [source, acc] of accs) {
        const t = totals.get(source) ?? { ok: 0, n: 0, even: 0, sq: 0 };
        totals.set(source, { ok: t.ok + acc.ok, n: t.n + acc.n, even: t.even + acc.even, sq: t.sq + acc.sq });
      }
    }
    rows.push({
      eventId: ev.eventId,
      name: ev.name,
      date: ev.date,
      fights: covered.size,
      sources: frozen,
      finished,
      measured,
      scores,
    });
  }
  rows.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.eventId - a.eventId);
  return {
    rows,
    measured: rows.filter((r) => r.measured).length,
    totals: Object.fromEntries([...totals].map(([s, a]) => [s, finish(a)])),
  };
}
