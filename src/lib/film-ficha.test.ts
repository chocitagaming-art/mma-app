import { describe, expect, it } from "vitest";

import {
  buildFightTimeline,
  mapFightTimelineSample,
  type FightTimelineSample,
} from "@/lib/fight-timeline";
import {
  fichaFilmClock,
  fichaFilmCorrected,
  fichaFilmDomain,
  fichaFilmEndSeconds,
  fichaFilmLabel,
  fichaFilmMarks,
  fichaFilmNote,
  fichaFilmActaMismatch,
  fichaFilmRoundStrikes,
  fichaFilmRounds,
  fichaFilmTotals,
} from "@/lib/film-ficha";
import { FILM_21254 } from "@/lib/__fixtures__/film-21254";
import { filmClock, filmClockLeft, filmMarks, filmRoundStrikes, filmTotals, type FilmCornerTotals, type FilmMark } from "@/lib/film-marks";

// d-14 (d14-3): what «La película» of /fights/[id] corrects for a FINISHED
// fight, without touching filmMarks/filmTotals (which /en-vivo uses as is).

const RED = 301;
const BLUE = 302;

type Side = { ssl?: number; kd?: number; tdl?: number; sub?: number; ctrl?: number };

function sample(
  period: number,
  clock: string,
  red: Side,
  blue: Side = {},
  state: "in" | "post" = "in",
): FightTimelineSample {
  const mapped = mapFightTimelineSample({
    state,
    status_name: state === "post" ? "STATUS_FINAL" : `STATUS_IN_PROGRESS_${period}`,
    period,
    display_clock: clock,
    stats: { [RED]: { ssl: 0, ...red }, [BLUE]: { ssl: 0, ...blue } },
    sampled_at: "2026-11-29 22:00:00+00",
  });
  if (!mapped) throw new Error("bad fixture");
  return mapped;
}

function totals(red: Partial<FilmCornerTotals>, blue: Partial<FilmCornerTotals> = {}) {
  const zero: FilmCornerTotals = { ssl: 0, td: 0, sub: 0, kd: 0, ctrl: 0 };
  return { red: { ...zero, ...red }, blue: { ...zero, ...blue } };
}

describe("fichaFilmMarks", () => {
  it("tope: esquina con 2 deltas de derribo y tdTotal 1 → 1 marca (la retirada no sale)", () => {
    // ESPN credits a second takedown in R3 and withdraws it at the close (the
    // 'post' sample): the live sum keeps 2, the final figure says 1.
    const samples = [
      sample(1, "4:30", { ssl: 3 }, { ssl: 2 }),
      sample(1, "3:00", { ssl: 6, tdl: 1 }, { ssl: 4 }),
      sample(3, "2:00", { ssl: 20, tdl: 2 }, { ssl: 15 }),
      sample(3, "0:00", { ssl: 22, tdl: 1 }, { ssl: 16 }, "post"),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    const live = filmMarks(timeline).filter((m) => m.corner === "red" && m.kind === "td");
    expect(live).toHaveLength(2); // the live film still draws both
    const t = filmTotals(samples, RED, BLUE, timeline);
    expect(t.red.td).toBe(1);

    const ficha = fichaFilmMarks(filmMarks(timeline), t).filter((m) => m.corner === "red" && m.kind === "td");
    expect(ficha).toHaveLength(1);
    // the FIRST one stays: a correction always withdraws the last credited
    expect(ficha[0]).toMatchObject({ clock: "R1 2:00", count: 1 });
  });

  it("tope parcial: una marca ×2 con presupuesto 1 se queda en ×1, con su id", () => {
    const mark: FilmMark = {
      id: "blue-td-3", corner: "blue", kind: "td", count: 2,
      seconds: 100, value: 7, clock: "R1 1:40", side: "down", level: 1,
    };
    expect(fichaFilmMarks([mark], totals({}, { td: 1 }))).toEqual([{ ...mark, count: 1 }]);
  });

  it("tope de sumisiones: intentos de más sobre el total final no salen", () => {
    const marks: FilmMark[] = [
      { id: "red-sub-1", corner: "red", kind: "sub", count: 1, seconds: 60, value: 4, clock: "R1 1:00", side: "up", level: 1 },
      { id: "red-sub-4", corner: "red", kind: "sub", count: 1, seconds: 400, value: 9, clock: "R2 1:40", side: "up", level: 1 },
    ];
    expect(fichaFilmMarks(marks, totals({ sub: 1 })).map((m) => m.id)).toEqual(["red-sub-1"]);
  });

  it("al quitar un derribo, el candado de la misma muestra baja al primer escalón", () => {
    const marks: FilmMark[] = [
      { id: "red-kd-2", corner: "red", kind: "kd", count: 1, seconds: 80, value: 5, clock: "R1 1:20", side: "up", level: 0 },
      { id: "red-td-2", corner: "red", kind: "td", count: 1, seconds: 80, value: 5, clock: "R1 1:20", side: "up", level: 1 },
      { id: "red-sub-2", corner: "red", kind: "sub", count: 1, seconds: 80, value: 5, clock: "R1 1:20", side: "up", level: 2 },
    ];
    const out = fichaFilmMarks(marks, totals({ td: 0, sub: 1, kd: 1 }));
    expect(out.map((m) => [m.id, m.level])).toEqual([
      ["red-kd-2", 0],
      ["red-sub-2", 1],
    ]);
  });

  it("sin exceso: marcas ≤ totales → la misma lista, con los mismos ids", () => {
    const samples = [
      sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
      sample(1, "4:10", { ssl: 5, tdl: 1 }, { ssl: 3 }),
      sample(1, "3:20", { ssl: 9, tdl: 1, sub: 1 }, { ssl: 4 }),
      sample(1, "2:10", { ssl: 12, tdl: 3, sub: 1 }, { ssl: 9, kd: 1 }),
      sample(2, "4:30", { ssl: 15, tdl: 3, sub: 1 }, { ssl: 14, kd: 1, tdl: 1 }),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    const marks = filmMarks(timeline);
    const t = fichaFilmTotals(samples, RED, BLUE, timeline);
    const out = fichaFilmMarks(marks, t);
    expect(out).toEqual(marks);
    expect(out.map((m) => m.id)).toEqual(marks.map((m) => m.id));
  });

  it("solo quita, nunca inventa: un total mayor que las marcas no añade ninguna", () => {
    const mark: FilmMark = {
      id: "red-td-1", corner: "red", kind: "td", count: 1,
      seconds: 30, value: 2, clock: "R1 0:30", side: "up", level: 1,
    };
    expect(fichaFilmMarks([mark], totals({ td: 5 }))).toEqual([mark]);
  });
});

describe("fichaFilmTotals", () => {
  it("las sumisiones son la ÚLTIMA cifra de ESPN, no el máximo del directo", () => {
    const samples = [
      sample(1, "4:30", { ssl: 3 }, { ssl: 2 }),
      sample(1, "3:00", { ssl: 6, sub: 1 }, { ssl: 4 }),
      sample(2, "3:00", { ssl: 12, sub: 2 }, { ssl: 9 }),
      sample(2, "0:00", { ssl: 13, sub: 1 }, { ssl: 9 }, "post"),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    expect(filmTotals(samples, RED, BLUE, timeline).red.sub).toBe(2); // live, untouched
    const t = fichaFilmTotals(samples, RED, BLUE, timeline);
    expect(t.red.sub).toBe(1);
    expect(fichaFilmMarks(filmMarks(timeline), t).filter((m) => m.kind === "sub")).toHaveLength(1);
  });

  // 18724 (Topuria vs. Luna): the film said «Caída: 1 de Topuria» beside a table with KD 0.
  it("caídas: la que ESPN retira (1 → 0) no sale ni en la cifra ni en la gráfica; la buena se queda", () => {
    const samples = [
      sample(1, "4:30", { ssl: 3, kd: 0 }, { ssl: 2, kd: 0 }),
      sample(1, "3:00", { ssl: 6, kd: 1 }, { ssl: 4, kd: 1 }),
      sample(1, "2:00", { ssl: 8, kd: 0 }, { ssl: 5, kd: 1 }),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    const t = fichaFilmTotals(samples, RED, BLUE, timeline);
    expect([t.red.kd, t.blue.kd]).toEqual([0, 1]);
    const downs = fichaFilmMarks(filmMarks(timeline), t).filter((m) => m.kind === "kd");
    expect(downs.map((m) => m.corner)).toEqual(["blue"]);
  });

  it("caídas: 1 → 0 → 1 (corrección de ida y vuelta) es una sola, donde cayó", () => {
    const samples = [
      sample(1, "4:00", { ssl: 3, kd: 1 }, { ssl: 2 }),
      sample(1, "3:00", { ssl: 6, kd: 0 }, { ssl: 4 }),
      sample(1, "2:00", { ssl: 8, kd: 1 }, { ssl: 5 }),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    const t = fichaFilmTotals(samples, RED, BLUE, timeline);
    expect(t.red.kd).toBe(1);
    expect(fichaFilmMarks(filmMarks(timeline), t).filter((m) => m.kind === "kd").map((m) => m.clock)).toEqual(["R1 1:00"]);
  });

  // Codex (3-dic): buildCornerSeries skips a sample without `ssl`, so tdTotal missed the closing correction.
  it("derribos: la última muestra trae tdl y NO ssl (1 → 2 → 1) → 1 derribo y una sola marca", () => {
    const samples = [
      sample(1, "4:30", { ssl: 4 }, { ssl: 2 }),
      sample(1, "3:00", { ssl: 6, tdl: 1 }, { ssl: 4 }),
      sample(3, "2:00", { ssl: 8, tdl: 2 }, { ssl: 6 }),
      sample(3, "0:00", { ssl: undefined, tdl: 1 }, { ssl: 7 }, "post"),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    expect(samples[3].byFighter[String(RED)].ssl ?? null).toBeNull(); // the fixture really lacks ssl
    expect(filmTotals(samples, RED, BLUE, timeline).red.td).toBe(2); // the live total, untouched
    const t = fichaFilmTotals(samples, RED, BLUE, timeline);
    expect(t.red.td).toBe(1);
    const tds = fichaFilmMarks(filmMarks(timeline), t).filter((m) => m.corner === "red" && m.kind === "td");
    expect(tds).toHaveLength(1);
    expect(fichaFilmLabel({ red: "A", blue: "B" }, t, { round: 3, clock: "5:00" })).toContain("A 8 golpes, 1 derribo");
  });

  // [b-descanso] 7-dic: the ficha's live film shares filmClockOn, so its break says «Descanso» too.
  it("b-descanso: en directo y en el descanso, «R2 Descanso», y la etiqueta dice «en el descanso»", () => {
    const clock = fichaFilmClock(600, null, null, { period: 2, displayClock: "-", statusName: "STATUS_END_OF_ROUND" });
    expect(clock).toMatchObject({ round: 2, clock: "Descanso", left: false, official: false });
    const t = { red: { ssl: 8, td: 0, sub: 0, kd: 0, ctrl: 0 }, blue: { ssl: 6, td: 0, sub: 0, kd: 0, ctrl: 0 } };
    const label = fichaFilmLabel({ red: "A", blue: "B" }, t, clock);
    expect(label).toContain("hasta la última muestra, en el asalto 2, en el descanso. ");
    expect(label).not.toContain("Descanso");
  });

  it("revisión 7-dic: con los asaltos programados, «End R3» de 3 con «-» (los jueces) NO es «R3 Descanso»", () => {
    const clock = fichaFilmClock(900, null, null, { period: 3, displayClock: "-", statusName: "STATUS_END_OF_ROUND" }, 3);
    expect(clock).toMatchObject({ round: 3, clock: "—", left: false, official: false });
    const t = { red: { ssl: 8, td: 0, sub: 0, kd: 0, ctrl: 0 }, blue: { ssl: 6, td: 0, sub: 0, kd: 0, ctrl: 0 } };
    const label = fichaFilmLabel({ red: "A", blue: "B" }, t, clock);
    expect(label).toContain("en el asalto 3. ");
    expect(label).not.toContain("descanso");
  });

  it("derribos: el tope nunca sube (tdl final mayor que el de las marcas → se queda lo de las marcas)", () => {
    const samples = [
      sample(1, "4:30", { ssl: 4 }, { ssl: 2 }),
      sample(1, "3:00", { ssl: 6, tdl: 1 }, { ssl: 4 }),
      sample(1, "2:00", { ssl: undefined, tdl: 3 }, { ssl: 5 }),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    expect(fichaFilmTotals(samples, RED, BLUE, timeline).red.td).toBe(1);
  });

  it("nunca sube por encima de lo que pintan las marcas", () => {
    const samples = [
      sample(1, "4:30", { ssl: 3 }, { ssl: 2 }),
      sample(1, "3:00", { ssl: 6, sub: 1 }, { ssl: 4 }),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    const t = fichaFilmTotals(samples, RED, BLUE, timeline);
    expect(t.red.sub).toBe(1);
    expect(t.blue.sub).toBe(0);
    expect(t.red.ssl).toBe(6);
  });
});

describe("fichaFilmLabel", () => {
  it("aria sin control: no contiene «control» ni m:ss; contiene «golpes», «derribo», «intento de sumisión» y «caída»", () => {
    const label = fichaFilmLabel(
      { red: "Stirling", blue: "Prochazka" },
      totals({ ssl: 48, td: 1, sub: 1, kd: 1, ctrl: 125 }, { ssl: 23, td: 0, sub: 0, kd: 0, ctrl: 61 }),
      { round: 3, clock: "4:34" },
    );
    expect(label).not.toMatch(/control/i);
    // no grip time in words: neither 2:05 (red) nor 1:01 (blue)
    expect(label).not.toContain("2:05");
    expect(label).not.toContain("1:01");
    expect(label).not.toMatch(/\d+:\d\d de /);
    for (const word of ["golpes", "derribo", "intento de sumisión", "caída"]) expect(label).toContain(word);
    expect(label).toContain("Stirling 48 golpes");
    expect(label).toContain("Prochazka 23 golpes");
    // the clock it ends at is said once, as the round and its time
    expect(label).toContain("asalto 3, 4:34");
    expect(label).toContain("final del combate");
  });

  // Codex (3-dic): a corner with no samples showed «—» on the scoreboard but «0 golpes…» in the aria.
  it("esquina sin muestras de ESPN: «Azul: sin datos de ESPN», nunca un 0 inventado", () => {
    const samples = [
      sample(1, "4:00", { ssl: 3 }),
      sample(1, "3:00", { ssl: 6 }),
      sample(1, "2:00", { ssl: 9 }),
    ].map((s) => ({ ...s, byFighter: { [String(RED)]: s.byFighter[String(RED)] } }));
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    expect(timeline.blue.final).toBeNull();
    const label = fichaFilmLabel(
      { red: "Rojo", blue: "Azul" },
      fichaFilmTotals(samples, RED, BLUE, timeline),
      fichaFilmClock(timeline.totalSeconds, 1, "3:00"),
      { red: timeline.red.final != null, blue: timeline.blue.final != null },
    );
    expect(label).toContain("Rojo 9 golpes");
    expect(label).toContain("Azul: sin datos de ESPN.");
    expect(label).not.toMatch(/Azul 0/);
  });

  it("combate en curso (sin acta): no dice «final del combate», sino la última muestra", () => {
    const label = fichaFilmLabel(
      { red: "Stirling", blue: "Prochazka" },
      totals({ ssl: 30 }, { ssl: 12 }),
      { round: 2, clock: "3:10", official: false },
    );
    expect(label).not.toMatch(/final del combate/i);
    expect(label).toContain("última muestra");
    expect(label).toContain("asalto 2, 3:10");
  });
});

describe("fichaFilmEndSeconds", () => {
  it("KO en el R1 a los 0:45 → 45", () => {
    expect(fichaFilmEndSeconds(1, "0:45")).toBe(45);
  });
  it("decisión: R3 5:00 → 900", () => {
    expect(fichaFilmEndSeconds(3, "5:00")).toBe(900);
  });
  it("acta vacía → null", () => {
    expect(fichaFilmEndSeconds(null, null)).toBeNull();
    expect(fichaFilmEndSeconds(3, null)).toBeNull();
    expect(fichaFilmEndSeconds(null, "4:34")).toBeNull();
    expect(fichaFilmEndSeconds(3, "")).toBeNull();
    expect(fichaFilmEndSeconds(3, "--")).toBeNull();
  });
});

describe("fichaFilmDomain", () => {
  it("con acta: el final oficial, no lo programado", () => {
    // KO in R1 of a five-rounder: the axis ends at 45 s, no hatched remainder
    expect(fichaFilmDomain(40, 1, "0:45")).toBe(45);
  });
  it("sin acta: el último segundo con muestra", () => {
    expect(fichaFilmDomain(250, null, null)).toBe(250);
  });
  it("nunca menor que el último segundo con muestra", () => {
    expect(fichaFilmDomain(700, 2, "1:00")).toBe(700);
  });
});

describe("fichaFilmRounds", () => {
  it("solo los asaltos disputados; el corte pertenece al asalto que termina", () => {
    expect(fichaFilmRounds(45)).toBe(1);
    expect(fichaFilmRounds(300)).toBe(1);
    expect(fichaFilmRounds(301)).toBe(2);
    expect(fichaFilmRounds(900)).toBe(3);
    expect(fichaFilmRounds(0)).toBe(1);
  });

  // Codex (3-dic): the duration alone miscounts at the edges.
  it("con acta manda el asalto oficial: R2 0:00 (300 s) → 2; R1 6:28 (388 s) → 1; R1 5:00 → 1", () => {
    expect(fichaFilmRounds(fichaFilmDomain(300, 2, "0:00"), 2, "0:00")).toBe(2);
    expect(fichaFilmRounds(fichaFilmDomain(380, 1, "6:28"), 1, "6:28")).toBe(1);
    expect(fichaFilmRounds(fichaFilmDomain(300, 1, "5:00"), 1, "5:00")).toBe(1);
    expect(fichaFilmRounds(874, 3, "4:34")).toBe(3);
  });

  // Codex (3-dic): endRound 3 with no endTime gave an R3 plate on the edge of an
  // axis ending in R2, while the clock (fichaFilmClock) already said «sin acta».
  it("acta incompleta (asalto sin hora, o hora no válida) → las del dominio, como el reloj", () => {
    const now = 300 + 120; // samples up to R2 2:00
    const domain = fichaFilmDomain(now, 3, null);
    expect(domain).toBe(now);
    expect(fichaFilmClock(now, 3, null).official).toBe(false);
    expect(fichaFilmRounds(domain, 3, null)).toBe(2);
    expect(fichaFilmRounds(domain, 3)).toBe(2);
    expect(fichaFilmRounds(domain, 3, "")).toBe(2);
  });

  it("un asalto de acta no válido (0, negativo, decimal, > 12) → el del dominio", () => {
    for (const bad of [0, -1, 2.5, 13, Number.NaN]) expect(fichaFilmRounds(601, bad, "0:01")).toBe(3);
    expect(fichaFilmRounds(601, null)).toBe(3);
  });
});

describe("fichaFilmClock", () => {
  it("reloj oficial: endRound 3, endTime '4:34', muestras hasta 4:10 → {3,'4:34'}", () => {
    const now = 2 * 300 + 250; // R3 4:10
    expect(fichaFilmClock(now, 3, "4:34")).toMatchObject({ round: 3, clock: "4:34", official: true });
  });
  it("reloj sin acta: endRound null → filmClock(now)", () => {
    expect(fichaFilmClock(850, null, "4:34")).toEqual({ ...filmClock(850), official: false, left: false });
    expect(fichaFilmClock(850, 3, null)).toEqual({ ...filmClock(850), official: false, left: false });
  });
  it("[reloj] sin acta y en curso: lo que QUEDA (filmClockLeft), como /en-vivo y la tele", () => {
    // the ongoing fight passes ESPN's last sample (its period and display_clock)
    const on = { period: 3, displayClock: "1:48" };
    expect(fichaFilmClock(792, null, null, on)).toEqual({ ...filmClockLeft(792), official: false, left: true });
    expect(fichaFilmClock(792, null, null, on)).toMatchObject({ round: 3, clock: "1:48" });
    // a record always wins: the official end, time played
    expect(fichaFilmClock(792, 3, "4:34", on)).toMatchObject({ round: 3, clock: "4:34", official: true, left: false });
    const zero = { ssl: 0, td: 0, sub: 0, kd: 0, ctrl: 0 };
    expect(fichaFilmLabel({ red: "A", blue: "B" }, { red: zero, blue: zero }, fichaFilmClock(792, null, null, on))).toMatch(
      /hasta la última muestra, en el asalto 3, quedan 1:48\./,
    );
  });
  it("[reloj] sin acta, en curso y en el descanso (ESPN «-»): «R2 —», sin «quedan», como el marcador", () => {
    const rest = fichaFilmClock(600, null, null, { period: 2, displayClock: "-" });
    expect(rest).toMatchObject({ round: 2, clock: "—", official: false, left: false });
    const zero = { ssl: 0, td: 0, sub: 0, kd: 0, ctrl: 0 };
    const label = fichaFilmLabel({ red: "A", blue: "B" }, { red: zero, blue: zero }, rest);
    expect(label).toMatch(/hasta la última muestra, en el asalto 2\. /);
    expect(label).not.toContain("—");
  });
  it("el acta se normaliza a m:ss y trae su etiqueta", () => {
    expect(fichaFilmClock(30, 1, " 0:45 ")).toEqual({ round: 1, clock: "0:45", label: "R1 0:45", official: true, left: false });
  });
});

describe("fichaFilmCorrected", () => {
  it("14232: la azul cae al cerrar (65 → 46) → «cierre»", () => {
    const samples = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 20 }),
      sample(3, "1:00", { ssl: 40 }, { ssl: 65 }),
      sample(3, "0:00", { ssl: 48 }, { ssl: 46 }, "post"),
    ];
    expect(fichaFilmCorrected(buildFightTimeline(samples, RED, BLUE)!)).toBe("cierre");
  });
  it("sin bajadas → null", () => {
    const samples = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 20 }),
      sample(1, "2:00", { ssl: 14 }, { ssl: 25 }),
    ];
    expect(fichaFilmCorrected(buildFightTimeline(samples, RED, BLUE)!)).toBeNull();
  });
  // Codex (3-dic): with 10 → 7 → 9 the last stretch goes UP; «baja en el último tramo» would be false.
  it("10 → 7 → 9: baja antes del final y el último tramo sube → «durante», no «cierre»", () => {
    const samples = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 5 }),
      sample(1, "3:00", { ssl: 7 }, { ssl: 6 }),
      sample(1, "2:00", { ssl: 9 }, { ssl: 8 }),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    expect(timeline.red.points.map((p) => p.value)).toEqual([10, 7, 9]);
    expect(fichaFilmCorrected(timeline)).toBe("durante");
  });
  // Codex (3-dic): in 18726 both lines drop at the close; the note said «una línea».
  it("18726: las dos bajan al cerrar (roja 35 → 29, azul 42 → 13) → «cierre-dos»", () => {
    const samples = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 12 }),
      sample(3, "0:25", { ssl: 35 }, { ssl: 42 }),
      sample(3, "4:34", { ssl: 29 }, { ssl: 13 }, "post"),
    ];
    const timeline = buildFightTimeline(samples, RED, BLUE)!;
    expect(timeline.red.points.slice(-2).map((p) => p.value)).toEqual([35, 29]);
    expect(timeline.blue.points.slice(-2).map((p) => p.value)).toEqual([42, 13]);
    expect(fichaFilmCorrected(timeline)).toBe("cierre-dos");
  });
  it("si una línea baja al final y la otra antes, manda «cierre»", () => {
    const samples = [
      sample(1, "4:00", { ssl: 10 }, { ssl: 5 }),
      sample(1, "3:00", { ssl: 7 }, { ssl: 9 }),
      sample(1, "2:00", { ssl: 9 }, { ssl: 8 }),
    ];
    expect(fichaFilmCorrected(buildFightTimeline(samples, RED, BLUE)!)).toBe("cierre");
  });
});

describe("textos de la ficha", () => {
  const all = [
    fichaFilmNote(null, false),
    fichaFilmNote(null, true),
    fichaFilmNote("cierre", true),
    fichaFilmNote("cierre-dos", true),
    fichaFilmNote("durante", true),
    fichaFilmLabel({ red: "A", blue: "B" }, totals({ ctrl: 90 }, { ctrl: 30 }), { round: 1, clock: "3:00" }),
  ];

  it("vocabulario: los textos de la ficha no contienen «control», «En vivo» ni «Son los números del directo»", () => {
    for (const text of all) {
      expect(text).not.toMatch(/control/i);
      expect(text).not.toMatch(/en vivo/i);
      expect(text).not.toContain("Son los números del directo");
    }
  });

  it("la nota dice de dónde sale cada número", () => {
    const note = fichaFilmNote(null, true);
    expect(note).toContain("ESPN");
    expect(note).toMatch(/acta/);
  });

  it("la frase del agarre oficial solo sale si el bloque de agarre está al lado", () => {
    expect(fichaFilmNote(null, true)).toContain("El reparto oficial del agarre sale del acta.");
    expect(fichaFilmNote("cierre", true)).toContain("El reparto oficial del agarre sale del acta.");
    for (const correction of [null, "cierre", "cierre-dos", "durante"] as const) {
      const note = fichaFilmNote(correction, false);
      expect(note).not.toMatch(/agarre oficial|al lado|acta/);
      expect(note).toContain("golpes significativos");
    }
  });

  it("la frase de la corrección de ESPN solo sale si una línea baja al cerrar", () => {
    expect(fichaFilmNote("cierre", true).length).toBeGreaterThan(fichaFilmNote(null, true).length);
    expect(fichaFilmNote("cierre", true)).toMatch(/rehízo la cuenta: por eso una línea baja en el último tramo/);
    expect(fichaFilmNote(null, true)).not.toMatch(/rehízo|corrigió/);
    expect(fichaFilmNote("cierre", false)).toMatch(/rehízo la cuenta/);
  });

  it("si bajan las dos al cerrar, la nota dice «las dos líneas bajan», no «una línea»", () => {
    const note = fichaFilmNote("cierre-dos", true);
    expect(note).toMatch(/rehízo la cuenta: por eso las dos líneas bajan en el último tramo/);
    expect(note).not.toMatch(/una línea/);
    expect(fichaFilmNote("cierre-dos", false)).toMatch(/las dos líneas bajan/);
  });

  it("si la bajada no es la del final, la nota no dice «último tramo» (10 → 7 → 9)", () => {
    const note = fichaFilmNote("durante", true);
    expect(note).toMatch(/corrigió la cuenta durante el combate/);
    expect(note).not.toMatch(/último tramo|Al cerrar/);
  });
});

// [b-acta] 7-dic-2026: the bars per round of the fight page come from the
// official record (fight_stats_rounds, UFCStats) when there is one; ESPN's live
// count only without it. 21254 (Andrusca 9135 red, Osmanli 9130 blue), the
// rows of fight_stats_rounds read with a SELECT on 7-dic-2026: the bars said
// R1 14/24 · 17/72 (ESPN) over an «Asalto a asalto» that said 14 de 23 · 14 de 35.
describe("fichaFilmRoundStrikes (b-acta): con acta, las barras son del acta", () => {
  const A = 9135;
  const O = 9130;
  const ACTA_21254 = [
    { fighterId: O, round: 1, sigStrikesLanded: 14 },
    { fighterId: A, round: 1, sigStrikesLanded: 14 },
    { fighterId: O, round: 2, sigStrikesLanded: 17 },
    { fighterId: A, round: 2, sigStrikesLanded: 13 },
    { fighterId: O, round: 3, sigStrikesLanded: 10 },
    { fighterId: A, round: 3, sigStrikesLanded: 7 },
  ];
  const night = FILM_21254;

  it("21254 con acta: R1 14 · 14, R2 13 · 17, R3 7 · 10, sin totales (el acta no los tiene)", () => {
    const out = fichaFilmRoundStrikes(night, ACTA_21254, A, O, 3);
    expect(out.source).toBe("acta");
    expect(out.rounds).toEqual([
      { round: 1, red: { ssl: 14, tsl: null }, blue: { ssl: 14, tsl: null } },
      { round: 2, red: { ssl: 13, tsl: null }, blue: { ssl: 17, tsl: null } },
      { round: 3, red: { ssl: 7, tsl: null }, blue: { ssl: 10, tsl: null } },
    ]);
  });

  it("sin acta (filas vacías): las barras de ESPN, idénticas a filmRoundStrikes", () => {
    const out = fichaFilmRoundStrikes(night, [], A, O, 3);
    expect(out.source).toBe("espn");
    expect(out.rounds).toEqual(filmRoundStrikes(night, A, O));
  });

  it("acta incompleta (falta una esquina en un asalto): ESPN, nunca una barra a medias", () => {
    const out = fichaFilmRoundStrikes(night, ACTA_21254.slice(0, 5), A, O, 3);
    expect(out.source).toBe("espn");
  });

  it("acta con un asalto saltado (R1 y R3, sin R2): ESPN", () => {
    const sinR2 = ACTA_21254.filter((r) => r.round !== 2);
    expect(fichaFilmRoundStrikes(night, sinR2, A, O, 3).source).toBe("espn");
  });

  it("acta que no llega al asalto final del combate (R1-R2 de un final en R3): ESPN", () => {
    const corta = ACTA_21254.filter((r) => r.round <= 2);
    expect(fichaFilmRoundStrikes(night, corta, A, O, 3).source).toBe("espn");
    // sin final oficial, el acta completa que haya vale
    expect(fichaFilmRoundStrikes(night, corta, A, O, null).source).toBe("acta");
  });

  it("filas de otro luchador (esquina sin id o ids que no son los del combate): ESPN", () => {
    expect(fichaFilmRoundStrikes(night, ACTA_21254, null, O, 3).source).toBe("espn");
    expect(fichaFilmRoundStrikes(night, ACTA_21254, 1, 2, 3).source).toBe("espn");
  });

  it("sin muestras y sin acta: ninguna barra", () => {
    expect(fichaFilmRoundStrikes([], [], A, O, 3)).toEqual({ rounds: [], source: "espn" });
  });
});

describe("fichaFilmActaMismatch (b-acta): ¿las barras del acta suman otra cosa que la cifra grande?", () => {
  const rounds = [
    { round: 1, red: { ssl: 14, tsl: null }, blue: { ssl: 14, tsl: null } },
    { round: 2, red: { ssl: 13, tsl: null }, blue: { ssl: 17, tsl: null } },
  ];
  it("suman lo mismo que ESPN (27 | 31): no", () => {
    expect(fichaFilmActaMismatch(rounds, { red: 27, blue: 31 })).toBe(false);
  });
  it("una esquina distinta (19881: 54 en el acta, 34 en ESPN): sí", () => {
    expect(fichaFilmActaMismatch(rounds, { red: 27, blue: 30 })).toBe(true);
  });
  it("una esquina sin cifra de ESPN (null) no cuenta como diferencia: ya sale «—»", () => {
    expect(fichaFilmActaMismatch(rounds, { red: null, blue: 31 })).toBe(false);
  });
});

// [e-nota-acta] 7-dic-2026, Ronda 3: the round-by-round check put the note on
// 212 of 238 films with a record, because ESPN's live line and UFCStats almost
// never split a fight the same way. The owner wants it only when the SUM does
// not add up (46 of 506 corners, about 25 films). 21254 adds up to the big
// figure (34 | 41) though ESPN's line climbs R1 14 · 17, R2 18 · 17, R3 5 · 8
// over bars of 14 · 14, 13 · 17, 7 · 10: no note. ([t6-4] review 8-dic: it said
// R2 17 · 11, R3 6 · 14 before Osmanli's R2 burst, dropped 4 s into the R3,
// went to the R2: film-marks FILM_LATE_BURST_SECONDS.)
describe("fichaFilmActaMismatch (e-nota-acta): solo cuando la suma no cuadra", () => {
  const A = 9135;
  const O = 9130;
  const ACTA = [
    { round: 1, red: { ssl: 14, tsl: null }, blue: { ssl: 14, tsl: null } },
    { round: 2, red: { ssl: 13, tsl: null }, blue: { ssl: 17, tsl: null } },
    { round: 3, red: { ssl: 7, tsl: null }, blue: { ssl: 10, tsl: null } },
  ];
  const espn = filmRoundStrikes(FILM_21254, A, O);

  it("21254: la línea de ESPN sube R1 14 · 17, R2 18 · 17, R3 5 · 8 (la ráfaga del R2 que llegó a 4:56 del R3, en el R2)", () => {
    expect(espn.map((r) => [r.red.ssl, r.blue.ssl])).toEqual([
      [14, 17],
      [18, 17],
      [5, 8],
    ]);
  });

  it("21254: las sumas cuadran (34 | 41) aunque los asaltos no → no", () => {
    expect(fichaFilmActaMismatch(ACTA, { red: 34, blue: 41 })).toBe(false);
  });

  it("21254 con la suma de una esquina distinta (azul 41 en el acta, 42 en ESPN) → sí", () => {
    expect(fichaFilmActaMismatch(ACTA, { red: 34, blue: 42 })).toBe(true);
  });
});

describe("fichaFilmNote (b-acta): la frase de las barras del acta", () => {
  it("solo cuando las barras del acta no suman lo de ESPN, y corta", () => {
    const con = fichaFilmNote(null, true, true);
    // one sentence for both cases (sums apart, or rounds apart with the same sums)
    expect(con).toContain("Las barras por asalto son del acta oficial; las líneas y la cifra grande, de ESPN, y no siempre cuadran.");
    expect(fichaFilmNote(null, true)).not.toMatch(/barras/);
    expect(fichaFilmNote(null, true, false)).not.toMatch(/barras/);
  });
});
