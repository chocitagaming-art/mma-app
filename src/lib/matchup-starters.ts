import { displayLastName } from "@/lib/fight-headline";
import { formatWeightClass } from "@/lib/format";
import { panelWhen } from "@/lib/home-hero";
import type { StarterCard } from "@/lib/queries/starter-bouts";
import { ciudadDeLaSede } from "@/lib/sede";
import type { FighterSearchResult } from "@/lib/types";

// The words of «Combates de verdad para empezar» on the empty /enfrentamiento
// (enf-3, final/enfrentamiento.html ?vacio). Pure: the node tests read them.

export type MatchupStarter = {
  fightId: number;
  href: string;
  /** «Adesanya vs Magomedov» */
  title: string;
  /** «Sáb 5 dic · estelar en Riad» */
  note: string;
  red: FighterSearchResult;
  blue: FighterSearchResult;
};

export type MatchupStarters = {
  bouts: MatchupStarter[];
  /** The page's red button, only with a main event: «Probar con el estelar del 5 dic». */
  main: { starter: MatchupStarter; label: string } | null;
};

/** «peso wélter», «peso paja femenino»; null when we do not know it. */
function weightInLine(weightClass: string | null): string | null {
  if (!weightClass) return null;
  return formatWeightClass(weightClass).replace(" (F)", " femenino").toLowerCase();
}

export function matchupStarters(card: StarterCard | null): MatchupStarters | null {
  if (!card || card.bouts.length === 0) return null;

  const when = panelWhen(card.times);
  const city = ciudadDeLaSede(card.location);
  const mainAt = card.bouts.findIndex((bout) => bout.fightId === card.mainFightId);

  const bouts = card.bouts.map((bout, index): MatchupStarter => {
    const weight = weightInLine(bout.weightClass);
    const role =
      index === mainAt
        ? city ? `estelar en ${city}` : "estelar"
        : mainAt === 0 && bout.order === 2
          ? ["coestelar", weight].filter(Boolean).join(", ")
          : weight;
    return {
      fightId: bout.fightId,
      href: `/enfrentamiento?red=${bout.red.id}&blue=${bout.blue.id}`,
      title: `${displayLastName(bout.red.name) || bout.red.name} vs ${displayLastName(bout.blue.name) || bout.blue.name}`,
      note: [when?.day, role].filter(Boolean).join(" · "),
      red: bout.red,
      blue: bout.blue,
    };
  });

  if (mainAt < 0) return { bouts, main: null };
  // «Noche del sáb 16 al dom 17 ene» has two days: the button names neither.
  const day = when?.day.match(/^\S+ (\d{1,2} \S+)$/)?.[1];
  return {
    bouts,
    main: { starter: bouts[mainAt], label: day ? `Probar con el estelar del ${day}` : "Probar con el estelar" },
  };
}
