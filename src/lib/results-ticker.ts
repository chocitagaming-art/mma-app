import type { TickerItem } from "@/components/broadcast/results-ticker";
import { displayLastName } from "@/lib/fight-headline";
import { formatDate, formatMethod, isDecisionMethod } from "@/lib/format";
import type { LastEventResults } from "@/lib/types";

// The results ticker (cinta) of the fighter page (s22, tanda 4): the main card
// of the last event with results (getLastEventResults, the block the home
// already reads), one line per DECIDED bout, estelar first, as the mock-up
// writes it: «Stirling gana a Prochazka · KO/TKO · R2 4:58». A decision carries
// no round (it went the distance). A bout with no winner (not decided yet, a
// draw, a no contest) has no line: the ticker states results, never guesses.

export type ResultsTickerData = { label: string; detail: string; items: TickerItem[] };

export function buildResultsTicker(results: LastEventResults | null): ResultsTickerData | null {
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
  const date = results.eventDate ? ` · ${formatDate(results.eventDate)}` : "";
  return { label: "Resultados", detail: `${results.name}${date}`, items };
}
