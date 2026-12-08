import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// [pro] The morning preview with the switch ON: like the frozen forecast
// (frozenModelForClient), what reaches the client pieces carries no exact
// figure, no factors and no method, so nothing of it travels in the RSC payload.
vi.mock("@/lib/pro", () => ({ PRO_GATE_ENABLED: true, PRO_NOTICE: "Disponible en MMA Status Pro" }));
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

const { cannedPreview, previewForClient } = await import("./previews");
const { FightPredictionProvider, MarketModelComparison, ModelPanel } = await import(
  "@/components/market-model-comparison"
);
const { marketFavorite } = await import("@/lib/odds");

const NOW = new Date("2026-12-08T10:00:00Z");
const market = marketFavorite(1.608, 2.357)!;
const names = { redName: "Israel Adesanya", blueName: "Shara Magomedov" };
const ids = { fightId: 22400, redFighterId: 10, blueFighterId: 20 };

describe("[pro] switch on, the morning preview", () => {
  const preview = cannedPreview(new Date("2026-12-08T06:00:00Z"));
  const client = previewForClient(preview, undefined, NOW);

  it("previewForClient uses the switch by default: no exact figure, no factors, no method", () => {
    const json = JSON.stringify(client);
    expect(json).not.toMatch(/0\.62|0\.38|age_diff|decision/);
    expect(client.model.topFeatures).toEqual([]);
    expect(client.model.methodPrediction).toBeNull();
    // The pick (red, 62 %) and the tier stay; the label too.
    expect(client.model.redProbability).toBe(1);
    expect(client.model.lowConfidence).toBe(false);
    expect(client.label).toBe("Calculada hoy · 07:00");
  });

  it("the face-off and the band draw the notice, never the 62 %", () => {
    const html = renderToStaticMarkup(
      createElement(
        FightPredictionProvider,
        { ...ids, preview: client },
        createElement(ModelPanel, { ...names, market }),
        createElement(MarketModelComparison, { ...names, market }),
      ),
    );
    expect(html).not.toContain("62 %");
    expect(html).toContain("Disponible en MMA Status Pro");
    expect(html).toContain("Calculada hoy · 07:00");
  });
});
