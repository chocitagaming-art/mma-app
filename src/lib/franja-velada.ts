// What the header strip and the footer (remodelación s22) need from the next
// card, computed on the SERVER in /api/live/now so the city table does not travel
// to every visit. Adversarial review 28-nov: after the main event the candidate
// is still returned for hours (until status='completed'), and its past times
// made the strip count «0d 00h» and the footer say «Volvemos hoy».

import { parseEventTimestamp } from "@/lib/event-time";
import { firstSegmentStart, type LivePhase } from "@/lib/live-event";
import { ciudadDeLaSede } from "@/lib/sede";

type Candidato = {
  startTime: string | null;
  prelimsTime: string | null;
  earlyPrelimsTime: string | null;
  location: string | null;
  mainEventFinished: boolean;
};

/**
 * `prelimsAt` keeps its name (the payload is public and cached by the CDN), but
 * since [n-1b] it is the FIRST block of the card: early prelims if there are
 * any, else prelims, else the main card. It is the same instant the hero's
 * «Próxima velada» countdown uses (firstSegmentStart): until 6-dic the strip
 * counted to the prelims (UFC 335: Sun 13, 01:00 in Spain) while the hero
 * counted to the early prelims (Sat 12, 23:00), two countdowns on one page.
 */
export type DatosDeFranja = { prelimsAt: string | null; mainAt: string | null; city: string | null };

export function datosDeFranja(candidato: Candidato | null, phase: LivePhase, now: Date): DatosDeFranja {
  if (!candidato) return { prelimsAt: null, mainAt: null, city: null };
  const city = ciudadDeLaSede(candidato.location);
  const prelims = firstSegmentStart({ eventDate: null, ...candidato });
  const main = parseEventTimestamp(candidato.startTime);
  const over =
    candidato.mainEventFinished || (phase === "none" && prelims !== null && prelims.getTime() <= now.getTime());
  if (over) return { prelimsAt: null, mainAt: null, city };
  return { prelimsAt: prelims?.toISOString() ?? null, mainAt: main?.toISOString() ?? null, city };
}

/** The strip's plate while a card is on or in the 24 h before it. «pre» is NOT
 *  «today» (the eve at 18:00 is tomorrow): the same bug fixed on 2-ago in the chip. */
export function etiquetaFranja(live: boolean, daysUntil: number | null): string {
  if (live) return "En directo";
  if (daysUntil === 0) return "Hoy hay velada";
  if (daysUntil === 1) return "Mañana hay velada";
  return "Velada a la vista";
}
