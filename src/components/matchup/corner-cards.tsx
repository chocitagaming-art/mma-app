import { formatPercentage } from "@/lib/format";
import type { FighterHistorySummary } from "@/lib/prediction";
import { cn } from "@/lib/utils";

import { formatSignalPercent } from "./helpers";

// Señales que YA calcula el modelo por esquina (context.redHistory/blueHistory),
// no diffs. Se diferencian visualmente de "Factores clave" (que son red-blue).
export function CornerSignals({
  corner,
  name,
  history,
}: {
  corner: "red" | "blue";
  name: string;
  history: FighterHistorySummary;
}) {
  const isRed = corner === "red";
  const rows: { label: string; value: string }[] = [
    { label: "Racha de victorias", value: `${history.win_streak}` },
    { label: "Victorias (últ. 5)", value: `${history.wins_last_5} / 5` },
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
    <div
      className={cn(
        "rounded-2xl border bg-muted/40 p-5",
        isRed ? "border-corner-red/30" : "border-corner-blue/30",
      )}
    >
      <p
        className={cn(
          "font-mono text-[0.7rem] font-semibold uppercase tracking-[0.18em]",
          isRed ? "text-corner-red" : "text-corner-blue",
        )}
      >
        Esquina {isRed ? "roja" : "azul"}
      </p>
      <p className="mt-1 font-display text-lg font-bold uppercase leading-tight tracking-tight text-foreground">
        {name}
      </p>
      <dl className="mt-4 space-y-2.5">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between gap-3 border-b border-border/60 pb-2.5 last:border-b-0 last:pb-0"
          >
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <dd className="tabular text-sm font-semibold text-foreground">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
