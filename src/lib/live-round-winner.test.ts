import { describe, expect, it } from "vitest";

import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import { ANDRUSCA, FILM_21254, OSMANLI } from "@/lib/__fixtures__/film-21254";
import { closedRoundCalls, closedThrough, resultStory, roundCallTitle, roundsLegend, roundWinner } from "@/lib/live-round-winner";

// [t6-4] Mejora 3 (option 3 + 3b-2 of maqueta-t6-4-directo-4-mejoras.html): who
// landed MORE SIGNIFICANT STRIKES in each CLOSED round. A tie goes to more
// takedowns, then to more control; all even is «igualado». Never «ganó el
// asalto»: it is not the judges' card. The figures are the 1105's main event,
// Adesanya (red) vs. Kopylov (blue), from the official record of /fights/22315.

const c = (ssl: number, td = 0, ctrl = 0) => ({ ssl, td, ctrl });

// Per round: [Adesanya, Kopylov].
const ESTELAR = [
  [c(19), c(7)],
  [c(21), c(15)],
  [c(30), c(13)],
  [c(26), c(26, 1)], // 26 a 26: Kopylov's takedown breaks the tie
  [c(18), c(15)],
] as const;
const calls = (n: number) => ESTELAR.slice(0, n).map(([r, b], i) => roundWinner(i + 1, r, b));

describe("roundWinner: quién hizo más golpes significativos en un asalto", () => {
  it("R1 del estelar: Adesanya, 19 a 7, por golpes", () => {
    expect(roundWinner(1, c(19), c(7))).toEqual({ round: 1, red: c(19), blue: c(7), winner: "red", by: "ssl" });
  });

  it("R4 del estelar, 26 a 26: lo desempata el derribo de Kopylov (y la esquinita lo marca)", () => {
    expect(roundWinner(4, c(26), c(26, 1))).toMatchObject({ winner: "blue", by: "td" });
  });

  it("empate en golpes y derribos: decide el control", () => {
    expect(roundWinner(2, c(10, 1, 80), c(10, 1, 45))).toMatchObject({ winner: "red", by: "ctrl" });
  });

  it("todo igual: «igualado», sin color", () => {
    expect(roundWinner(2, c(10, 1, 45), c(10, 1, 45))).toMatchObject({ winner: null, by: null });
  });
});

describe("closedThrough: solo asaltos CERRADOS, nunca a mitad", () => {
  it("en combate, con el asalto 2 en marcha: solo el R1", () => {
    expect(closedThrough({ state: "combate", period: 2, rest: false, endRound: null })).toBe(1);
  });
  it("en el descanso tras el 4.º (primera pasada del descanso): hasta el R4", () => {
    expect(closedThrough({ state: "combate", period: 4, rest: true, endRound: null })).toBe(4);
  });
  it("en el R1 en marcha: ninguno", () => {
    expect(closedThrough({ state: "combate", period: 1, rest: false, endRound: null })).toBe(0);
    expect(closedThrough({ state: "combate", period: null, rest: false, endRound: null })).toBe(0);
  });
  it("sellando: hasta el periodo de ESPN; resultado y terminado: hasta el asalto final", () => {
    expect(closedThrough({ state: "sellando", period: 3, rest: false, endRound: null })).toBe(3);
    expect(closedThrough({ state: "resultado", period: 2, rest: false, endRound: 5 })).toBe(5);
    expect(closedThrough({ state: "terminado", period: null, rest: false, endRound: 2 })).toBe(2);
  });
  it("previa y entre: ninguno (no hay pastillas)", () => {
    expect(closedThrough({ state: "previa", period: null, rest: false, endRound: null })).toBe(0);
    expect(closedThrough({ state: "entre", period: 3, rest: false, endRound: 3 })).toBe(0);
  });
});

describe("roundsLegend: «Más golpes: Adesanya 3 · Kopylov 1», y el aviso", () => {
  it("descanso tras el R4 del estelar (la maqueta)", () => {
    expect(roundsLegend(calls(4), "Israel Adesanya", "Roman Kopylov")).toEqual({
      red: { name: "Adesanya", n: 3 },
      blue: { name: "Kopylov", n: 1 },
      even: 0,
      note: "R4: 26 a 26, desempata 1 derribo · no es la tarjeta de los jueces",
    });
  });

  it("al acabar: Adesanya 4 · Kopylov 1, aunque los jueces dieron ganador a Kopylov", () => {
    const l = roundsLegend(calls(5), "Israel Adesanya", "Roman Kopylov");
    expect([l?.red.n, l?.blue.n]).toEqual([4, 1]);
  });

  it("sin desempates: solo el aviso, con mayúscula", () => {
    expect(roundsLegend(calls(3), "Israel Adesanya", "Roman Kopylov")?.note).toBe("No es la tarjeta de los jueces");
  });

  it("desempate por control, por varios derribos e igualado: cada uno dice el suyo", () => {
    const l = roundsLegend(
      [roundWinner(1, c(10, 0, 80), c(10, 0, 45)), roundWinner(2, c(5, 2), c(5, 1)), roundWinner(3, c(4, 1, 9), c(4, 1, 9))],
      "Aleksandre Topuria",
      "Santiago Luna",
    );
    expect(l?.even).toBe(1);
    expect(l?.note).toBe(
      "R1: 10 a 10, desempata el control (1:20 a 0:45) · R2: 5 a 5, desempatan los derribos (2 a 1) · R3: 4 a 4, igualado en todo · no es la tarjeta de los jueces",
    );
  });

  it("ningún asalto cerrado: nada", () => {
    expect(roundsLegend([], "A B", "C D")).toBeNull();
  });

  it("nunca dice «ganó» ni «asalto para»", () => {
    const l = roundsLegend(calls(5), "Israel Adesanya", "Roman Kopylov");
    expect(JSON.stringify(l)).not.toMatch(/gan[óo]|asalto para/i);
  });
});

describe("roundCallTitle: lo que dice cada pastilla al pasar el ratón", () => {
  it("por golpes, desempatado e igualado", () => {
    const [r1, , , r4] = calls(4);
    expect(roundCallTitle(r1, "Israel Adesanya", "Roman Kopylov")).toBe("R1, más golpes: Adesanya 19, Kopylov 7");
    expect(roundCallTitle(r4, "Israel Adesanya", "Roman Kopylov")).toBe("R4: 26 a 26; desempata 1 derribo de Kopylov");
    expect(roundCallTitle(roundWinner(2, c(3), c(3)), "Israel Adesanya", "Roman Kopylov")).toBe(
      "R2: 3 a 3; igualado en golpes, derribos y control",
    );
  });
});

// The samples of ESPN, cut per round as the film cuts them.
function sample(period: number, clock: string, red: Record<string, number>, blue: Record<string, number>): FightTimelineSample {
  const s = mapFightTimelineSample({
    state: "in",
    status_name: `STATUS_IN_PROGRESS_${period}`,
    period,
    display_clock: clock,
    stats: { 1: { ssl: 0, ...red }, 2: { ssl: 0, ...blue } },
    sampled_at: "2026-12-05 19:00:00+00",
  });
  if (!s) throw new Error("bad sample");
  return s;
}

describe("closedRoundCalls: de las muestras de ESPN a los asaltos cerrados", () => {
  const night = [
    sample(1, "3:00", { ssl: 8 }, { ssl: 3 }),
    sample(1, "-", { ssl: 19 }, { ssl: 7 }), // the break: closes R1 with its burst
    sample(2, "4:00", { ssl: 22 }, { ssl: 9, tdl: 1 }),
  ];

  it("con el R2 en marcha solo sale el R1 (el R2 va a medias)", () => {
    expect(closedRoundCalls(night, 1, 2, 1)).toEqual([roundWinner(1, c(19), c(7))]);
  });

  it("nunca más asaltos de los que hay en las muestras, y nada sin muestras o sin ids", () => {
    expect(closedRoundCalls(night, 1, 2, 5)).toHaveLength(2);
    expect(closedRoundCalls([], 1, 2, 3)).toEqual([]);
    expect(closedRoundCalls(night, null, 2, 1)).toEqual([]);
  });

  // Review 8-dic: the ingestion keeps only the corners ESPN served; a corner with
  // no sample would read 0 in every round («Más golpes: Topuria 3 · Luna 0»).
  const oneSide = (period: number, clock: string, ssl: number): FightTimelineSample => {
    const s = mapFightTimelineSample({
      state: "in",
      status_name: `STATUS_IN_PROGRESS_${period}`,
      period,
      display_clock: clock,
      stats: { 1: { ssl } },
      sampled_at: "2026-12-05 19:00:00+00",
    });
    if (!s) throw new Error("bad sample");
    return s;
  };

  // Review 8-dic: ESPN dropped Osmanli's R2 burst (+6) 4 s into the R3 of 21254.
  // At that sample the R2 pill must already carry it (17 for Osmanli, as the
  // official record), not the 11 of the break. 🪤 The R2 is still Andrusca's,
  // 18 a 17: ESPN's LIVE count gave Andrusca 4 more than the record (13) and
  // there is no cut that fixes that; the line already says it is not the card.
  it("21254 a 4:56 del R3: el R2 ya cuenta la ráfaga que ESPN soltó al empezar el R3 (Osmanli 17, como el acta)", () => {
    const through = closedThrough({ state: "combate", period: 3, rest: false, endRound: null });
    const r2 = closedRoundCalls(FILM_21254.slice(0, 28), ANDRUSCA, OSMANLI, through)[1];
    expect([r2.round, r2.red.ssl, r2.blue.ssl]).toEqual([2, 18, 17]);
  });

  it("con muestras de un solo rincón: nada (ni color, ni línea, ni frase)", () => {
    const solo = [oneSide(1, "3:00", 8), oneSide(1, "-", 19), oneSide(2, "-", 30), oneSide(3, "-", 45)];
    expect(closedRoundCalls(solo, 1, 2, 3)).toEqual([]);
  });

  it("un asalto cerrado sin muestra de un rincón: solo los asaltos de antes (después, las cifras irían infladas)", () => {
    const gap = [
      sample(1, "0:00", { ssl: 19 }, { ssl: 7 }),
      oneSide(2, "0:00", 30), // only red in the whole R2
      sample(3, "0:00", { ssl: 40 }, { ssl: 20 }),
    ];
    expect(closedRoundCalls(gap, 1, 2, 3)).toEqual([roundWinner(1, c(19), c(7))]);
  });
});

// [t6-4] Mejora 4, option 3: «la frase que mejor lo cuenta», added to the result's
// headline. Five rules, the first that fits wins. The four fights of the 1105 in
// the maqueta are the cases (figures of their official records).
describe("resultStory: la frase del titular al caer el resultado", () => {
  const story = (
    winner: "red" | "blue",
    method: string,
    rounds: [ReturnType<typeof c>, ReturnType<typeof c>][],
    names: [string, string],
  ) =>
    resultStory({
      winner,
      method,
      endRound: rounds.length,
      calls: rounds.map(([r, b], i) => roundWinner(i + 1, r, b)),
      redName: names[0],
      blueName: names[1],
    });

  it("regla 1 · acaba en el R1 (Filho somete a Silva, 3:23): nada", () => {
    expect(story("red", "SUB - Rear Naked Choke", [[c(9), c(4)]], ["Kaan Filho", "Jean Silva"])).toBeNull();
  });

  it("regla 2 · hizo más golpes en todos los asaltos (combate 1, Daniyalbekov): «tras dominar los tres asaltos: 83 a 15 en golpes»", () => {
    expect(
      story("red", "U-DEC", [[c(32), c(6)], [c(26), c(1)], [c(25), c(8)]], ["Nurullo Daniyalbekov", "Jakub Bryczek"]),
    ).toEqual({ text: " tras dominar los tres asaltos:", strong: "83 a 15", tail: "en golpes" });
  });

  it("regla 3 · ganó con menos golpes en total (el estelar, Kopylov): «con 5 derribos, aunque Adesanya conectó más golpes: 114 a 76»", () => {
    const rounds = ESTELAR.map(([r, b]) => [r, { ...b, td: 1 }] as [ReturnType<typeof c>, ReturnType<typeof c>]);
    expect(story("blue", "U-DEC", rounds, ["Israel Adesanya", "Roman Kopylov"])).toEqual({
      text: " con 5 derribos, aunque Adesanya conectó más golpes:",
      strong: "114 a 76",
      tail: null,
    });
  });

  it("regla 3 sin derribos de más: lo que sí hizo es el control; y si nada, solo el «aunque»", () => {
    const ctrl = story("blue", "S-DEC", [[c(20, 0, 10), c(12, 0, 200)], [c(15, 0, 0), c(14, 0, 150)], [c(10), c(18)]], ["Ana Roja", "Bea Azul"]);
    expect(ctrl?.text).toBe(" con 5:50 de control, aunque Roja conectó más golpes:");
    const bare = story("blue", "S-DEC", [[c(20), c(12)], [c(15), c(14)], [c(10), c(18)]], ["Ana Roja", "Bea Azul"]);
    expect(bare).toEqual({ text: ", aunque Roja conectó más golpes:", strong: "45 a 44", tail: null });
  });

  it("regla 4 · KO o sumisión tras perder un asalto en golpes (combate 10, M. Santos, KO en el R2): «tras perder el 1.º en golpes: 11 a 39»", () => {
    expect(story("red", "KO/TKO - Kick", [[c(11), c(39)], [c(1), c(4)]], ["Mateus Santos", "Nurlan Abdullaev"])).toEqual({
      text: " tras perder el 1.º en golpes:",
      strong: "11 a 39",
      tail: null,
    });
  });

  it("regla 5 · si no, su mejor asalto: «tras dominar el 2.º asalto: 26 a 1 en golpes»", () => {
    expect(story("red", "U-DEC", [[c(10), c(12)], [c(26), c(1)], [c(8), c(9)]], ["Ana Roja", "Bea Azul"])).toEqual({
      text: " tras dominar el 2.º asalto:",
      strong: "26 a 1",
      tail: "en golpes",
    });
    // «1.er» and «3.er» before «asalto»
    expect(story("red", "U-DEC", [[c(30), c(1)], [c(5), c(9)], [c(9), c(8)]], ["Ana Roja", "Bea Azul"])?.text).toBe(
      " tras dominar el 1.er asalto:",
    );
  });

  it("regla 5 · y si no ganó ninguno en golpes: nada", () => {
    expect(story("red", "U-DEC", [[c(10), c(10)], [c(5), c(5)]], ["Ana Roja", "Bea Azul"])).toBeNull();
  });

  // Review 8-dic: the round of a KO or a submission is cut short, so it is never
  // «the round he lost» (rule 4) nor «his best round» (rule 5): only the ones before.
  it("regla 4 · sumisión en el R2 tras ganar el R1 y perder el trozo del R2: su mejor asalto ANTERIOR, nunca «tras perder el 2.º»", () => {
    expect(story("red", "SUB - Arm Triangle", [[c(20), c(10)], [c(2), c(8)]], ["Ana Uno", "Bea Dos"])).toEqual({
      text: " tras dominar el 1.er asalto:",
      strong: "20 a 10",
      tail: "en golpes",
    });
  });

  it("regla 4 · KO en el R2 que iba perdiendo en golpes (20 a 5 y 3 a 9): «tras dominar el 1.er asalto: 20 a 5»", () => {
    expect(story("red", "KO/TKO - Punches", [[c(20), c(5)], [c(3), c(9)]], ["Ana Uno", "Bea Dos"])?.strong).toBe("20 a 5");
  });

  it("regla 5 · KO en el R3 tras ganar el R1 y el R2 (1 a 4 en el R3): su mejor asalto anterior", () => {
    expect(story("red", "KO/TKO - Punches", [[c(12), c(8)], [c(15), c(5)], [c(1), c(4)]], ["Ana Uno", "Bea Dos"])).toEqual({
      text: " tras dominar el 2.º asalto:",
      strong: "15 a 5",
      tail: "en golpes",
    });
  });

  it("regla 5 · KO en el R3 (25 a 3) con el R1 y el R2 igualados: nada, el asalto del KO no es «su mejor asalto»", () => {
    expect(story("red", "KO/TKO - Punches", [[c(10), c(10)], [c(7), c(7)], [c(25), c(3)]], ["Ana Uno", "Bea Dos"])).toBeNull();
  });

  it("regla 4 · KO en el R3 tras perder el R2: ese, el anterior", () => {
    expect(story("red", "KO/TKO - Punches", [[c(10), c(10)], [c(8), c(12)], [c(25), c(3)]], ["Ana Uno", "Bea Dos"])).toEqual({
      text: " tras perder el 2.º en golpes:",
      strong: "8 a 12",
      tail: null,
    });
  });

  it("regla 3 solo en una decisión: con DQ no dice «con 4 derribos, aunque…»; y sin método, nada", () => {
    const rounds: [ReturnType<typeof c>, ReturnType<typeof c>][] = [
      [c(20), c(10, 2)],
      [c(20), c(12, 2)],
    ];
    expect(story("blue", "DQ", rounds, ["Ana Uno", "Bea Dos"])).toBeNull();
    expect(
      resultStory({
        winner: "blue",
        method: null,
        endRound: 2,
        calls: rounds.map(([r, b], i) => roundWinner(i + 1, r, b)),
        redName: "Ana Uno",
        blueName: "Bea Dos",
      }),
    ).toBeNull();
  });

  it("con DQ en el R3, su mejor asalto anterior, nunca el del final (cortado)", () => {
    expect(story("red", "DQ", [[c(12), c(8)], [c(5), c(9)], [c(30), c(1)]], ["Ana Uno", "Bea Dos"])?.text).toBe(
      " tras dominar el 1.er asalto:",
    );
  });

  it("sin todos los asaltos en las muestras, o sin ganador: nada (nunca una frase con cifras a medias)", () => {
    expect(
      resultStory({ winner: "red", method: "U-DEC", endRound: 3, calls: [roundWinner(1, c(5), c(1))], redName: "A B", blueName: "C D" }),
    ).toBeNull();
  });
});
