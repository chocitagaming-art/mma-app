import { describe, expect, it } from "vitest";

import type { MainFightRaw, OfficialStatRow } from "@/lib/event-figures";
import {
  buildCareerFightKey,
  buildPastFightKey,
  buildRematchLine,
  fractionWords,
  multiplierWords,
  styleOf,
  type CareerInput,
  type FightKey,
  type PastKeyInput,
} from "@/lib/fight-key";

// «La clave» (hueco 2 of the fight page, mock-up A «Retransmisión», 8-dic-2026):
// a headline written from the data and three big figures. Every rule has its
// named case here; nothing in the piece is fixed text about one fight.

const text = (k: FightKey) => k.headline.parts.map((p) => p.text).join("");
const lede = (k: FightKey) => (k.lede ?? []).map((p) => p.text).join("");

function stat(id: number, o: Partial<OfficialStatRow>): OfficialStatRow {
  return {
    fighter_id: id,
    sig_strikes_landed: 0,
    sig_strikes_attempted: 0,
    takedowns_landed: 0,
    takedowns_attempted: 0,
    control_time_seconds: 0,
    knockdowns: 0,
    sig_str_head_landed: 0,
    sig_str_body_landed: 0,
    sig_str_leg_landed: 0,
    ...o,
  };
}

// Oliveira (red, 1) vs Topuria (blue, 2): the mock-up's fight.
const OLI = 1;
const TOP = 2;
function raw(red: Partial<OfficialStatRow>, blue: Partial<OfficialStatRow>, extra: Partial<MainFightRaw> = {}): MainFightRaw {
  return { official: [stat(OLI, red), stat(TOP, blue)], sample: null, scorecards: [], ...extra };
}
function past(o: Partial<PastKeyInput> = {}): PastKeyInput {
  return {
    redId: OLI,
    blueId: TOP,
    redName: "Charles Oliveira",
    blueName: "Ilia Topuria",
    winnerId: TOP,
    method: "KO/TKO",
    endRound: 1,
    endTime: "2:27",
    scheduledRounds: 5,
    raw: raw(
      { sig_strikes_landed: 8, sig_strikes_attempted: 20, takedowns_landed: 0, takedowns_attempted: 2, sig_str_head_landed: 5, sig_str_body_landed: 2, sig_str_leg_landed: 1 },
      { sig_strikes_landed: 21, sig_strikes_attempted: 29, knockdowns: 1, sig_str_head_landed: 17, sig_str_body_landed: 3, sig_str_leg_landed: 1 },
    ),
    ...o,
  };
}

describe("fractionWords", () => {
  it("17 of 21 is «4 de cada 5»", () => expect(fractionWords(17 / 21)).toBe("4 de cada 5"));
  it("a half is «1 de cada 2»", () => expect(fractionWords(0.5)).toBe("1 de cada 2"));
  it("all of them is «todos»", () => expect(fractionWords(1)).toBe("todos"));
  it("0.66 is «2 de cada 3»", () => expect(fractionWords(0.66)).toBe("2 de cada 3"));
  it("0.9 is «9 de cada 10»", () => expect(fractionWords(0.9)).toBe("9 de cada 10"));
  it("below a half there is no «de cada»", () => expect(fractionWords(0.4)).toBeNull());
});

describe("multiplierWords", () => {
  it("3× is «el triple»", () => expect(multiplierWords(0.6, 0.2)).toBe("el triple"));
  it("2.7× is «casi el triple» (Lopes 0,60 against Oliveira 0,22)", () => expect(multiplierWords(0.6, 0.22)).toBe("casi el triple"));
  it("2× is «el doble»", () => expect(multiplierWords(40, 20)).toBe("el doble"));
  it("1.77× is «casi el doble»", () => expect(multiplierWords(46, 26)).toBe("casi el doble"));
  it("1.3× has no word", () => expect(multiplierWords(26, 20)).toBeNull());
  it("against zero there is no multiple", () => expect(multiplierWords(3, 0)).toBeNull());
});

describe("buildPastFightKey · a KO in the 1st (the mock-up's fight)", () => {
  const k = buildPastFightKey(past())!;
  it("headline: the winner, the verb of the method and the time, in his colour", () => {
    expect(text(k)).toBe("Topuria lo tumbó en 2:27");
    expect(k.headline.parts.find((p) => p.text === "2:27")?.corner).toBe("blue");
  });
  it("second line: the zone where most of his strikes went", () => {
    expect(k.headline.sub).toBe("4 de cada 5 golpes, a la cabeza");
  });
  it("three figures: time, head share, the loser's failed takedowns", () => {
    expect(k.figures.map((f) => [f.key, f.corner, f.value, f.small ?? null, f.tail ?? null])).toEqual([
      ["time", "blue", "2:27", null, null],
      ["zone", "blue", "81", "%", null],
      ["td", "red", "0", "de", "2"],
    ]);
    expect(k.figures[0].label).toBe("Lo que tardó en ganar: ni medio asalto de los cinco que había.");
    expect(k.figures[1].label).toBe("De sus golpes que entraron fueron a la cabeza (17 de 21).");
    expect(k.figures[2].label).toBe("Derribos: lo intentó dos veces y nunca lo llevó al suelo.");
    expect(k.figures.map((f) => f.who)).toEqual(["Topuria", "Topuria", "Oliveira"]);
  });
  it("lede: the loser's failed takedowns and the winner's accuracy", () => {
    expect(lede(k)).toBe(
      "Oliveira buscó el derribo dos veces y no lo consiguió. Topuria acertó 21 de sus 29 golpes, lo tumbó una vez y acabó en el primer asalto.",
    );
    expect(k.lede!.filter((p) => p.strong).map((p) => p.text)).toEqual(["dos veces", "21 de sus 29 golpes"]);
  });
  it("meta: the official record", () => {
    expect(k.mode).toBe("past");
    expect(k.meta).toBe("Lo que decidió el combate · acta oficial");
  });
});

describe("buildPastFightKey · other endings", () => {
  it("a submission in the 3rd: «lo sometió en el 3.º asalto», time as elapsed fight time", () => {
    const k = buildPastFightKey(past({ method: "Submission", endRound: 3, endTime: "4:10", winnerId: OLI }))!;
    expect(text(k)).toBe("Oliveira lo sometió en el 3.º asalto");
    expect(k.headline.parts.find((p) => p.text === "3.º")?.corner).toBe("red");
    expect(k.figures[0]).toMatchObject({ key: "time", corner: "red", value: "14:10" });
    expect(k.figures[0].label).toBe("Lo que tardó en ganar: 14 minutos de pelea, en el 3.º asalto de 5.");
  });

  it("a decision: the strike gap of buildMainFigures, then who won on the cards", () => {
    const k = buildPastFightKey(
      past({
        method: "Decision - Unanimous",
        endRound: 3,
        endTime: "5:00",
        scheduledRounds: 3,
        winnerId: TOP,
        raw: raw(
          { sig_strikes_landed: 60, sig_strikes_attempted: 150, sig_str_head_landed: 30, sig_str_body_landed: 10, sig_str_leg_landed: 20 },
          { sig_strikes_landed: 98, sig_strikes_attempted: 190, sig_str_head_landed: 40, sig_str_body_landed: 18, sig_str_leg_landed: 40 },
          { scorecards: [{ judgeName: "A", redScore: 27, blueScore: 30 }, { judgeName: "B", redScore: 28, blueScore: 29 }, { judgeName: "C", redScore: 29, blueScore: 28 }] },
        ),
      }),
    )!;
    expect(text(k)).toBe("Topuria conectó 38 golpes más");
    expect(k.headline.parts.find((p) => p.text === "38")?.corner).toBe("blue");
    expect(k.headline.sub).toBe("Y ganó a los puntos: 2 tarjetas a 1");
    expect(k.figures[0]).toMatchObject({ key: "ssl", corner: "blue", value: "98" });
    expect(k.figures[0].label).toBe("Golpes significativos que conectó. Oliveira, 60.");
    // 40 of 98 at the head is not a dominant zone: no zone figure.
    expect(k.figures.some((f) => f.key === "zone")).toBe(false);
  });

  // Review of 8-dic-2026, finding 9: a card scored level is not a card for the
  // loser. 29-28, 29-28 and 28-28 read «2 tarjetas a 1» before.
  describe("a decision with a card scored level: the drawn card is counted apart", () => {
    const decision = (cards: [number, number][]) =>
      buildPastFightKey(
        past({
          method: "Decision - Majority",
          endRound: 3,
          endTime: "5:00",
          scheduledRounds: 3,
          winnerId: TOP,
          raw: raw(
            { sig_strikes_landed: 60, sig_strikes_attempted: 150, sig_str_head_landed: 30, sig_str_body_landed: 10, sig_str_leg_landed: 20 },
            { sig_strikes_landed: 98, sig_strikes_attempted: 190, sig_str_head_landed: 40, sig_str_body_landed: 18, sig_str_leg_landed: 40 },
            { scorecards: cards.map(([r, b], i) => ({ judgeName: `J${i}`, redScore: r, blueScore: b })) },
          ),
        }),
      )!;

    it("two for the winner and one level: «dos tarjetas a favor y una empatada»", () => {
      expect(decision([[28, 29], [28, 29], [28, 28]]).headline.sub).toBe("Y ganó a los puntos: dos tarjetas a favor y una empatada");
    });

    it("one for, one against, one level: each said", () => {
      expect(decision([[28, 29], [29, 28], [28, 28]]).headline.sub).toBe(
        "Y ganó a los puntos: una tarjeta a favor, una en contra y una empatada",
      );
    });

    it("without a level card the split keeps its words («2 tarjetas a 1»)", () => {
      expect(decision([[27, 30], [28, 29], [29, 28]]).headline.sub).toBe("Y ganó a los puntos: 2 tarjetas a 1");
    });
  });

  it("a decision lost by who landed more: «Pero ganó X a los puntos»", () => {
    const k = buildPastFightKey(
      past({
        method: "Decision - Split",
        endRound: 3,
        endTime: "5:00",
        winnerId: OLI,
        raw: raw(
          { sig_strikes_landed: 40, sig_strikes_attempted: 90, takedowns_landed: 4, takedowns_attempted: 6, control_time_seconds: 400 },
          { sig_strikes_landed: 70, sig_strikes_attempted: 150 },
        ),
      }),
    )!;
    expect(text(k)).toBe("Topuria conectó 30 golpes más, y perdió");
    expect(k.headline.sub).toBe("Oliveira ganó a los puntos");
    // buildMainFigures' lede: he won with the wrestling.
    expect(lede(k)).toContain("Oliveira ganó con la lucha: 4 derribos de 6");
    expect(k.figures.find((f) => f.key === "td")).toMatchObject({ corner: "red", value: "4", small: "de", tail: "6" });
  });

  it("no winner (a no contest): buildMainFigures' headline, and it says the result was overturned", () => {
    const k = buildPastFightKey(past({ winnerId: null, method: "Overturned" }))!;
    expect(text(k)).toBe("Topuria conectó 13 golpes más");
    expect(k.headline.sub).toBe("Y el resultado se anuló");
    expect(k.meta).toBe("Lo que pasó en el combate · acta oficial");
    expect(lede(k)).toBe("Oliveira buscó el derribo dos veces y no lo consiguió. El resultado se anuló después: no cuenta para ninguno.");
  });

  it("🪤 a draw (18659, Kareckaite-Gatto): says «empate», «Lo que pasó» and a lede", () => {
    const k = buildPastFightKey(
      past({
        redName: "Manon Kareckaite",
        blueName: "Gatto X",
        winnerId: null,
        method: "Decision - Split",
        endRound: 3,
        endTime: "5:00",
        scheduledRounds: 3,
        raw: raw(
          { sig_strikes_landed: 50, sig_strikes_attempted: 100, sig_str_head_landed: 38, sig_str_body_landed: 6, sig_str_leg_landed: 6, control_time_seconds: 250 },
          { sig_strikes_landed: 43, sig_strikes_attempted: 100, sig_str_head_landed: 20, control_time_seconds: 355 },
        ),
      }),
    )!;
    expect(k.meta).toBe("Lo que pasó en el combate · acta oficial");
    expect(k.headline.sub).toBe("Y acabó en empate");
    expect(lede(k)).toBe("Los jueces no dieron ganador.");
    // 🪤 Kareckaite controlled LESS (4:10 against 5:55): that is not her key figure.
    expect(k.figures.some((f) => f.key === "ctrl")).toBe(false);
  });

  it("a no contest (CNC): «Y acabó sin resultado»", () => {
    const k = buildPastFightKey(past({ winnerId: null, method: "CNC" }))!;
    expect(k.headline.sub).toBe("Y acabó sin resultado");
    expect(lede(k)).toMatch(/ El combate quedó sin resultado: no cuenta para ninguno\.$/u);
  });

  it("control: only when the leader held MORE (by half a minute), said as «suelo o valla»", () => {
    const k = buildPastFightKey(
      past({
        method: "Decision - Unanimous",
        endRound: 3,
        endTime: "5:00",
        scheduledRounds: 3,
        winnerId: OLI,
        raw: raw(
          { sig_strikes_landed: 60, sig_strikes_attempted: 150, sig_str_head_landed: 30, sig_str_body_landed: 10, sig_str_leg_landed: 20, control_time_seconds: 400 },
          { sig_strikes_landed: 40, sig_strikes_attempted: 150, control_time_seconds: 100 },
        ),
      }),
    )!;
    expect(k.figures.find((f) => f.key === "ctrl")).toMatchObject({
      corner: "red",
      value: "6:40",
      label: "De control (suelo o valla). Topuria, 1:40.",
    });
    const close = buildPastFightKey(
      past({
        method: "Decision - Unanimous",
        endRound: 3,
        endTime: "5:00",
        scheduledRounds: 3,
        winnerId: OLI,
        raw: raw(
          { sig_strikes_landed: 60, sig_strikes_attempted: 150, control_time_seconds: 120 },
          { sig_strikes_landed: 40, sig_strikes_attempted: 150, control_time_seconds: 100 },
        ),
      }),
    )!;
    expect(close.figures.some((f) => f.key === "ctrl")).toBe(false);
  });

  it("🪤 a women's KO (18658-like): «la tumbó», never «lo»", () => {
    const k = buildPastFightKey(past({ redName: "Julianna Peña", blueName: "Raquel Pennington", winnerId: OLI, weightClass: "Women's Bantamweight",
      raw: raw(
        { sig_strikes_landed: 21, sig_strikes_attempted: 29, knockdowns: 1, sig_str_head_landed: 17, sig_str_body_landed: 3, sig_str_leg_landed: 1 },
        { sig_strikes_landed: 8, sig_strikes_attempted: 20, takedowns_landed: 0, takedowns_attempted: 2, sig_str_head_landed: 5, sig_str_body_landed: 2, sig_str_leg_landed: 1 },
      ) }))!;
    expect(text(k)).toBe("Peña la tumbó en 2:27");
    expect(k.figures.find((f) => f.key === "td")?.label).toBe("Derribos: lo intentó dos veces y nunca la llevó al suelo.");
    expect(lede(k)).toContain(", la tumbó una vez");
    expect(lede(k)).not.toMatch(/\blo (tumbó|sometió|llevó)/u);
  });

  it("🪤 a women's submission (18260-like): «la sometió», and her takedowns «la llevó al suelo»", () => {
    const k = buildPastFightKey(past({ redName: "Kayla Harrison", blueName: "Julianna Peña", winnerId: OLI, method: "Submission", endRound: 2, endTime: "3:23", weightClass: "Women's Bantamweight",
      raw: raw({ sig_strikes_landed: 20, sig_strikes_attempted: 30, takedowns_landed: 3, takedowns_attempted: 4 }, { sig_strikes_landed: 5, sig_strikes_attempted: 20 }) }))!;
    expect(text(k)).toBe("Harrison la sometió en el 2.º asalto");
    expect(k.figures.find((f) => f.key === "td")?.label).toBe("Derribos: la llevó al suelo tres veces.");
  });

  it("🪤 a KO at 5:00 of the 1st (stopped at the bell: corner or doctor): never «lo tumbó en 5:00» nor «ni un asalto»", () => {
    const k = buildPastFightKey(past({ endTime: "5:00", scheduledRounds: 3 }))!;
    expect(text(k)).toBe("Topuria ganó al acabar el 1.er asalto");
    expect(k.headline.parts.find((p) => p.text === "1.er")?.corner).toBe("blue");
    expect(k.figures[0]).toMatchObject({ key: "time", value: "5:00" });
    expect(k.figures[0].label).toBe("Lo que tardó en ganar: un asalto entero de los tres que había.");
  });

  it("a KO at 5:00 of a later round: «ganó al acabar el 2.º asalto»", () => {
    const k = buildPastFightKey(past({ endRound: 2, endTime: "5:00", scheduledRounds: 3 }))!;
    expect(text(k)).toBe("Topuria ganó al acabar el 2.º asalto");
  });

  it("only the live sample (no official record yet): meta says so", () => {
    const sample = {
      [OLI]: { ssl: 8, ssa: 20, tdl: 0, tda: 2, kd: 0, ctrl: 0, hl: 5, bl: 2, ll: 1 },
      [TOP]: { ssl: 21, ssa: 29, tdl: 0, tda: 0, kd: 1, ctrl: 0, hl: 17, bl: 3, ll: 1 },
    };
    const k = buildPastFightKey(past({ raw: { official: [], sample, scorecards: [] } }));
    expect(k?.meta).toBe("Lo que decidió el combate · datos del directo");
  });

  it("no figures at all (an old fight without a record): no piece", () => {
    expect(buildPastFightKey(past({ raw: { official: [], sample: null, scorecards: [] } }))).toBeNull();
  });

  it("an unknown corner id (TBD): no piece", () => {
    expect(buildPastFightKey(past({ blueId: null }))).toBeNull();
  });
});

// ── The upcoming bout and /enfrentamiento: career figures ─────────────────

function career(o: Partial<CareerInput>): CareerInput {
  return {
    name: "X",
    wins: 10,
    winsByKo: null,
    winsBySubmission: null,
    fights: 10,
    sslPerFight: 30,
    kdPerFight: 0.2,
    tdPerFight: 0.5,
    ...o,
  };
}
const OLIVEIRA = career({ name: "Charles Oliveira", wins: 37, winsByKo: 10, winsBySubmission: 22, fights: 30, sslPerFight: 26, kdPerFight: 0.2, tdPerFight: 2.4 });
const LOPES = career({ name: "Diego Lopes", wins: 27, winsByKo: 9, winsBySubmission: 7, fights: 8, sslPerFight: 46, kdPerFight: 0.6, tdPerFight: 0.5 });

describe("styleOf", () => {
  it("the real Oliveira of 8-dic-2026 (25,8 strikes, 1,22 takedowns, 22 of 37 by submission) is «suelo»", () =>
    expect(styleOf(career({ wins: 37, winsByKo: 10, winsBySubmission: 22, fights: 37, sslPerFight: 25.8, kdPerFight: 0.22, tdPerFight: 1.22 }))).toBe("suelo"));
  it("Oliveira (22 submissions of 37, 2.4 takedowns a fight) is «suelo»", () => expect(styleOf(OLIVEIRA)).toBe("suelo"));
  it("Lopes (46 strikes a fight) is «intercambio»", () => expect(styleOf(LOPES)).toBe("intercambio"));
  it("an even fighter has no style", () =>
    expect(styleOf(career({ wins: 10, winsByKo: 3, winsBySubmission: 3, sslPerFight: 25, tdPerFight: 1 }))).toBeNull());
  it("a debutant without stats and without finishes has no style", () =>
    expect(styleOf(career({ fights: 0, sslPerFight: 0, kdPerFight: 0, tdPerFight: 0 }))).toBeNull());
});

describe("buildCareerFightKey · upcoming (the mock-up's fight)", () => {
  const k = buildCareerFightKey({ red: OLIVEIRA, blue: LOPES, mode: "upcoming" })!;
  it("headline: who seeks the ground, who the exchange, each in his colour", () => {
    expect(text(k)).toBe("Oliveira busca el suelo; Lopes, el intercambio");
    expect(k.headline.parts.find((p) => p.text === "suelo")?.corner).toBe("red");
    expect(k.headline.parts.find((p) => p.text === "intercambio")?.corner).toBe("blue");
    expect(k.headline.sub).toBe("El que imponga su terreno se lo lleva");
  });
  it("three figures: his submissions, the other's strikes and knockdowns; red first, the mock-up's order", () => {
    expect(k.figures.map((f) => [f.key, f.corner, f.value])).toEqual([
      ["sub", "red", "22"],
      ["ssl", "blue", "46"],
      ["kd", "blue", "0,6"],
    ]);
    expect(k.figures[0].label).toBe("Victorias por sumisión, de 37. Si la pelea va al suelo, está en casa.");
    expect(k.figures[1].label).toBe("Golpes que conecta por pelea. Oliveira, 26.");
    expect(k.figures[2].label).toBe("Veces que tumba al rival por pelea. Oliveira, 0,2: Lopes, el triple.");
  });
  it("lede: one sentence per fighter from his figures, bold as the mock-up", () => {
    expect(k.lede!.filter((p) => p.strong).map((p) => p.text)).toEqual(["22 de sus 37 victorias", "46 contra 26"]);
    expect(lede(k)).toBe(
      "Oliveira ha ganado por sumisión 22 de sus 37 victorias. Lopes es de pegar: conecta casi el doble de golpes por pelea (46 contra 26) y tumba al rival el triple de veces.",
    );
  });
  it("meta and no rematch line on the fight page", () => {
    expect(k.meta).toBe("Cómo pelea cada uno · sus peleas en la UFC");
    expect(k.rematch).toBeNull();
  });
});

describe("buildCareerFightKey · other pairs", () => {
  it("two strikers: «Los dos quieren el intercambio», and who lands more", () => {
    const k = buildCareerFightKey({
      red: LOPES,
      blue: career({ name: "Max Holloway", wins: 26, winsByKo: 12, winsBySubmission: 2, fights: 30, sslPerFight: 80, kdPerFight: 0.3, tdPerFight: 0.1 }),
      mode: "upcoming",
    })!;
    expect(text(k)).toBe("Los dos quieren el intercambio");
    expect(k.headline.sub).toBe("Holloway conecta casi el doble de golpes por pelea");
  });

  it("🪤 two grapplers: the second line is a whole sentence, not «Ortega, 8»", () => {
    const k = buildCareerFightKey({
      red: OLIVEIRA,
      blue: career({ name: "Brian Ortega", wins: 16, winsByKo: 2, winsBySubmission: 8, fights: 15, sslPerFight: 20, kdPerFight: 0.1, tdPerFight: 1.3 }),
      mode: "upcoming",
    })!;
    expect(text(k)).toBe("Los dos quieren el suelo");
    expect(k.headline.sub).toBe("Oliveira ha ganado 22 de 37 por sumisión; Ortega, 8 de 16");
  });

  it("🪤 two strikers with only their KOs: a whole sentence, not «Dos, 6»", () => {
    const d = { fights: 0, sslPerFight: 0, kdPerFight: 0, tdPerFight: 0, winsBySubmission: 0 };
    const k = buildCareerFightKey({
      red: career({ ...d, name: "A Uno", wins: 12, winsByKo: 9 }),
      blue: career({ ...d, name: "B Dos", wins: 10, winsByKo: 6 }),
      mode: "upcoming",
    })!;
    expect(text(k)).toBe("Los dos quieren el intercambio");
    expect(k.headline.sub).toBe("Uno ha ganado 9 de 12 por KO; Dos, 6 de 10");
  });

  it("no style contrast and nothing that stands out: no piece", () => {
    const even = career({ name: "A B", sslPerFight: 30, kdPerFight: 0.2, tdPerFight: 1 });
    expect(buildCareerFightKey({ red: even, blue: { ...even, name: "C D" }, mode: "upcoming" })).toBeNull();
  });

  it("two debutants without stats: no piece", () => {
    const d = career({ fights: 0, sslPerFight: 0, kdPerFight: 0, tdPerFight: 0, winsByKo: null, winsBySubmission: null });
    expect(buildCareerFightKey({ red: { ...d, name: "A B" }, blue: { ...d, name: "C D" }, mode: "upcoming" })).toBeNull();
  });

  it("one side without a style: headline from the strongest edge", () => {
    const k = buildCareerFightKey({
      red: career({ name: "A Uno", sslPerFight: 25, kdPerFight: 0.2, tdPerFight: 1 }),
      blue: LOPES,
      mode: "upcoming",
    })!;
    expect(text(k)).toBe("Lopes tumba al rival el triple de veces");
    expect(k.headline.sub).toBe("Uno, 0,2 veces por pelea");
  });
});

describe("buildRematchLine (/enfrentamiento: «Ya se vieron»)", () => {
  const red = { id: OLI, name: "Charles Oliveira" };
  const blue = { id: TOP, name: "Ilia Topuria" };
  const fight = (o: Partial<Parameters<typeof buildRematchLine>[0][number]>) => ({
    fightId: 9,
    eventName: "UFC 317",
    eventDate: "2025-06-28",
    winnerId: TOP,
    method: "KO/TKO",
    endRound: 1,
    endTime: "2:27",
    weightClass: "Lightweight",
    ...o,
  });

  it("one fight: «Ya se vieron: Topuria por KO en UFC 317», to that fight", () => {
    expect(buildRematchLine([fight({})], red, blue)).toEqual({ text: "Ya se vieron: Topuria por KO en UFC 317", fightId: 9 });
  });
  it("two fights: the count, and the last one (the list is newest first)", () => {
    const line = buildRematchLine(
      [fight({ fightId: 12, eventName: "UFC 320", winnerId: OLI, method: "Submission" }), fight({})],
      red,
      blue,
    );
    expect(line).toEqual({ text: "Ya se vieron 2 veces; la última, Oliveira por sumisión en UFC 320", fightId: 12 });
  });
  it("a numbered event is said by its number: «UFC 317: Topuria vs. Oliveira» → «UFC 317»", () => {
    expect(buildRematchLine([fight({ eventName: "UFC 317: Topuria vs. Oliveira" })], red, blue)?.text).toBe(
      "Ya se vieron: Topuria por KO en UFC 317",
    );
    expect(buildRematchLine([fight({ eventName: "UFC Fight Night: Emmett vs. Topuria" })], red, blue)?.text).toBe(
      "Ya se vieron: Topuria por KO en UFC Fight Night: Emmett vs. Topuria",
    );
  });
  it("a scheduled fight (no result) is not «ya se vieron»", () => {
    expect(buildRematchLine([fight({ winnerId: null, method: null })], red, blue)).toBeNull();
  });
  it("a draw: «sin ganador»", () => {
    expect(buildRematchLine([fight({ winnerId: null, method: "Decision - Split" })], red, blue)?.text).toBe(
      "Ya se vieron: sin ganador en UFC 317",
    );
  });
  it("matchup mode carries it into the key", () => {
    const k = buildCareerFightKey({ red: OLIVEIRA, blue: LOPES, mode: "matchup", direct: [fight({ fightId: 9 })], redId: OLI, blueId: TOP })!;
    expect(k.mode).toBe("matchup");
    expect(k.rematch?.fightId).toBe(9);
  });
});
