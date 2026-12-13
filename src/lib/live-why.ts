import { displayLastName } from "@/lib/fight-headline";
import { factorSentence } from "@/lib/forecast-board";
import type { WhyFactor } from "@/lib/forecasts";
import { alignForecastRows, type TallyRow } from "@/lib/model-tally";

// [t6-4] Mejora 1 (the owner's option 1, maqueta-t6-4-directo-4-mejoras.html,
// 8-dic-2026): under the casas/modelo bar, «Por qué el modelo va con X» in
// up to three lines, with his corner's colour. [n-18] (the owner, 12-dic) Only
// the reasons in HIS favour: «va con Elliott» listed «Wellmaker es unos 6 años
// más joven». With none, no block. (The fight's page lists them all because it
// labels each with «a favor de X».) The sentences are factorSentence's (the ones of the fight's page) over the
// factors frozen before the night, with the value the model saw (red minus
// blue AT THE FREEZE). A factor with no sentence written is skipped and the
// next one enters. Pure; never /api/predict.

export type WhySeg = string | { b: string };
export type WhyLine = { side: "red" | "blue"; segs: WhySeg[] };
export type ModelWhy = { pick: { side: "red" | "blue"; name: string }; lines: WhyLine[] };

type Fighter = { id: number | null; name: string };

const MAX_LINES = 3;
// Stand-ins for the names, so the sentence can be cut around them for the bold.
const RED = "\u0001R\u0001";
const BLUE = "\u0001B\u0001";

export function modelWhy(
  forecast: { redId: number; blueId: number; pRed: number; why?: readonly WhyFactor[] } | null | undefined,
  bout: { red: Fighter; blue: Fighter },
): ModelWhy | null {
  if (!forecast?.why || forecast.why.length === 0) return null;
  const same = forecast.redId === bout.red.id && forecast.blueId === bout.blue.id;
  const swapped = forecast.redId === bout.blue.id && forecast.blueId === bout.red.id;
  if (!same && !swapped) return null;
  // Today's corners, whatever they were at the freeze.
  const pRed = same ? forecast.pRed : 1 - forecast.pRed;
  if (!Number.isFinite(pRed) || pRed === 0.5) return null;
  const last = (f: Fighter) => displayLastName(f.name) || f.name;
  const names = { [RED]: last(same ? bout.red : bout.blue), [BLUE]: last(same ? bout.blue : bout.red) };
  const side = pRed > 0.5 ? "red" : "blue";
  const pick = side === "red" ? bout.red : bout.blue;
  // The pick's stand-in: the freeze's corners, as the sentences are written.
  const own = pick.id === forecast.redId ? RED : BLUE;

  const lines: WhyLine[] = [];
  for (const f of forecast.why) {
    if (lines.length >= MAX_LINES) break;
    // [n-18] Only what favours the pick: the factor pushes towards him AND the sentence is about
    // him (every sentence opens with whoever it praises).
    if (f.fighterId !== pick.id) continue;
    const sentence = factorSentence(f.name, f.value, RED, BLUE);
    if (!sentence?.startsWith(own)) continue;
    const segs: WhySeg[] = sentence
      .split(/(\u0001[RB]\u0001)/u)
      .filter((part) => part !== "")
      .map((part) => (part === RED || part === BLUE ? { b: names[part] } : part));
    lines.push({ side, segs });
  }
  if (lines.length === 0) return null;
  return { pick: { side, name: last(pick) }, lines };
}

type WhyForecast = { fightId: number; redId: number; blueId: number; pRed: number; why?: readonly WhyFactor[] };

/**
 * The why of one fight of the night, from the SAME forecast the bar «Casas y
 * modelo» and «La noche» use: alignForecastRows reconciles swapped corners and
 * a «pareja barajada» (a forecast frozen under another fight id). Review
 * 8-dic: a plain find by fight id gave the why of another pair (null) while
 * the bar showed the model.
 */
export function modelWhyFor(
  rows: readonly TallyRow[],
  forecasts: readonly WhyForecast[],
  bout: { fightId: number; red: Fighter; blue: Fighter },
): ModelWhy | null {
  return modelWhy(alignForecastRows(rows, forecasts, (f) => f.pRed).get(bout.fightId)?.forecast, bout);
}
