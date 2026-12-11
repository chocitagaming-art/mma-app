import { describe, expect, it } from "vitest";

import {
  buildAverageRows,
  buildFightStatRows,
  buildRadarRows,
  buildTapeRows,
  lastFightValue,
  mirrorBars,
  skillRadarNotice,
  type TapeSide,
} from "@/lib/tale-tape";

// s22, tanda 4 («cara-a-cara-unico»): ONE tale of the tape for the three
// face-offs (ficha, pelea, enfrentamiento). Until 28-nov there were two row
// builders (tale-of-the-tape.tsx for /fights and matchup/tale-of-tape.tsx for
// /enfrentamiento) that disagreed on which rows exist: /enfrentamiento had no
// age, weight or leg reach. These tests pin the single builder.

const REF = new Date("2026-11-28T12:00:00Z");

function side(over: Partial<TapeSide> = {}): TapeSide {
  return {
    wins: 10,
    losses: 2,
    draws: 0,
    heightCm: 180,
    reachCm: 185,
    stance: "Orthodox",
    weightGrams: 70300,
    legReachCm: null,
    birthDate: "1996-05-01",
    lastFight: null,
    ...over,
  };
}

describe("buildTapeRows: the one tale of the tape", () => {
  it("pelea: récord, última pelea, altura, peso, alcance, pierna, edad y guardia, in that order", () => {
    const rows = buildTapeRows(
      side({ legReachCm: 104, lastFight: { fightId: 1, eventName: null, eventDate: null, result: "win", method: "KO/TKO" } }),
      side({ wins: 12, heightCm: 183, reachCm: 180, stance: "Southpaw", birthDate: "2000-01-10" }),
      { lastFight: true, ref: REF },
    );
    expect(rows.map((r) => r.label)).toEqual([
      "Récord",
      "Última pelea",
      "Altura",
      "Peso",
      "Alcance",
      "Pierna",
      "Edad",
      "Guardia",
    ]);
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r]));
    expect(byLabel["Récord"]).toMatchObject({ red: "10-2-0", blue: "12-2-0", adv: "blue" });
    expect(byLabel["Altura"]).toMatchObject({ red: "180 cm", blue: "183 cm", adv: "blue" });
    expect(byLabel["Alcance"]).toMatchObject({ red: "185 cm", blue: "180 cm", adv: "red" });
    expect(byLabel["Pierna"]).toMatchObject({ red: "104 cm", blue: "—", adv: null });
    expect(byLabel["Edad"]).toMatchObject({ red: "30", blue: "26", adv: null });
    expect(byLabel["Guardia"]).toMatchObject({ red: "Ortodoxa", blue: "Zurda", adv: null });
    // 29-nov: «70,3 kg», with a decimal comma (the mock-up's «93,0 kg»); it was «70.3 kg».
    expect(byLabel["Peso"]).toMatchObject({ red: "70,3 kg", adv: null });
  });

  it("a stance the source leaves as «--» is «—», like every other missing value", () => {
    // 29-nov: /fights/14232 drew Miranda's stance as «--» (UFCStats' blank),
    // next to rows that say «—».
    for (const blank of ["--", "-", " -- ", ""]) {
      const rows = buildTapeRows(side({ stance: blank }), side({ stance: null }), { ref: REF });
      expect(rows.find((r) => r.label === "Guardia")).toMatchObject({ red: "—", blue: "—" });
    }
  });

  it("última pelea keeps its colour per side (win / loss / no contest) and «—» without data", () => {
    const rows = buildTapeRows(
      side({ lastFight: { fightId: 1, eventName: null, eventDate: null, result: "loss", method: null } }),
      side({ lastFight: null }),
      { lastFight: true, ref: REF },
    );
    const last = rows.find((r) => r.label === "Última pelea");
    expect(last).toMatchObject({ red: "Derrota", redTone: "loss", blue: "—", blueTone: null, text: true });
  });

  it("enfrentamiento: no «Última pelea» row unless asked, and rows with no data on either side are left out", () => {
    const rows = buildTapeRows(
      side({ weightGrams: null, birthDate: null }),
      side({ weightGrams: null, birthDate: null }),
      { ref: REF },
    );
    expect(rows.map((r) => r.label)).toEqual(["Récord", "Altura", "Alcance", "Guardia"]);
  });

  it("a tie is nobody's advantage", () => {
    const rows = buildTapeRows(side(), side(), { ref: REF });
    expect(rows.every((r) => r.adv === null)).toBe(true);
  });

  // d-7 «A + C» (T2): the fighter page draws a small bar under each measure of
  // the tape (red filled against blue hatched). The bars need the numbers, not
  // the formatted words: each measured row carries them as redN / blueN.
  it("the measured rows carry their numbers (altura, peso, alcance, pierna, edad); the rest carry none", () => {
    const rows = buildTapeRows(
      side({ heightCm: 178, weightGrams: 70300, reachCm: 188, legReachCm: 104, birthDate: "1989-10-17" }),
      side({ heightCm: 180, weightGrams: 65800, reachCm: 183, legReachCm: null, birthDate: "1995-01-12" }),
      { lastFight: true, ref: REF },
    );
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(byKey.height).toMatchObject({ redN: 178, blueN: 180 });
    expect(byKey.weight).toMatchObject({ redN: 70300, blueN: 65800 });
    expect(byKey.reach).toMatchObject({ redN: 188, blueN: 183 });
    // A missing side is null, never 0: no bar is invented for it.
    expect(byKey.leg).toMatchObject({ redN: 104, blueN: null });
    expect(byKey.age).toMatchObject({ redN: 37, blueN: 31 });
    for (const key of ["record", "last", "stance"]) {
      expect(byKey[key].redN, key).toBeUndefined();
      expect(byKey[key].blueN, key).toBeUndefined();
    }
  });
});

describe("lastFightValue (kept from tale-of-the-tape.tsx)", () => {
  it("names each result in Spanish and gives it its tone", () => {
    const base = { fightId: null, eventName: null, eventDate: null, method: null };
    expect(lastFightValue({ ...base, result: "win" })).toEqual({ text: "Victoria", tone: "win" });
    expect(lastFightValue({ ...base, result: "loss" })).toEqual({ text: "Derrota", tone: "loss" });
    expect(lastFightValue({ ...base, result: "draw" })).toEqual({ text: "Empate", tone: "draw" });
    // A no contest is not a draw: the same words as the record table.
    expect(lastFightValue({ ...base, result: "nc" })).toEqual({ text: "Sin resultado", tone: "nc" });
    expect(lastFightValue(null)).toEqual({ text: "—", tone: null });
  });
});

describe("mirrorBars: who takes each figure", () => {
  it("the leader fills its bar; the other is drawn in proportion", () => {
    expect(mirrorBars(23, 48)).toEqual({ adv: "blue", red: 23 / 48, blue: 1 });
  });
  it("equal and above zero: both lead", () => {
    expect(mirrorBars(0.51, 0.51)).toEqual({ adv: "both", red: 1, blue: 1 });
  });
  it("zero against zero, or a missing side: nobody leads and no bar is invented", () => {
    expect(mirrorBars(0, 0)).toEqual({ adv: null, red: 0, blue: 0 });
    expect(mirrorBars(null, 3)).toEqual({ adv: null, red: 0, blue: 0 });
  });
});

describe("mirror tables built from the same rows everywhere", () => {
  it("fight stats: significant strikes «de N», accuracy, knockdowns, takedowns, submissions, control", () => {
    const stats = {
      fighterId: 1,
      sigStrikesLanded: 23,
      sigStrikesAttempted: 45,
      sigStrikeAccuracy: 0.51,
      takedownsLanded: 1,
      takedownsAttempted: 3,
      takedownAccuracy: 0.33,
      submissionAttempts: 0,
      controlTimeSeconds: null,
      knockdowns: 0,
    };
    const rows = buildFightStatRows(stats, { ...stats, fighterId: 2, sigStrikesLanded: 48, sigStrikesAttempted: 94 });
    expect(rows.map((r) => r.label)).toEqual([
      "Golpes significativos",
      "Precisión de golpeo",
      "Knockdowns",
      "Derribos",
      "Intentos de sumisión",
      "Tiempo de control",
    ]);
    expect(rows[0]).toMatchObject({ red: "23", redSub: "de 45", blue: "48", blueSub: "de 94" });
    // Control with no record is «—», never 0:00 (152 fights of 1995-1999).
    expect(rows[5]).toMatchObject({ red: "—", blue: "—", redNum: null, blueNum: null });
  });

  // Until 29-nov this measured «69.1» (toFixed's point): on the same page the
  // tape already said «83,9 kg». Now it measures the Spanish comma, like the tape.
  it("averages per fight for /enfrentamiento, with one decimal and a Spanish comma", () => {
    const agg = {
      sigStrikesLandedPerFight: 69.12,
      sigStrikeAccuracy: 0.48,
      knockdownsPerFight: 0.7,
      takedownsLandedPerFight: 0.1,
      takedownAccuracy: 0.09,
      submissionAttemptsPerFight: 0.2,
      controlTimePerFightSeconds: 32.4,
      totalFightStats: 12,
    };
    const rows = buildAverageRows(agg, { ...agg, controlTimePerFightSeconds: null });
    expect(rows.map((r) => r.label)).toEqual([
      "Golpes sig.",
      "Precisión de golpeo",
      "Knockdowns",
      "Derribos",
      "Precisión de derribo",
      "Intentos de sumisión",
      "Tiempo de control",
    ]);
    expect(rows[0].red).toBe("69,1");
    expect(rows[2].red).toBe("0,7");
    expect(rows[3].red).toBe("0,1");
    expect(rows[6]).toMatchObject({ red: "0:32", blue: "—", blueNum: null });
  });

  it("radar axes: one row per axis, «—» for a side without data", () => {
    const axes = { striking: 84, grappling: 40, defense: 72, experience: 90, cardio: 61 };
    const rows = buildRadarRows({ red: axes, blue: null, divisionLabel: "Peso medio" });
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ label: "Golpeo", red: "84", blue: "—", blueNum: null });
  });
});

describe("skillRadarNotice (kept from tale-of-the-tape.tsx)", () => {
  const radar = { red: null, blue: null, divisionLabel: null };
  it("two debutants are said once, not twice", () => {
    expect(skillRadarNotice(radar, { id: 1, name: "A" }, { id: 2, name: "B" })).toBe(
      "Ninguno de los dos tiene datos suficientes (menos de 3 peleas UFC con estadísticas registradas).",
    );
  });
  it("a TBD corner is not a debutant", () => {
    expect(skillRadarNotice(radar, { id: null, name: "Por anunciar" }, { id: null, name: "Por anunciar" })).toBe(
      "Rivales por confirmar.",
    );
    expect(
      skillRadarNotice({ ...radar, red: { striking: 1, grappling: 1, defense: 1, experience: 1, cardio: 1 } }, { id: 1, name: "A" }, { id: null, name: "?" }),
    ).toBe("Esquina azul: rival por confirmar.");
  });
  it("one side without data names that fighter", () => {
    expect(
      skillRadarNotice({ ...radar, blue: { striking: 1, grappling: 1, defense: 1, experience: 1, cardio: 1 } }, { id: 1, name: "Kropschot" }, { id: 2, name: "B" }),
    ).toBe("Kropschot: sin datos suficientes (menos de 3 peleas UFC con estadísticas registradas).");
  });
});
