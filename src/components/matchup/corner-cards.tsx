import { formatPercentage } from "@/lib/format";
import type { FighterHistorySummary } from "@/lib/prediction";

import { formatSignalPercent } from "./helpers";

// Señales que YA calcula el modelo por esquina (context.redHistory/blueHistory),
// no diffs. Se diferencian visualmente de "Factores clave" (que son red-blue).
// s22 (tanda 4): one column of `.sig` (final/enfrentamiento.html §3), with the
// corner's square before the name; until 29-nov, a shadcn card.
export function CornerSignals({
  corner,
  name,
  history,
}: {
  corner: "red" | "blue";
  name: string;
  history: FighterHistorySummary;
}) {
  const rows: { label: string; value: string }[] = [
    { label: "Racha de victorias", value: `${history.win_streak}` },
    { label: "Victorias en las últimas 5", value: `${history.wins_last_5} de 5` },
    {
      label: "Calidad del rival",
      value: formatSignalPercent(history.avg_opponent_prior_win_rate),
    },
  ];
  if (history.sig_strike_defense != null) {
    rows.push({
      label: "Defensa de golpeo",
      value: formatPercentage(history.sig_strike_defense),
    });
  }
  if (history.takedown_defense != null) {
    rows.push({
      label: "Defensa de derribo",
      value: formatPercentage(history.takedown_defense),
    });
  }

  return (
    <div data-corner={corner}>
      <h4>
        <span className="sr">Esquina {corner === "red" ? "roja" : "azul"}: </span>
        {name}
      </h4>
      <dl>
        {rows.map((row) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
