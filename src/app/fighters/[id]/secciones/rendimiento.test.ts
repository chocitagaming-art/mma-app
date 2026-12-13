import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { FichaDetail, FichaFighter } from "./comun";
import { RendimientoSection } from "./rendimiento";

// d-7 «A + C» (T3): what «Perfil de rendimiento» sends. The look is measured in
// the browser (e2e/ficha-ac-rendimiento.spec.ts); here, the cases the real base
// does not offer on demand.

const FIGHTER = { id: 1, name: "Ana Prueba" } as unknown as FichaFighter;

function render({ sheets = 5, landed = 25, absorbed = 24 } = {}): string {
  const aggregateStats = {
    totalFightStats: sheets,
    sigStrikesLanded: 100,
    sigStrikesAttempted: 200,
    sigStrikeAccuracy: 0.5,
    takedownsLanded: 0,
    takedownsAttempted: 0,
    takedownAccuracy: 0,
    submissionAttempts: 0,
    controlTimeSeconds: 60,
    fightsWithControl: sheets,
    knockdowns: 0,
  } as unknown as FichaDetail["aggregateStats"];
  const rateStats = {
    sigStrikesLandedPerFight: landed,
    sigStrikesAbsorbedPerFight: absorbed,
    timedFightsCount: 0,
    controlShare: null,
  } as unknown as FichaDetail["rateStats"];
  const defenseStats = {
    strikingDefense: 0.5,
    oppSigStrikesLanded: 50,
    oppSigStrikesAttempted: 100,
    takedownDefense: null,
    submissionDefense: null,
  } as unknown as FichaDetail["defenseStats"];
  return renderToStaticMarkup(
    createElement(RendimientoSection, { fighter: FIGHTER, aggregateStats, rateStats, defenseStats, radarEntries: [] }),
  );
}

describe("RendimientoSection (T3)", () => {
  it("the duel bar splits by share: 0,25 against 0,25 is two halves of the WHOLE bar", () => {
    const html = render({ landed: 0.25, absorbed: 0.25 });
    expect(html.match(/--f:0\.5000/g)).toHaveLength(2);
  });

  it("only one side with strikes → one full side; none at all → no bar and no caption", () => {
    const one = render({ landed: 4, absorbed: 0 });
    expect(one).toContain('<span class="a" style="--f:1.0000">');
    expect(one).not.toContain('class="b hb"');
    const none = render({ landed: 0, absorbed: 0 });
    expect(none).not.toContain("dbar");
    expect(none).not.toContain("Recibe (rayado)");
  });

  it("a screen reader hears each figure once: the bars are aria-hidden, not images with the same words", () => {
    const html = render();
    expect(html).not.toContain('role="img"');
    expect(html.match(/<div class="meter__track" aria-hidden="true">/g)).toHaveLength(2);
    expect(html).toContain('<div aria-hidden="true"><div class="dbar">');
  });

  it("no sheet: nothing is promised, it may be a retired fighter from before the stats", () => {
    const html = render({ sheets: 0 });
    expect(html).toContain('data-testid="perf-empty"');
    expect(html).toContain("No hay estadísticas de la UFC de Ana Prueba");
    expect(html).not.toMatch(/primera pelea|Todavía/);
  });

  it("one or two sheets: too few for percentiles; three or more without a radar entry: not available", () => {
    expect(render({ sheets: 2 })).toContain("No llega a tres peleas en la UFC con estadísticas");
    const three = render({ sheets: 3 });
    expect(three).toContain("Los percentiles frente a su división no están disponibles.");
    expect(three).not.toContain("No llega a tres");
  });
});
