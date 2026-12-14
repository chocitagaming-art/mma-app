import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatCount } from "@/lib/format";

import type { FichaDetail, FichaFighter } from "./comun";
import { RendimientoSection } from "./rendimiento";

// d-7 «A + C» (T3): what «Perfil de rendimiento» sends. The look is measured in
// the browser (e2e/ficha-ac-rendimiento.spec.ts); here, the cases the real base
// does not offer on demand.

const FIGHTER = { id: 1, name: "Ana Prueba" } as unknown as FichaFighter;

function render({ sheets = 5, landed = 25, absorbed = 24, agg = {}, def = {} } = {}): string {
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
    ...agg,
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
    ...def,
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

  // luch-12: «1027 conectados de 2105» beside «1.027 golpes» in the silhouette, and «1 derribos».
  it("🔴 every count carries its thousands point, as in the silhouette", () => {
    const html = render({
      agg: { sigStrikesLanded: 1027, sigStrikesAttempted: 2105 },
      def: { oppSigStrikesLanded: 1312, oppSigStrikesAttempted: 3040 },
    });
    expect(formatCount(1027)).toBe("1.027");
    expect(html).toContain("1.027 conectados de 2.105 intentados");
    expect(html).toContain("le conectaron 1.312 de 3.040");
    expect(html).not.toMatch(/>[^<]*\b\d{4}\b/);
  });

  it("🔴 one is singular, in the figures and under the bars", () => {
    const html = render({
      agg: { knockdowns: 1, submissionAttempts: 1, takedownsLanded: 1, takedownsAttempted: 11, takedownAccuracy: 1 / 11 },
      def: {
        takedownDefense: 1,
        oppTakedownsLanded: 0,
        oppTakedownsAttempted: 1,
        submissionDefense: 1,
        oppSubmissionAttempts: 1,
        submissionsLost: 0,
      },
    });
    expect(html).toContain("<dt>knockdown</dt>");
    expect(html).toContain("<dt>intento de sumisión</dt>");
    expect(html).toContain("<dt>derribo conseguido</dt>");
    expect(html).toContain("1 conseguido de 11 intentos");
    expect(html).toContain("le derribaron 0 de 1 intento<");
    expect(html).toContain("1 de 1 superado en UFC");
    const many = render({ agg: { knockdowns: 2, takedownsLanded: 3, takedownsAttempted: 4 } });
    expect(many).toContain("<dt>knockdowns</dt>");
    expect(many).toContain("<dt>derribos conseguidos</dt>");
    expect(many).toContain("3 conseguidos de 4 intentos");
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
