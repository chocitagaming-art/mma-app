import { describe, expect, it } from "vitest";

import { modelVsCasas, rowModelMark } from "@/lib/live-model";
import type { EventBout } from "@/lib/types";

// [t6-4] Mejora 2 (option 3 of maqueta-t6-4-directo-4-mejoras.html): the model
// against the bookmakers on /en-vivo, from the model's forecast FROZEN before
// the night. The cases are the 1105's (UFC Riad, 5-dic-2026).

type Corner = { id: number; name: string };
function bout(red: Corner, blue: Corner, oddsRed: number, oddsBlue: number, winner: "red" | "blue" | null = null): EventBout {
  const f = (c: Corner) => ({
    id: c.id,
    name: c.name,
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
  });
  return {
    fightId: 22315,
    weightClass: "Middleweight",
    method: winner ? "Decision - Unanimous" : null,
    endRound: winner ? 5 : null,
    endTime: winner ? "5:00" : null,
    scheduledRounds: 5,
    winnerId: winner === "red" ? red.id : winner === "blue" ? blue.id : null,
    boutOrder: 1,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed,
    oddsBlue,
    red: f(red),
    blue: f(blue),
  } as EventBout;
}

const ADESANYA = { id: 1, name: "Israel Adesanya" };
const KOPYLOV = { id: 2, name: "Roman Kopylov" };
// 1,60 / 2,40 without the margin: Adesanya 60 % (the maqueta's figure).
const estelar = (winner: "red" | "blue" | null = null) => bout(ADESANYA, KOPYLOV, 1.6, 2.4, winner);
const row = (b: EventBout) => ({
  bout: b,
  outcome: b.winnerId == null ? null : b.winnerId === b.red.id ? ("red" as const) : ("blue" as const),
});
// The model's frozen pick: Kopylov 57 % (p for the red corner, Adesanya).
const MODEL_RED = 0.429;

describe("modelVsCasas: la barra de AHORA con las dos agujas", () => {
  it("estelar de la 1105, antes del resultado: no coinciden y nadie ha acertado aún", () => {
    expect(modelVsCasas(row(estelar()), MODEL_RED)).toEqual({
      model: { corner: "blue", name: "Kopylov", pct: 57, pRed: MODEL_RED },
      casas: { corner: "red", name: "Adesanya", pct: 60, pRed: expect.closeTo(0.6, 6) },
      differ: true,
      modelHit: null,
      casasHit: null,
    });
  });

  it("al caer el resultado (gana Kopylov): acierta el modelo y fallan las casas", () => {
    const v = modelVsCasas(row(estelar("blue")), MODEL_RED);
    expect(v?.modelHit).toBe(true);
    expect(v?.casasHit).toBe(false);
  });

  it("Riley (53 % las casas, 60 % el modelo, mismo luchador): coinciden", () => {
    const riley = bout({ id: 3, name: "Austin Riley" }, { id: 4, name: "Gabriel Santos" }, 1.8, 2.05);
    const v = modelVsCasas(row(riley), 0.6);
    expect(v?.differ).toBe(false);
    expect(v?.model.name).toBe("Riley");
    expect(v?.casas.name).toBe("Riley");
  });

  it("sin pronóstico congelado del modelo, o sin cuotas: nada (se queda la barra de siempre)", () => {
    expect(modelVsCasas(row(estelar()), null)).toBeNull();
    expect(modelVsCasas(row(bout(ADESANYA, KOPYLOV, null as unknown as number, null as unknown as number)), MODEL_RED)).toBeNull();
  });

  it("el modelo a la par: no tiene esquina, no hay desacuerdo ni acierto", () => {
    const v = modelVsCasas(row(estelar("blue")), 0.5);
    expect(v?.model.corner).toBeNull();
    expect(v?.differ).toBe(false);
    expect(v?.modelHit).toBeNull();
  });
});

describe("rowModelMark: la marca en la fila de «Combate a combate», solo cuando no coinciden", () => {
  it("antes del resultado: «≠ Modelo: Kopylov»", () => {
    expect(rowModelMark(row(estelar()), MODEL_RED)).toEqual({ kind: "differ", name: "Kopylov" });
  });

  it("al acabar: «✓ Acertó el modelo» o «✗ Falló el modelo»", () => {
    expect(rowModelMark(row(estelar("blue")), MODEL_RED)).toEqual({ kind: "hit" });
    expect(rowModelMark(row(estelar("red")), MODEL_RED)).toEqual({ kind: "miss" });
  });

  it("si coinciden, o no hay modelo, o es un empate: ninguna marca", () => {
    expect(rowModelMark(row(estelar()), 0.7)).toBeNull();
    expect(rowModelMark(row(estelar()), null)).toBeNull();
    expect(rowModelMark({ bout: estelar(), outcome: "draw" }, MODEL_RED)).toBeNull();
  });
});
