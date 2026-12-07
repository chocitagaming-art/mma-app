import type { FighterHistoryItem } from "@/lib/types";

// Badge de promoción (S3-G): UFC rojo, Bellator ámbar, Contender Series
// violeta, resto (regionales) gris con su nombre corto. Compartido entre la
// tabla del historial de la ficha y el tile "Última pelea" del hero (fallback
// regional): mismo label y mismas clases en ambos sitios. Helper puro para
// poder testear el mapping aislado.
export type PromotionBadge = {
  label: string;
  className: string;
};

// Promociones con color propio. La clave es el nombre EXACTO que guarda
// fight_history_espn.promotion: 'BFC Contender Series' o 'Contenders' son
// regionales y se quedan en gris. El contraste de estas clases lo mide
// contrast.test.ts leyendo la paleta real de Tailwind, en los dos temas y
// también con la fila del historial en hover (--muted).
const TINTED_PROMOTIONS = new Map<string, string>([
  // amber-800 en claro: amber-600 daba 2.84:1 sobre la card blanca, bajo el
  // 4.5:1 de WCAG AA (revisión adversarial).
  [
    "Bellator",
    "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-400",
  ],
  // Dana White's Contender Series: ESPN lo publica bajo la liga UFC, pero no
  // es un combate UFC. En oscuro, violet-300 y no -400: con la fila en hover
  // el 400 se queda en 4,56:1, sin margen; el 300 da 7,0.
  [
    "Contender Series",
    "bg-violet-500/15 text-violet-800 dark:bg-violet-400/15 dark:text-violet-300",
  ],
]);

export function promotionBadge(
  fight: Pick<FighterHistoryItem, "origin" | "promotion">,
): PromotionBadge {
  const isEspnRow = fight.origin === "espn";
  const label = isEspnRow ? (fight.promotion ?? "Otra") : "UFC";
  const className = !isEspnRow
    ? "bg-primary/10 text-primary"
    : (TINTED_PROMOTIONS.get(fight.promotion ?? "") ??
      "bg-muted text-muted-foreground");

  return { label, className };
}

export type TitlePlate = {
  /** What the gold plate says: «Título» or «Título LFA». */
  text: string;
  /** Its accessible name (and tooltip, for a promotion cut short). */
  label: string;
};

/**
 * [e-titulo-corto] (the owner, Ronda 3, 7-dic-2026): short names for the gold
 * plate. ESPN writes the event's promotion as it likes («2022 PFL World
 * Championship», «KSW 101 Le Classique», «Cage Fury Fighting Championhsips»):
 * 73 of the 437 promotions with a title fight in fight_history_espn (199
 * fights) did not fit the plate and were cut with «…». First match wins; the
 * rest keep their name (and the CSS ellipsis, with the full name in title).
 */
const SHORT_PROMOTIONS: readonly (readonly [RegExp, string])[] = [
  [/\bPFL\b/, "PFL"],
  [/^Bellator\b/i, "Bellator"],
  [/^(Cage Warriors\b|CWFC$)/i, "Cage Warriors"],
  [/^KSW\b/i, "KSW"],
  [/^LFA\b/i, "LFA"],
  // not «One Pride MMA» (Trinidad): only ONE's own names
  [/^ONE (Championship|FC|Fight Night|Friday Fight Nights|on Prime Video|on TNT)$/i, "ONE"],
  [/^Strike ?Force\b/i, "Strikeforce"],
  [/^Rizin\b/i, "Rizin"],
  [/^Cage Fury Fighting Champion/i, "CFFC"],
  [/^Urijah Faber's A1 Combat$/i, "A1 Combat"],
  [/^Lights Out Xtreme Fighting$/i, "LXF"],
];

/** «… Fighting Championship(s)» / «… Fight Championship» → «… FC». */
const FC_SUFFIX = /\s+(Fighting|Fight) Championships?$/i;

function shortPromotion(promotion: string): string {
  for (const [match, short] of SHORT_PROMOTIONS) if (match.test(promotion)) return short;
  return promotion.replace(FC_SUFFIX, " FC");
}

/**
 * [b-regionales] (the owner, 7-dic): «Título» alone is the UFC belt. A belt of
 * another promotion in the ESPN history carries its name: «Título LFA», short
 * on the plate (SHORT_PROMOTIONS) and whole in its label.
 */
export function titlePlate(fight: Pick<FighterHistoryItem, "origin" | "promotion">): TitlePlate {
  const promotion = fight.origin === "espn" ? fight.promotion?.trim() : "";
  if (!promotion) return { text: "Título", label: "Pelea por el título" };
  return { text: `Título ${shortPromotion(promotion)}`, label: `Pelea por el título de ${promotion}` };
}
