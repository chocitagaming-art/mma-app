import type { PlateVariant } from "@/components/broadcast/plate";
import type { ConfidenceTier } from "@/lib/forecasts";

// The confidence plates of «Pronósticos de la velada» (forecasts-block.tsx):
// never a red fill (DESIGN rule 3). Shared with the fight page's forecast
// board (forecast-board.tsx), so both say the same tier the same way.
export const TIER_PLATE: Record<ConfidenceTier, { variant?: Extract<PlateVariant, "dim" | "line">; label: string; short: string }> = {
  alta: { label: "Confianza alta", short: "Alta" },
  media: { variant: "dim", label: "Confianza media", short: "Media" },
  pareja: { variant: "line", label: "Pareja", short: "Pareja" },
};
