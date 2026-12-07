import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// [pro] «Pronósticos de la velada» with the switch ON: only the extra goes
// behind it (the exact %, the model against the bookmakers, the breakdown of
// the why). The basic stays free: the favourite, the tier and hit or miss.
vi.mock("@/lib/pro", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pro")>()),
  PRO_GATE_ENABLED: true,
}));

const { ForecastsBlock } = await import("@/components/evento/forecasts-block");
const { buildForecastBlock } = await import("@/lib/forecasts");

import type { EventBout } from "@/lib/types";

function fighter(id: number, name: string) {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 0,
    losses: 0,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
  };
}

const BOUT: EventBout = {
  fightId: 21246,
  weightClass: "Welterweight",
  method: "KO/TKO",
  endRound: 1,
  endTime: "2:00",
  scheduledRounds: 3,
  winnerId: 6232,
  boutOrder: 2,
  cardSegment: "main",
  status: null,
  isTitleFight: false,
  oddsRed: null,
  oddsBlue: null,
  red: fighter(6232, "Ian Machado Garry"),
  blue: fighter(6191, "Yaroslav Amosov"),
};

const texto = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("ForecastsBlock with the Pro switch on", () => {
  it("keeps the favourite, the tier and the hit; the %, the bookmakers and the factors give way to the notice", () => {
    const block = buildForecastBlock([{ key: "main", label: "Cartelera estelar", bouts: [BOUT] }], {
      ours: [],
      model: [
        {
          source: "model",
          fightId: 21246,
          redId: 6232,
          blueId: 6191,
          pRed: 0.6036,
          reason: null,
          lowConfidence: false,
          factors: [{ name: "age_diff", fighterId: 6232, weight: 0.29 }],
        },
      ],
      casas: [
        { source: "casas", fightId: 21246, redId: 6232, blueId: 6191, pRed: 0.4, reason: null, lowConfidence: false, factors: [] },
      ],
    })!;
    const html = renderToStaticMarkup(createElement(ForecastsBlock, { block, past: true }));
    const t = texto(html);
    // Free: who, how sure, and whether it was right.
    expect(t).toContain("Machado Garry");
    expect(t).toContain("Confianza media");
    expect(html).toMatch(/data-verdict="hit"/);
    // Pro: the exact %, the bookmakers' line and the breakdown.
    expect(t).not.toMatch(/60\s*%/);
    expect(t).not.toContain("Casas:");
    expect(t).not.toContain("otro favorito Adesanya");
    expect(t).not.toContain("Lo que más pesó");
    expect(t).toContain("Disponible en MMA Status Pro");
  });
});
