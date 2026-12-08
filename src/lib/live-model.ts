import { cardPick } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import type { BoutOutcome } from "@/lib/fight-result";
import { favoriteOf } from "@/lib/forecasts";
import { marketFavorite } from "@/lib/odds";
import type { EventBout } from "@/lib/types";

// [t6-4] Mejora 2 (the owner's option 3 of maqueta-t6-4-directo-4-mejoras.html,
// 8-dic-2026): the model against the bookmakers on /en-vivo. In AHORA, one bar
// with two needles (grey the bookmakers, white the model) and «≠ No coinciden»
// when each backs a different fighter; in «Combate a combate», ONE mark only
// when they disagree. Only with the model's forecast FROZEN before the night
// (fight_forecasts, source 'model'): never /api/predict on the night.
//
// Pure: `modelRed` is the frozen p for TODAY's red corner, already reconciled
// (lib/model-tally.ts alignForecasts: swapped corners, «pareja barajada»).

type Side = "red" | "blue";

export type PickLine = {
  /** The fighter it backs; null «a la par». */
  corner: Side | null;
  /** That fighter's last name (null corner: ""). */
  name: string;
  /** The backed fighter's %, rounded (50 «a la par»). */
  pct: number;
  /** p for the red corner. */
  pRed: number;
};

export type ModelVsCasas = {
  model: PickLine;
  casas: PickLine;
  /** Both back someone, and not the same fighter. */
  differ: boolean;
  /** Once someone won: did each one's pick win? null with no winner yet, or «a la par». */
  modelHit: boolean | null;
  casasHit: boolean | null;
};

type RowLike = { bout: EventBout; outcome: BoutOutcome | null };

const lastOf = (name: string) => displayLastName(name) || name;

function line(bout: EventBout, pRed: number, corner: Side | null): PickLine {
  const fighter = corner === "red" ? bout.red : corner === "blue" ? bout.blue : null;
  return { corner, name: fighter ? lastOf(fighter.name) : "", pct: favoriteOf(pRed).pct, pRed };
}

function hitOf(corner: Side | null, outcome: BoutOutcome | null): boolean | null {
  if (corner == null || (outcome !== "red" && outcome !== "blue")) return null;
  return corner === outcome;
}

/**
 * The two readings of one fight, or null without a frozen model figure or
 * without odds (the page keeps today's odds bar then). The bookmakers' side is
 * cardPick's (an even line, rounded 50/50, backs nobody); the model's,
 * favoriteOf's (exactly 0.5 backs nobody).
 */
export function modelVsCasas(row: RowLike, modelRed: number | null | undefined): ModelVsCasas | null {
  if (modelRed == null || !Number.isFinite(modelRed)) return null;
  const market = marketFavorite(row.bout.oddsRed, row.bout.oddsBlue);
  const pick = cardPick(row.bout);
  if (!market || pick.kind === "none") return null;
  const model = line(row.bout, modelRed, favoriteOf(modelRed).corner);
  const casas = line(row.bout, market.redImplied, pick.kind === "fav" ? pick.corner : null);
  return {
    model,
    casas,
    differ: model.corner != null && casas.corner != null && model.corner !== casas.corner,
    modelHit: hitOf(model.corner, row.outcome),
    casasHit: hitOf(casas.corner, row.outcome),
  };
}

export type RowModelMark = { kind: "differ"; name: string } | { kind: "hit" } | { kind: "miss" };

/**
 * The row's mark: only when the model and the bookmakers disagree. Before a
 * winner, «≠ Modelo: X»; once someone won, «✓ Acertó el modelo» or «✗ Falló el
 * modelo». A draw or a no contest after a disagreement: nothing to say.
 */
export function rowModelMark(row: RowLike, modelRed: number | null | undefined): RowModelMark | null {
  const v = modelVsCasas(row, modelRed);
  if (!v || !v.differ) return null;
  if (row.outcome == null) return { kind: "differ", name: v.model.name };
  if (v.modelHit == null) return null;
  return { kind: v.modelHit ? "hit" : "miss" };
}
