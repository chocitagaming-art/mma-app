import { describe, expect, it } from "vitest";

import {
  actaGripRounds,
  buildActaFilm,
  type ActaFilmInput,
} from "@/lib/acta-film";
import type { FightRoundStats } from "@/lib/types";

// «La pelea» (hueco 5) of a fight WITHOUT live samples: «la película del acta»
// (owner's pick, option A «Retransmisión», 8-dic-2026). Everything comes from
// the official record per round (fight_stats_rounds, UFCStats).

const OLIVEIRA = 6493;
const TOPURIA = 5828;

function row(
  p: Partial<FightRoundStats> & { fighterId: number; round: number },
): FightRoundStats {
  return {
    sigStrikesLanded: 0,
    sigStrikesAttempted: 0,
    takedownsLanded: 0,
    takedownsAttempted: 0,
    submissionAttempts: 0,
    controlTimeSeconds: 0,
    knockdowns: 0,
    ...p,
  };
}

// 3422 Oliveira vs Topuria, as the database holds it on 8-dic-2026.
const FIGHT_3422: ActaFilmInput = {
  rounds: [
    row({
      fighterId: TOPURIA,
      round: 1,
      sigStrikesLanded: 21,
      sigStrikesAttempted: 29,
      controlTimeSeconds: 61,
      knockdowns: 1,
    }),
    row({
      fighterId: OLIVEIRA,
      round: 1,
      sigStrikesLanded: 9,
      sigStrikesAttempted: 16,
      takedownsAttempted: 2,
      controlTimeSeconds: 21,
    }),
  ],
  grip: [{ round: 1, redControlSeconds: 21, blueControlSeconds: 61 }],
  redId: OLIVEIRA,
  blueId: TOPURIA,
  redName: "Charles Oliveira",
  blueName: "Ilia Topuria",
  winnerId: TOPURIA,
  method: "KO/TKO - Punch",
  endRound: 1,
  endTime: "2:27",
  scheduledRounds: 5,
};

describe("buildActaFilm · 3422 Oliveira-Topuria (KO 2:27 del primero, a cinco asaltos)", () => {
  const view = buildActaFilm(FIGHT_3422);

  it("hay película del acta", () => {
    expect(view).not.toBeNull();
  });

  it("titular: «Así lo resolvió en 147 segundos», la cifra del color del ganador (azul)", () => {
    expect(view?.headline).toEqual({
      segs: ["Así lo resolvió en ", { b: "147" }, " segundos"],
      tone: "blue",
    });
  });

  it("entradilla: duró 2:27 de los 25 minutos posibles y explica lo gris rayado", () => {
    expect(view?.lede).toEqual([
      "Duró ",
      { b: "2:27" },
      " de los 25 minutos posibles. Cada franja es un asalto de cinco minutos: lo gris rayado es lo que no se llegó a pelear.",
    ]);
  });

  it("la tira: cinco asaltos previstos, solo el 1 peleado al 49 % con la marca «KO · 2:27»", () => {
    expect(view?.reel).toEqual([
      {
        round: 1,
        fought: true,
        share: 0.49,
        clock: "2:27 de 5:00",
        finish: "KO · 2:27",
      },
      { round: 2, fought: false, share: 0, clock: "No se peleó", finish: null },
      { round: 3, fought: false, share: 0, clock: "No se peleó", finish: null },
      { round: 4, fought: false, share: 0, clock: "No se peleó", finish: null },
      { round: 5, fought: false, share: 0, clock: "No se peleó", finish: null },
    ]);
    expect(view?.finishCorner).toBe("blue");
  });

  it("asalto 1: golpes que entraron de los lanzados, a la escala del que más lanzó", () => {
    const r1 = view?.rounds[0];
    expect(r1?.round).toBe(1);
    expect(r1?.finish).toBe("KO · 2:27");
    expect(r1?.red).toEqual({ landed: 9, attempted: 16 });
    expect(r1?.blue).toEqual({ landed: 21, attempted: 29 });
    expect(r1?.scale).toBe(29);
  });

  it("asalto 1: el agarre en tres tramos (rojo 0:21 · nadie 1:05 · azul 1:01)", () => {
    const grip = view?.rounds[0].grip;
    expect(grip?.kind).toBe("split");
    if (grip?.kind !== "split") return;
    expect(grip.segments.map((s) => [s.corner, s.clock])).toEqual([
      ["red", "0:21"],
      ["nobody", "1:05"],
      ["blue", "1:01"],
    ]);
    expect(grip.label).toBe(
      "Oliveira tuvo sujeto a Topuria 0:21; nadie sujetó a nadie 1:05; Topuria tuvo sujeto a Oliveira 1:01",
    );
  });

  it("asalto 1, lo que pasó: la caída de Topuria y los derribos fallados de Oliveira", () => {
    expect(view?.rounds[0].events).toEqual([
      { corner: "blue", segs: ["Topuria tumbó a Oliveira ", { b: "1 vez" }] },
      { corner: "red", segs: [{ b: "0 de 2" }, " derribos de Oliveira"] },
    ]);
  });
});

describe("buildActaFilm · a decisión, cinco asaltos enteros", () => {
  const rounds = [1, 2, 3, 4, 5].flatMap((round) => [
    row({ fighterId: 1, round, sigStrikesLanded: 10, sigStrikesAttempted: 20 }),
    row({
      fighterId: 2,
      round,
      sigStrikesLanded: 12,
      sigStrikesAttempted: 30,
      takedownsLanded: round === 5 ? 3 : 0,
      takedownsAttempted: round === 5 ? 3 : 0,
      controlTimeSeconds: round === 5 ? 67 : 0,
    }),
  ]);
  const view = buildActaFilm({
    rounds,
    grip: [1, 2, 3, 4, 5].map((round) => ({
      round,
      redControlSeconds: 0,
      blueControlSeconds: round === 5 ? 67 : 0,
    })),
    redId: 1,
    blueId: 2,
    redName: "Ana Rojo",
    blueName: "Bea Azul",
    winnerId: 2,
    method: "U-DEC",
    endRound: 5,
    endTime: "5:00",
    scheduledRounds: 5,
  });

  it("titular: se fue a los jueces tras 25 minutos", () => {
    expect(view?.headline).toEqual({
      segs: ["Se fue a los jueces tras ", { b: "25" }, " minutos"],
      tone: "blue",
    });
  });

  it("entradilla sin gris rayado: se pelearon los 25 minutos", () => {
    expect(view?.lede).toEqual([
      "Se pelearon los ",
      { b: "25" },
      " minutos. Cada franja es un asalto de cinco minutos.",
    ]);
  });

  it("la tira: cinco asaltos enteros y sin marca de final", () => {
    expect(
      view?.reel.map((r) => [r.fought, r.share, r.clock, r.finish]),
    ).toEqual(Array(5).fill([true, 1, "5:00", null]));
    expect(view?.rounds.map((r) => r.finish)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("un asalto con nadie sujetando un segundo: el agarre es un tramo solo, «nadie»", () => {
    const grip = view?.rounds[0].grip;
    expect(
      grip?.kind === "split" ? grip.segments.map((s) => s.corner) : grip,
    ).toEqual(["nobody"]);
  });

  it("derribos acertados en plural y los asaltos sin nada dicen que no hubo nada", () => {
    expect(view?.rounds[4].events).toEqual([
      { corner: "blue", segs: [{ b: "3 de 3" }, " derribos de Azul"] },
    ]);
    expect(view?.rounds[0].events).toEqual([]);
  });
});

describe("buildActaFilm · lo que no se inventa", () => {
  it("sin acta por asaltos no hay película del acta", () => {
    expect(buildActaFilm({ ...FIGHT_3422, rounds: [] })).toBeNull();
  });

  it("acta a medias (falta una esquina de un asalto): no hay película", () => {
    expect(
      buildActaFilm({ ...FIGHT_3422, rounds: FIGHT_3422.rounds.slice(0, 1) }),
    ).toBeNull();
  });

  it("acta que no llega al asalto del final: no hay película (se está cargando)", () => {
    expect(
      buildActaFilm({ ...FIGHT_3422, endRound: 2, endTime: "1:00" }),
    ).toBeNull();
  });

  it("sin reloj del final no se sabe cuánto duró: no hay película", () => {
    expect(buildActaFilm({ ...FIGHT_3422, endTime: null })).toBeNull();
  });

  it("sin asaltos previstos no se pintan asaltos grises inventados", () => {
    const view = buildActaFilm({ ...FIGHT_3422, scheduledRounds: null });
    expect(view?.reel.map((r) => r.round)).toEqual([1]);
    expect(view?.lede).toEqual([
      "Duró ",
      { b: "2:27" },
      ". Cada franja es un asalto de cinco minutos.",
    ]);
  });

  it("el agarre sin acta de un asalto se dice, nunca se pinta como cero", () => {
    const view = buildActaFilm({
      ...FIGHT_3422,
      grip: [{ round: 1, redControlSeconds: null, blueControlSeconds: null }],
    });
    expect(view?.rounds[0].grip).toEqual({
      kind: "unmeasured",
      text: "Sin acta del agarre de este asalto",
    });
  });

  it("sin filas de agarre del asalto, el asalto no lleva banda de agarre", () => {
    expect(
      buildActaFilm({ ...FIGHT_3422, grip: [] })?.rounds[0].grip,
    ).toBeNull();
  });

  it("sumisión: la marca dice «Sumisión · 3:10» y el titular del asalto si pasa del primero", () => {
    const rounds = [1, 2].flatMap((round) => [
      row({ fighterId: 1, round, submissionAttempts: round === 2 ? 1 : 0 }),
      row({ fighterId: 2, round }),
    ]);
    const view = buildActaFilm({
      ...FIGHT_3422,
      rounds,
      grip: [],
      redId: 1,
      blueId: 2,
      redName: "Ana Rojo",
      blueName: "Bea Azul",
      winnerId: 1,
      method: "Submission - Rear Naked Choke",
      endRound: 2,
      endTime: "3:10",
      scheduledRounds: 3,
    });
    expect(view?.headline).toEqual({
      segs: ["Así lo resolvió en el asalto ", { b: "2" }],
      tone: "red",
    });
    expect(view?.reel[1]).toMatchObject({
      fought: true,
      clock: "3:10 de 5:00",
      finish: "Sumisión · 3:10",
    });
    expect(view?.rounds[1].events).toEqual([
      { corner: "red", segs: [{ b: "1" }, " intento de sumisión de Rojo"] },
    ]);
  });

  it("sin ganador (nulo o empate) el titular solo dice cuánto duró, en tinta", () => {
    const view = buildActaFilm({
      ...FIGHT_3422,
      winnerId: null,
      method: "Overturned",
    });
    expect(view?.headline).toEqual({
      segs: ["Duró ", { b: "2:27" }],
      tone: "plain",
    });
    expect(view?.reel[0].finish).toBe("Final · 2:27");
    expect(view?.finishCorner).toBeNull();
  });
});

describe("actaGripRounds · el agarre en bandas dentro de la película con muestras", () => {
  it("una banda por asalto con fila de agarre, con los mismos tramos que la película del acta", () => {
    const out = actaGripRounds({
      grip: [
        { round: 1, redControlSeconds: 0, blueControlSeconds: 0 },
        { round: 2, redControlSeconds: 0, blueControlSeconds: 34 },
      ],
      redName: "Ana Rojo",
      blueName: "Bea Azul",
      endRound: 2,
      endTime: "5:00",
    });
    expect(out.map((r) => r.round)).toEqual([1, 2]);
    expect(
      out[1].grip.kind === "split"
        ? out[1].grip.segments.map((s) => [s.corner, s.clock])
        : null,
    ).toEqual([
      ["nobody", "4:26"],
      ["blue", "0:34"],
    ]);
  });

  it("sin acta del agarre (combate en directo, aún sin UFCStats) no hay bandas", () => {
    expect(
      actaGripRounds({
        grip: [],
        redName: "A",
        blueName: "B",
        endRound: 1,
        endTime: "2:00",
      }),
    ).toEqual([]);
  });

  it("si ningún asalto tiene reparto no hay bandas (serían filas de «sin acta» seguidas)", () => {
    expect(
      actaGripRounds({
        grip: [{ round: 1, redControlSeconds: null, blueControlSeconds: null }],
        redName: "A",
        blueName: "B",
        endRound: 1,
        endTime: "2:00",
      }),
    ).toEqual([]);
  });
});
