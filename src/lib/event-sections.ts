import type { EventBout } from "@/lib/types";

// Agrupación de la cartelera por card_segment, compartida por la página del
// evento y /en-vivo (T3-A). Mantiene el orden de aparición (los bouts ya vienen
// ordenados por bout_order). Si todos los segmentos son NULL → una sola "Cartelera".

/**
 * [n-18] The early prelims' ONE name on the whole web (the owner, 13-dic): every
 * page takes it from here. As a label, and inside a sentence («empiezan las …»).
 */
export const EARLY_PRELIMS_LABEL = "Preliminares tempranas";
export const EARLY_PRELIMS_NAME = "preliminares tempranas";

export const CARD_SEGMENT_LABELS: Record<string, string> = {
  main: "Cartelera estelar",
  prelims: "Preliminares",
  early_prelims: EARLY_PRELIMS_LABEL,
};

export const CARD_SEGMENT_ORDER = ["main", "prelims", "early_prelims"];

export type BoutSection = {
  key: string;
  label: string;
  bouts: EventBout[];
};

/**
 * [ev-8] The card's rótulo: «14 combates» and, with segments, «6 en la estelar y
 * 8 preliminares» (final/v2/evento-proximo.html §2).
 */
export function cardCount(sections: BoutSection[]): { total: string; split: string | null } {
  const bouts = sections.reduce((sum, section) => sum + section.bouts.length, 0);
  const total = bouts === 1 ? "1 combate" : `${bouts} combates`;
  if (sections.length < 2) return { total, split: null };
  const parts = sections.map(({ key, label, bouts: { length: n } }) =>
    key === "main"
      ? `${n} en la estelar`
      : key === "prelims"
        ? `${n} ${n === 1 ? "preliminar" : "preliminares"}`
        : key === "early_prelims"
          ? `${n} ${n === 1 ? "preliminar temprana" : EARLY_PRELIMS_NAME}`
          : `${n} en ${label.toLowerCase()}`,
  );
  return { total, split: `${parts.slice(0, -1).join(", ")} y ${parts[parts.length - 1]}` };
}

export function groupBoutsBySegment(bouts: EventBout[]): BoutSection[] {
  const hasSegments = bouts.some((bout) => bout.cardSegment != null);

  if (!hasSegments) {
    return bouts.length > 0
      ? [{ key: "cartelera", label: "Cartelera", bouts }]
      : [];
  }

  const groups = new Map<string, EventBout[]>();
  for (const bout of bouts) {
    const key = bout.cardSegment ?? "main";
    const group = groups.get(key);
    if (group) {
      group.push(bout);
    } else {
      groups.set(key, [bout]);
    }
  }

  const orderedKeys = [
    ...CARD_SEGMENT_ORDER.filter((key) => groups.has(key)),
    ...[...groups.keys()].filter((key) => !CARD_SEGMENT_ORDER.includes(key)),
  ];

  return orderedKeys.map((key) => ({
    key,
    label: CARD_SEGMENT_LABELS[key] ?? "Cartelera",
    bouts: groups.get(key) ?? [],
  }));
}
