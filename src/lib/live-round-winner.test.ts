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

// Review 8-dic (Codex, finding 6): «Más golpes» counts only the rounds won in
// strikes; the maqueta's «Kopylov 1» was his R4, 26 a 26 broken by a takedown,
// which was not «más golpes»: now apart («1 desempatado»), whose in the note.
describe("roundsLegend: «Asaltos con más golpes: Adesanya 3 · Kopylov 0», el desempatado aparte, y el aviso", () => {
  it("descanso tras el R4 del estelar (la maqueta)", () => {
    expect(roundsLegend(calls(4), "Israel Adesanya", "Roman Kopylov")).toEqual({
      red: { name: "Adesanya", n: 3 },
      blue: { name: "Kopylov", n: 0 },
      tieBroken: 1,
      even: 0,
      pending: 0,
      note: "R4: 26 a 26, desempata 1 derribo de Kopylov · no es la tarjeta de los jueces",
    });
  });

  it("al acabar: Adesanya 4 · Kopylov 0 (y su R4 desempatado), aunque los jueces dieron ganador a Kopylov", () => {
    const l = roundsLegend(calls(5), "Israel Adesanya", "Roman Kopylov");
    expect([l?.red.n, l?.blue.n, l?.tieBroken]).toEqual([4, 0, 1]);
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
      "R1: 10 a 10, desempata el control de Topuria (1:20 a 0:45) · R2: 5 a 5, desempatan los derribos de Topuria (2 a 1) · R3: 4 a 4, igualado en todo · no es la tarjeta de los jueces",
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
  // These samples carry no `tdl` nor `ctrl`: unknown, never 0 (review 8-dic).
  const u = (ssl: number) => ({ ssl, td: null, ctrl: null });
  const night = [
    sample(1, "3:00", { ssl: 8 }, { ssl: 3 }),
    sample(1, "-", { ssl: 19 }, { ssl: 7 }), // the break: closes R1 with its burst
    sample(2, "4:00", { ssl: 22 }, { ssl: 9, tdl: 1 }),
  ];

  it("con el R2 en marcha solo sale el R1 (el R2 va a medias)", () => {
    expect(closedRoundCalls(night, 1, 2, 1)).toEqual([roundWinner(1, u(19), u(7))]);
  });

  // Review 8-dic (Codex, finding 1): before, the R2 at 4:00 (one minute in) came
  // out as a round too; with no close it is half a round.
  it("nunca más asaltos de los que hay CERRADOS en las muestras, y nada sin muestras o sin ids", () => {
    expect(closedRoundCalls(night, 1, 2, 5)).toHaveLength(1);
    expect(closedRoundCalls([], 1, 2, 3)).toEqual([]);
    expect(closedRoundCalls(night, null, 2, 1)).toEqual([]);
  });

  // Review 8-dic: the ingestion keeps only the corners ESPN served; a corner with
  // no sample would read 0 in every round («Asaltos con más golpes: Topuria 3 · Luna 0»).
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
    expect(closedRoundCalls(gap, 1, 2, 3)).toEqual([roundWinner(1, u(19), u(7))]);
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

  // Review 8-dic (Codex, finding 5): rule 2 counts the COMPLETE rounds only, so
  // a KO in the R3 after winning the R1 and the R2 is «los dos primeros».
  it("regla 2 · KO en el R3 tras ganar el R1 y el R2 (1 a 4 en el R3): «tras dominar los dos primeros asaltos: 27 a 13»", () => {
    expect(story("red", "KO/TKO - Punches", [[c(12), c(8)], [c(15), c(5)], [c(1), c(4)]], ["Ana Uno", "Bea Dos"])).toEqual({
      text: " tras dominar los dos primeros asaltos:",
      strong: "27 a 13",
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

// ── Review (Codex, 8-dic) ───────────────────────────────────────────────────
// A round counts (its colour, its figures in the headline) only with its
// STATISTICAL CLOSE: a sample of BOTH corners that proves the round is over and
// is cut in it — the bell (End of round with the clock run out, or «-»), a
// running clock at 0:00, ESPN's 'post' or End of fight, or a sample of the next
// round within its first FILM_LATE_BURST_SECONDS (its own clock says so).
function raw(
  period: number,
  clock: string | null,
  red: Record<string, number> | null,
  blue: Record<string, number> | null,
  { status, state = "in" }: { status?: string; state?: "in" | "post" } = {},
): FightTimelineSample {
  const stats: Record<string, Record<string, number>> = {};
  if (red) stats[1] = red;
  if (blue) stats[2] = blue;
  const s = mapFightTimelineSample({
    state,
    status_name: status ?? (state === "post" ? "STATUS_FINAL" : "STATUS_IN_PROGRESS_2"),
    period,
    display_clock: clock,
    stats,
    sampled_at: "2026-12-12 22:00:00+00",
  });
  if (!s) throw new Error("bad sample");
  return s;
}
const BELL = { status: "STATUS_END_OF_ROUND" };
const k = (ssl: number, tdl = 0, ctrl = 0) => ({ ssl, tdl, ctrl });

describe("[review 8-dic] closedRoundCalls: un asalto solo cuenta con su cierre estadístico", () => {
  it("hallazgo 1: la última muestra del R3 llega a 3:00 del final y entra el resultado: el R3 no se pinta (y la frase no tiene los tres)", () => {
    const night = [
      raw(1, "-", k(7), k(5), BELL),
      raw(2, "-", k(14), k(11), BELL),
      raw(3, "3:00", k(21), k(16)), // 2 min into the R3: 3 minutes still to come
    ];
    const through = closedThrough({ state: "resultado", period: 3, rest: false, endRound: 3 });
    expect(closedRoundCalls(night, 1, 2, through).map((x) => x.round)).toEqual([1, 2]);
    expect(
      resultStory({
        winner: "red",
        method: "U-DEC",
        endRound: 3,
        calls: closedRoundCalls(night, 1, 2, through),
        redName: "Ana Roja",
        blueName: "Bea Azul",
      }),
    ).toBeNull();
  });

  it("la campana del R3 («-» o 0:00) o la 'post' lo cierran", () => {
    const base = [raw(1, "-", k(7), k(5), BELL), raw(2, "-", k(14), k(11), BELL), raw(3, "3:00", k(21), k(16))];
    expect(closedRoundCalls([...base, raw(3, "-", k(30), k(18), BELL)], 1, 2, 3)).toHaveLength(3);
    expect(closedRoundCalls([...base, raw(3, "0:00", k(30), k(18))], 1, 2, 3)).toHaveLength(3);
    expect(closedRoundCalls([...base, raw(3, "5:00", k(30), k(18), { state: "post" })], 1, 2, 3)).toHaveLength(3);
  });

  it("sin campana, una muestra del asalto siguiente en sus 10 primeros segundos cierra el anterior; una de más tarde no (el anterior iría a medias)", () => {
    const early = [raw(1, "3:00", k(4), k(2)), raw(2, "4:55", k(9), k(6))];
    expect(closedRoundCalls(early, 1, 2, 1)).toEqual([roundWinner(1, c(9), c(6))]);
    const late = [raw(1, "3:00", k(4), k(2)), raw(2, "2:00", k(15), k(9))];
    expect(closedRoundCalls(late, 1, 2, 1)).toEqual([]);
  });

  it("«End of round» con tiempo por delante (ESPN lo pone a mitad de asalto, 15409) no cierra nada hasta la 'post'", () => {
    const night = [raw(1, "-", k(7), k(5), BELL), raw(2, "2:29", k(12), k(9), BELL)];
    expect(closedRoundCalls(night, 1, 2, 2)).toHaveLength(1);
    expect(closedRoundCalls([...night, raw(2, "2:31", k(12), k(9), { state: "post" })], 1, 2, 2)).toHaveLength(2);
  });

  it("el cierre necesita a los DOS rincones: la campana con uno solo no basta", () => {
    const night = [raw(1, "3:00", k(4), k(2)), raw(1, "-", k(9), null, BELL)];
    expect(closedRoundCalls(night, 1, 2, 1)).toEqual([]);
  });
});

describe("[review 8-dic] hallazgo 2: un dato que falta no es un cero", () => {
  it("golpes 10 a 10, un derribo azul y el rojo sin dato de derribos: desempate pendiente, sin color", () => {
    const call = roundWinner(1, { ssl: 10, td: null, ctrl: 0 }, { ssl: 10, td: 1, ctrl: 0 });
    expect(call).toMatchObject({ winner: null, by: null, pending: "td" });
  });

  it("y si los golpes ya deciden, el dato que falta da igual", () => {
    expect(roundWinner(1, { ssl: 12, td: null, ctrl: null }, { ssl: 10, td: 1, ctrl: 9 })).toMatchObject({ winner: "red", by: "ssl" });
  });

  it("de las muestras: el rojo sin `tdl` en el cierre del R1 → pendiente; con el texto que lo dice", () => {
    const night = [raw(1, "3:00", { ssl: 4 }, k(2, 0)), raw(1, "-", { ssl: 10 }, k(10, 1), BELL)];
    const [r1] = closedRoundCalls(night, 1, 2, 1);
    expect(r1).toMatchObject({ winner: null, by: null, pending: "td" });
    expect(roundCallTitle(r1, "Ana Roja", "Bea Azul")).toBe("R1: 10 a 10; sin datos de derribos para desempatar");
    const l = roundsLegend([r1], "Ana Roja", "Bea Azul");
    expect(l).toMatchObject({ red: { n: 0 }, blue: { n: 0 }, even: 0, pending: 1 });
    expect(l?.note).toBe("R1: 10 a 10, sin datos de derribos para desempatar · no es la tarjeta de los jueces");
  });
});

describe("[review 8-dic] hallazgo 5: el asalto de la finalización no es un asalto dominado", () => {
  const story = (method: string, rounds: [ReturnType<typeof c>, ReturnType<typeof c>][]) =>
    resultStory({
      winner: "red",
      method,
      endRound: rounds.length,
      calls: rounds.map(([r, b], i) => roundWinner(i + 1, r, b)),
      redName: "Ana Uno",
      blueName: "Bea Dos",
    });

  it("KO en el R2 tras ganar el R1 20 a 5 y un 1 a 0 en los segundos del R2: «tras dominar el 1.er asalto: 20 a 5», nunca «los dos asaltos»", () => {
    expect(story("KO/TKO - Punches", [[c(20), c(5)], [c(1), c(0)]])).toEqual({
      text: " tras dominar el 1.er asalto:",
      strong: "20 a 5",
      tail: "en golpes",
    });
  });

  it("KO en el R3 tras ganar el R1 y el R2: «tras dominar los dos primeros asaltos», con las cifras de esos dos", () => {
    expect(story("KO/TKO - Punches", [[c(12), c(8)], [c(15), c(5)], [c(3), c(0)]])).toEqual({
      text: " tras dominar los dos primeros asaltos:",
      strong: "27 a 13",
      tail: "en golpes",
    });
  });

  it("con una finalización, el asalto final no necesita estar en las muestras (no se cuenta)", () => {
    expect(
      resultStory({
        winner: "red",
        method: "SUB - Rear Naked Choke",
        endRound: 3,
        calls: [roundWinner(1, c(12), c(8)), roundWinner(2, c(15), c(5))],
        redName: "Ana Uno",
        blueName: "Bea Dos",
      })?.text,
    ).toBe(" tras dominar los dos primeros asaltos:");
  });
});

describe("[review 8-dic] hallazgo 6: «Más golpes» cuenta solo los asaltos ganados en golpes", () => {
  it("el estelar en el descanso del R4: Adesanya 3 · Kopylov 0, y el R4 aparte, desempatado por el derribo de Kopylov", () => {
    expect(roundsLegend(calls(4), "Israel Adesanya", "Roman Kopylov")).toEqual({
      red: { name: "Adesanya", n: 3 },
      blue: { name: "Kopylov", n: 0 },
      tieBroken: 1,
      even: 0,
      pending: 0,
      note: "R4: 26 a 26, desempata 1 derribo de Kopylov · no es la tarjeta de los jueces",
    });
  });
});

// Review 8-dic (second pass, on finding 4): a finish inside the first
// FILM_LATE_BURST_SECONDS of a round keeps that round's strikes in it, but then
// the late burst ESPN drops of the round BEFORE lands there too, and there is no
// telling the two apart. The round before is closed with the bell's figures,
// which may come before its burst: its colour and its sentence could flip.
describe("[review 8-dic] KO en los 10 primeros segundos: el asalto anterior queda sin cerrar", () => {
  const END = { status: "STATUS_END_OF_ROUND" };
  const night = [
    raw(1, "-", k(10), k(12), END), // the bell, BEFORE the R1's burst
    raw(2, "4:57", k(15), k(12)), // the R1's burst (+5 red), 3 s into the R2
    raw(2, "4:52", k(18), k(12)), // the KO's strikes
    raw(2, "4:52", k(18), k(12), END), // ESPN freezes the clock
    raw(2, "0:08", k(18), k(12), { state: "post" }),
  ];

  it("ni pastilla del R1 ni del R2 (no se sabe qué parte es ráfaga del R1 y qué es KO)", () => {
    expect(closedRoundCalls(night, 1, 2, 2)).toEqual([]);
  });

  it("y la frase del titular no sale: nunca «tras perder el 1.º en golpes: 10 a 12»", () => {
    const story = resultStory({
      winner: "red",
      method: "KO/TKO - Punches",
      endRound: 2,
      calls: closedRoundCalls(night, 1, 2, 2),
      redName: "Ana Roja",
      blueName: "Bea Azul",
    });
    expect(story).toBeNull();
  });

  it("un KO fuera de la ventana (R2 a 1:00) no cambia nada: el R1 se cierra con su campana", () => {
    const later = [
      raw(1, "-", k(10), k(12), END),
      raw(2, "4:00", k(15), k(12)),
      raw(2, "4:00", k(15), k(12), END),
      raw(2, "1:00", k(15), k(12), { state: "post" }),
    ];
    expect(closedRoundCalls(later, 1, 2, 2).map((x) => [x.round, x.winner])).toEqual([
      [1, "blue"],
      [2, "red"],
    ]);
  });
});
