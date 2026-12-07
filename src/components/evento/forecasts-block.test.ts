import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ForecastsBlock } from "@/components/evento/forecasts-block";
import { buildForecastBlock, type FrozenForecast } from "@/lib/forecasts";
import type { EventBout } from "@/lib/types";

// «Pronósticos de la velada» rendered: what each row says is whose.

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

function bout(fightId: number, redId: number, blueId: number): EventBout {
  return {
    fightId,
    weightClass: "Welterweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: null,
    boutOrder: null,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: fighter(redId, `Rojo ${redId}`),
    blue: fighter(blueId, `Azul ${blueId}`),
  };
}

const fc = (source: FrozenForecast["source"], b: EventBout, pRed: number): FrozenForecast => ({
  source,
  fightId: b.fightId,
  redId: b.red.id!,
  blueId: b.blue.id!,
  pRed,
  reason: null,
  lowConfidence: false,
  factors: [],
});

describe("ForecastsBlock", () => {
  it("[codex-4] a night with ours on one fight only: that row is ours, the others say «Modelo MMA Status»", () => {
    const a = bout(1, 10, 11);
    const b = bout(2, 20, 21);
    const block = buildForecastBlock([{ key: "main", label: "Cartelera estelar", bouts: [a, b] }], {
      ours: [fc("ours", a, 0.7)],
      model: [fc("model", a, 0.6), fc("model", b, 0.3)],
      casas: [],
    })!;
    const html = renderToStaticMarkup(createElement(ForecastsBlock, { block, past: false }));
    const rowOf = (id: number) => html.match(new RegExp(`<li class="pv" data-fight="${id}">[\\s\\S]*?</li>`))![0];
    expect(rowOf(1)).toContain("Pronóstico MMA Status");
    expect(rowOf(2)).toContain("Modelo MMA Status");
    expect(rowOf(2)).not.toContain("Pronóstico MMA Status");
  });
});
