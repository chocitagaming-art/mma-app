import { describe, expect, it } from "vitest";

import {
  buildForecastBlock,
  confidenceTier,
  FORECAST_LABEL,
  favoriteOf,
  forecastHeadline,
  type ForecastBlock,
  type EventForecasts,
  type FrozenForecast,
} from "@/lib/forecasts";
import type { BoutSection } from "@/lib/event-sections";
import type { EventBout } from "@/lib/types";

// [p-2] «Pronósticos de la velada» on /eventos/[id]: the frozen forecasts of
// fight_forecasts (migration 035) put on the card, fight by fight. Pure: the
// card's sections and the forecasts in, the block out. The reconciliation of
// the corners is model-tally.ts's (alignForecasts), so the event and /en-vivo
// count the same.

function fighter(id: number | null, name: string) {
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

function bout(
  fightId: number,
  redId: number,
  blueId: number,
  result: { winnerId?: number | null; method?: string | null } = {},
): EventBout {
  return {
    fightId,
    weightClass: "Middleweight",
    method: result.method ?? null,
    endRound: null,
    endTime: null,
    scheduledRounds: 3,
    winnerId: result.winnerId ?? null,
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

function fc(
  source: FrozenForecast["source"],
  fightId: number,
  redId: number,
  blueId: number,
  pRed: number,
  extra: Partial<FrozenForecast> = {},
): FrozenForecast {
  return { source, fightId, redId, blueId, pRed, reason: null, lowConfidence: false, factors: [], ...extra };
}

function forecasts(list: FrozenForecast[]): EventForecasts {
  return {
    ours: list.filter((f) => f.source === "ours"),
    model: list.filter((f) => f.source === "model"),
    casas: list.filter((f) => f.source === "casas"),
  };
}

const section = (bouts: EventBout[], key = "main", label = "Cartelera estelar"): BoutSection => ({ key, label, bouts });

describe("favoriteOf", () => {
  it("the favourite is the corner over 50 %, with its % rounded", () => {
    expect(favoriteOf(0.6036)).toEqual({ corner: "red", pct: 60 });
    expect(favoriteOf(0.429)).toEqual({ corner: "blue", pct: 57 });
  });

  it("exactly 0.5 is «a la par»: no corner", () => {
    expect(favoriteOf(0.5)).toEqual({ corner: null, pct: 50 });
  });

  it("0.496 still picks blue (the corner goes by p, not by the rounded %)", () => {
    expect(favoriteOf(0.496)).toEqual({ corner: "blue", pct: 50 });
  });
});

describe("confidenceTier", () => {
  it("Alta from 65 %, Media from 56 to 64 %, Pareja at 55 % or less (the approved mock-up's cuts)", () => {
    expect(confidenceTier(65)).toBe("alta");
    expect(confidenceTier(80)).toBe("alta");
    expect(confidenceTier(64)).toBe("media");
    expect(confidenceTier(56)).toBe("media");
    expect(confidenceTier(55)).toBe("pareja");
    expect(confidenceTier(50)).toBe("pareja");
  });

  it("with few data (lowConfidence) it never says Alta: it stays at Media", () => {
    expect(confidenceTier(70, true)).toBe("media");
    expect(confidenceTier(60, true)).toBe("media");
    expect(confidenceTier(52, true)).toBe("pareja");
  });
});

describe("buildForecastBlock", () => {
  it("no forecast of the model nor ours fits the card → null (the page draws no block)", () => {
    expect(buildForecastBlock([section([bout(1, 10, 11)])], forecasts([]))).toBeNull();
    // Only the bookmakers: that is the card's own «Favorito de las casas», not a forecast.
    expect(buildForecastBlock([section([bout(1, 10, 11)])], forecasts([fc("casas", 1, 10, 11, 0.6)]))).toBeNull();
  });

  it("only the model frozen: the model is the main pick, with the bookmakers to compare", () => {
    const block = buildForecastBlock(
      [section([bout(1, 10, 11)])],
      forecasts([fc("model", 1, 10, 11, 0.604, { lowConfidence: true }), fc("casas", 1, 10, 11, 0.596)]),
    )!;
    expect(block.source).toBe("model");
    const row = block.sections[0].rows[0];
    expect(row.main).toMatchObject({ corner: "red", pct: 60, tier: "media", lowConfidence: true });
    expect(row.casas).toMatchObject({ corner: "red", pct: 60 });
    // The main pick IS the model: no second «Modelo:» line.
    expect(row.model).toBeNull();
  });

  it("ours frozen: ours is the main pick, with its reason, and the model and the bookmakers under it", () => {
    const block = buildForecastBlock(
      [section([bout(1, 10, 11)])],
      forecasts([
        fc("ours", 1, 10, 11, 0.54, { reason: "Llega con 4 derrotas seguidas." }),
        fc("model", 1, 10, 11, 0.43),
        fc("casas", 1, 10, 11, 0.59),
      ]),
    )!;
    expect(block.source).toBe("ours");
    const row = block.sections[0].rows[0];
    expect(row.main).toMatchObject({ corner: "red", pct: 54, tier: "pareja", reason: "Llega con 4 derrotas seguidas." });
    expect(row.model).toMatchObject({ corner: "blue", pct: 57 });
    expect(row.casas).toMatchObject({ corner: "red", pct: 59 });
  });

  it("the model's reason is null in the table: no phrase is made up", () => {
    const block = buildForecastBlock([section([bout(1, 10, 11)])], forecasts([fc("model", 1, 10, 11, 0.7)]))!;
    expect(block.sections[0].rows[0].main.reason).toBeNull();
  });

  it("corners swapped since the freeze → 1 - p, and the factors keep pointing at the same FIGHTER", () => {
    const block = buildForecastBlock(
      [section([bout(1, 10, 11)])],
      forecasts([fc("model", 1, 11, 10, 0.7, { factors: [{ name: "age_diff", fighterId: 11, weight: 0.3 }] })]),
    )!;
    const row = block.sections[0].rows[0];
    expect(row.main).toMatchObject({ corner: "blue", pct: 70 });
    expect(row.main.factors).toEqual([{ name: "age_diff", fighterId: 11, weight: 0.3 }]);
  });

  it("a fight added after the freeze has no forecast: it is left out, and an empty section too", () => {
    const block = buildForecastBlock(
      [section([bout(1, 10, 11), bout(2, 20, 21)]), section([bout(3, 30, 31)], "prelims", "Preliminares")],
      forecasts([fc("model", 1, 10, 11, 0.6)]),
    )!;
    expect(block.sections).toHaveLength(1);
    expect(block.sections[0].rows.map((r) => r.bout.fightId)).toEqual([1]);
    expect(block.total).toBe(1);
  });

  it("counts the tiers and how many picks differ from the bookmakers' favourite", () => {
    const block = buildForecastBlock(
      [section([bout(1, 10, 11), bout(2, 20, 21), bout(3, 30, 31)])],
      forecasts([
        fc("model", 1, 10, 11, 0.7),
        fc("model", 2, 20, 21, 0.6),
        fc("model", 3, 30, 31, 0.45),
        fc("casas", 1, 10, 11, 0.65),
        fc("casas", 3, 30, 31, 0.6),
      ]),
    )!;
    expect(block.tiers).toEqual({ alta: 1, media: 1, pareja: 1 });
    expect(block.withCasas).toBe(2);
    expect(block.differsFromCasas).toBe(1);
  });

  it("a past card: hit, miss, «a la par», draw/no contest and no result yet, and the tally over the decided ones", () => {
    const block = buildForecastBlock(
      [
        section([
          bout(1, 10, 11, { winnerId: 10, method: "KO/TKO" }),
          bout(2, 20, 21, { winnerId: 20, method: "U-DEC" }),
          bout(3, 30, 31, { winnerId: 31, method: "SUB" }),
          bout(4, 40, 41, { winnerId: null, method: "Draw" }),
          bout(5, 50, 51),
        ]),
      ],
      forecasts([
        fc("model", 1, 10, 11, 0.6),
        fc("model", 2, 20, 21, 0.4),
        fc("model", 3, 30, 31, 0.5),
        fc("model", 4, 40, 41, 0.7),
        fc("model", 5, 50, 51, 0.7),
      ]),
    )!;
    expect(block.sections[0].rows.map((r) => r.verdict)).toEqual(["hit", "miss", "even", "nodecision", null]);
    // «A la par» counts in n and is never a hit (congelar_pronosticos.py, score()).
    expect(block.tally).toEqual({ ok: 1, n: 3 });
  });

  it("an upcoming card: no verdicts and no tally", () => {
    const block = buildForecastBlock([section([bout(1, 10, 11)])], forecasts([fc("model", 1, 10, 11, 0.6)]))!;
    expect(block.sections[0].rows[0].verdict).toBeNull();
    expect(block.tally).toBeNull();
  });
});

describe("forecastHeadline", () => {
  const base: ForecastBlock = {
    source: "model",
    sections: [],
    total: 14,
    tiers: { alta: 1, media: 9, pareja: 4 },
    withCasas: 14,
    differsFromCasas: 5,
    tally: null,
  };

  it("before the night: the tiers, the clear ones as the figure", () => {
    expect(forecastHeadline(base)).toMatchObject({
      pre: "El modelo: ",
      figure: "1",
      post: " combate claro, 9 de confianza media y 4 parejos",
    });
    expect(forecastHeadline({ ...base, source: "ours", tiers: { alta: 3, media: 1, pareja: 1 } })).toMatchObject({
      pre: "Nuestro pronóstico: ",
      figure: "3",
      post: " combates claros, 1 de confianza media y 1 parejo",
    });
  });

  it("no clear one: the figure is the medium ones, and it says none is clear", () => {
    expect(forecastHeadline({ ...base, tiers: { alta: 0, media: 10, pareja: 4 } })).toMatchObject({
      pre: "El modelo: ",
      figure: "10",
      post: " de confianza media y 4 parejos; ninguno claro",
    });
    expect(forecastHeadline({ ...base, total: 2, tiers: { alta: 0, media: 0, pareja: 2 } })).toMatchObject({
      pre: "El modelo: ",
      figure: "2",
      post: " combates parejos; ninguno claro",
    });
  });

  it("after the night: how many it called right, of the decided ones", () => {
    expect(forecastHeadline({ ...base, tally: { ok: 9, n: 14 } })).toMatchObject({
      pre: "El modelo acertó ",
      figure: "9",
      post: " de 14",
    });
    expect(forecastHeadline({ ...base, source: "ours", tally: { ok: 1, n: 1 } })).toMatchObject({
      pre: "Nuestro pronóstico acertó ",
      figure: "1",
      post: " de 1",
    });
  });

  it("the labels live in one place (FORECAST_LABEL), to rename them in one edit", () => {
    expect(FORECAST_LABEL.ours).toBe("Pronóstico MMA Status");
    expect(FORECAST_LABEL.model).toBe("Modelo MMA Status");
    expect(FORECAST_LABEL.casas).toBe("Favorito de las casas");
  });
});
