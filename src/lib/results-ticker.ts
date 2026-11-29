import type { TickerItem } from "@/components/broadcast/results-ticker";
import { splitEventName } from "@/lib/event-card";
import { displayLastName } from "@/lib/fight-headline";
import { formatDate, formatMethod, isDecisionMethod } from "@/lib/format";
import { ciudadDeLaSede } from "@/lib/sede";
import type { LastEventResults } from "@/lib/types";

// The results ticker (cinta) of the fighter page (s22, tanda 4): the main card
// of the last event with results (getLastEventResults, the block the home
// already reads), one line per DECIDED bout, estelar first, as the mock-up
// writes it: «Stirling gana a Prochazka · KO/TKO · R2 4:58». A decision carries
// no round (it went the distance). A bout with no winner (not decided yet, a
// draw, a no contest) has no line: the ticker states results, never guesses.

export type ResultsTickerData = { label: string; detail: string; items: TickerItem[] };

const SHORT_DAY = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * The event's short name for the home's ticker (final/v2/portada.html: «UFC
 * Doha · 21 nov»): a numbered event by its number («UFC 323»), any other by
 * «UFC» and its city; without a city, its series; without one, its name.
 */
function shortDetail(results: LastEventResults): string {
  const { series } = splitEventName(results.name);
  const city = ciudadDeLaSede(results.location);
  const name = series && /^UFC \d+$/.test(series) ? series : city ? `UFC ${city}` : (series ?? results.name);
  const date = results.eventDate ? ` · ${SHORT_DAY.format(new Date(results.eventDate)).replace(/\./g, "")}` : "";
  return `${name}${date}`;
}

export function buildResultsTicker(
  results: LastEventResults | null,
  { short = false }: { short?: boolean } = {},
): ResultsTickerData | null {
  if (!results) return null;
  const items: TickerItem[] = [];
  for (const bout of results.bouts) {
    if (bout.winnerId == null) continue;
    const winner = bout.winnerId === bout.red.id ? bout.red : bout.winnerId === bout.blue.id ? bout.blue : null;
    if (!winner) continue;
    const loser = winner === bout.red ? bout.blue : bout.red;
    const method = formatMethod(bout.method);
    const when =
      !isDecisionMethod(bout.method) && bout.endRound != null
        ? ` · R${bout.endRound}${bout.endTime ? ` ${bout.endTime}` : ""}`
        : "";
    items.push({ name: displayLastName(winner.name), text: `gana a ${displayLastName(loser.name)} · ${method}${when}` });
  }
  if (items.length === 0) return null;
  if (short) return { label: "Resultados", detail: shortDetail(results), items };
  const date = results.eventDate ? ` · ${formatDate(results.eventDate)}` : "";
  return { label: "Resultados", detail: `${results.name}${date}`, items };
}
