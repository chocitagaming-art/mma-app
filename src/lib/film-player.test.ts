import { describe, expect, it } from "vitest";

import { buildFightTimeline, type FightTimelineSample } from "@/lib/fight-timeline";
import { fichaFilmFinish, fichaFilmLegend, fichaFilmMarks, fichaFilmTotals } from "@/lib/film-ficha";
import { filmMarks } from "@/lib/film-marks";
import {
  buildFilmModel,
  filmAxis,
  filmFrame,
  filmKeyTarget,
  filmSpoken,
  filmValueAt,
  playbackAfter,
  playbackOf,
  pulseHeight,
  roundStarts,
  type FilmModel,
} from "@/lib/film-player";

// [crece-6] The model of the film that plays (mock-up the owner picked on
// 31-dic-2026): the two clocks, the plates, the light, the pulse and the words.

const NAMES = { red: "Vera", blue: "Jourdain" };
type Stats = Record<string, number>;
type Row = [seconds: number, red: Stats, blue: Stats, state?: "in" | "post"];

/** Samples from seconds of fight; ESPN's clock counts down in 'in' and up in 'post'. */
function samplesOf(rows: Row[]): FightTimelineSample[] {
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return rows.map(([seconds, red, blue, state = "in"]) => {
    const period = Math.max(1, Math.ceil(seconds / 300));
    const into = seconds - (period - 1) * 300;
    return {
      state,
      statusName: null,
      period,
      displayClock: mmss(state === "post" ? into : 300 - into),
      byFighter: { "1": { ssl: 0, kd: 0, tdl: 0, sub: 0, ctrl: 0, ...red }, "2": { ssl: 0, kd: 0, tdl: 0, sub: 0, ctrl: 0, ...blue } },
      sampledAt: "2026-11-01 22:00:00+00",
    } as unknown as FightTimelineSample;
  });
}

function modelOf(rows: Row[], over: { method?: string | null; winner?: "red" | "blue" | null; end?: [number, string] | null; women?: boolean } = {}): FilmModel {
  const samples = samplesOf(rows);
  const timeline = buildFightTimeline(samples, 1, 2)!;
  const marks = fichaFilmMarks(filmMarks(timeline), fichaFilmTotals(samples, 1, 2, timeline));
  const [endRound, endTime] = over.end === undefined ? [2, "1:40"] : (over.end ?? [null, null]);
  return buildFilmModel({
    timeline,
    marks,
    names: NAMES,
    domainSeconds: timeline.totalSeconds,
    roundsFought: Math.max(1, Math.ceil(timeline.totalSeconds / 300)),
    finish: fichaFilmFinish({ method: over.method === undefined ? "KO/TKO" : over.method, winner: over.winner === undefined ? "red" : over.winner, names: NAMES, endRound, endTime }),
    women: over.women,
  });
}

// Vera falls behind, takes Jourdain down at 100, knocks them down at 200 and 350, finishes at 400.
const FIGHT: Row[] = [
  [50, { ssl: 2 }, { ssl: 10 }],
  [100, { ssl: 5, tdl: 1 }, { ssl: 15 }],
  [200, { ssl: 20, tdl: 1, kd: 1 }, { ssl: 20 }],
  [350, { ssl: 40, tdl: 1, kd: 2 }, { ssl: 25 }],
  [400, { ssl: 50, tdl: 1, kd: 2 }, { ssl: 25 }],
];

describe("film-player · los dos relojes", () => {
  const m = modelOf(FIGHT);

  it("dura la carrera más un segundo por caída y el final", () => {
    expect(m.total).toBe(400);
    expect(m.run).toBeCloseTo(400 / 48);
    expect(m.duration).toBeCloseTo(m.run + 2 + 1.5);
  });

  it("la carrera va de 6 a 22 s: ni un KO de 40 s se va en un parpadeo ni cinco asaltos aburren", () => {
    expect(modelOf([[20, { ssl: 1 }, { ssl: 0 }], [40, { ssl: 5 }, { ssl: 1 }]], { end: [1, "0:40"] }).run).toBe(6);
    expect(modelOf([[300, { ssl: 9 }, { ssl: 8 }], [1500, { ssl: 90 }, { ssl: 80 }]], { end: [5, "5:00"] }).run).toBe(22);
  });

  it("se para en cada caída: el combate no avanza durante ese segundo", () => {
    const at = playbackOf(m, 200);
    expect(filmFrame(m, at + 0.01).t).toBe(200);
    expect(filmFrame(m, at + 0.99).t).toBe(200);
    expect(filmFrame(m, at + 1.1).t).toBeGreaterThan(200);
    expect(playbackAfter(m, 200)).toBeCloseTo(at + 1);
  });

  it("nunca va hacia atrás y acaba en el final", () => {
    let last = -1;
    for (let p = 0; p <= m.duration; p += 0.05) {
      const { t } = filmFrame(m, p);
      expect(t).toBeGreaterThanOrEqual(last);
      last = t;
    }
    expect(filmFrame(m, m.duration).t).toBe(400);
    expect(filmFrame(m, 0)).toMatchObject({ t: 0, red: 0, blue: 0, round: 1, clock: "0:00", light: 0.5 });
  });
});

describe("film-player · rótulos", () => {
  const m = modelOf(FIGHT);
  const mid = (seconds: number) => filmFrame(m, playbackOf(m, seconds) + 0.5);

  it("cada caída con su placa, el asalto y el minuto", () => {
    expect(mid(200).caption).toMatchObject({ title: "Lo tumba", when: "Asalto 1, minuto 3:20", corner: "red", opacity: 1 });
    expect(mid(350).caption).toMatchObject({ title: "Otra vez al suelo", when: "Asalto 2, minuto 0:50" });
  });

  it("entre mujeres, «La tumba»; con caídas de los dos, se dice quién tumba", () => {
    expect(modelOf(FIGHT, { women: true }).stops[0].title).toBe("La tumba");
    const both = modelOf([
      [100, { ssl: 5, kd: 1 }, { ssl: 5 }],
      [200, { ssl: 5, kd: 1 }, { ssl: 9, kd: 1 }],
    ]);
    expect(both.stops.map((s) => s.title)).toEqual(["Lo tumba Vera", "Lo tumba Jourdain"]);
  });

  it("el final dice cómo y quién, con la hora del acta aunque la última muestra llegue un segundo tarde", () => {
    const late = modelOf([...FIGHT.slice(0, 4), [401, { ssl: 50, tdl: 1, kd: 2 }, { ssl: 25 }]]);
    expect(filmFrame(late, late.duration).caption).toMatchObject({ title: "KO, gana Vera", when: "Asalto 2, minuto 1:40", opacity: 1 });
    // the judge, 31-dic: during the whole close the scoreboard said 1:41 over a plate that said 1:40
    for (let p = late.duration - late.endHold + 0.01; p < late.duration; p += 0.1) {
      expect(filmFrame(late, p)).toMatchObject({ round: 2, clock: "1:40", t: 401 });
    }
  });

  it("la línea llega al aro de la caída aunque ESPN corrija en ese mismo segundo", () => {
    const m = modelOf([
      [100, { ssl: 10 }, { ssl: 5 }],
      [200, { ssl: 26, kd: 1 }, { ssl: 9 }],
      [200, { ssl: 30, kd: 1 }, { ssl: 9 }],
      [400, { ssl: 50, kd: 1 }, { ssl: 12 }],
    ]);
    expect(m.points.red).toEqual([[100, 10], [200, 30], [400, 50]]);
    // the pulse still counts 16 strikes in that stretch, not 20
    expect(m.bars.find((b) => b.to === 200)?.red).toBeCloseTo(9.6);
  });

  it("sin resultado oficial no hay placa ni bloque final", () => {
    const live = modelOf(FIGHT, { method: null, winner: null, end: null });
    expect(live.finish).toBeNull();
    expect(filmFrame(live, live.duration).caption).toBeNull();
  });

  it("un derribo se anuncia un segundo sin parar la película, y luego se va", () => {
    const at = playbackOf(m, 100);
    const a = filmFrame(m, at + 0.3);
    expect(a.note).toMatchObject({ text: "Derribo de Vera", opacity: 1 });
    expect(a.t).toBeGreaterThan(100);
    expect(filmFrame(m, at + 1.05).note).toBeNull();
  });

  it("derribo e intento de sumisión en la misma muestra se dicen juntos", () => {
    const s = modelOf([
      [100, { ssl: 5 }, { ssl: 5, tdl: 2, sub: 1 }],
      [250, { ssl: 6 }, { ssl: 9, tdl: 2, sub: 1 }],
    ]);
    expect(filmFrame(s, playbackOf(s, 100) + 0.3).note?.text).toBe("2 derribos de Jourdain · Intento de sumisión de Jourdain");
    expect(s.groups).toHaveLength(1);
    expect(s.groups[0].glyphs).toEqual([{ kind: "td", count: 2 }, { kind: "sub", count: 1 }]);
  });
});

describe("film-player · la luz", () => {
  const m = modelOf(FIGHT);

  it("va con quien pega más en los últimos 45 s", () => {
    expect(filmFrame(m, playbackOf(m, 49)).light).toBeLessThan(0.1);
    expect(filmFrame(m, playbackOf(m, 340)).light).toBeGreaterThan(0.5);
  });

  it("en la caída se ilumina quien tumba; al final, quien gana aunque haya pegado menos", () => {
    expect(filmFrame(m, playbackOf(m, 200) + 0.5)).toMatchObject({ light: 1, hit: 1, hitBy: "red" });
    const blue = modelOf(FIGHT, { method: "Decision - Split", winner: "blue" });
    expect(filmFrame(blue, blue.duration)).toMatchObject({ light: 0, hitBy: "blue" });
    const draw = modelOf(FIGHT, { method: "Decision - Split", winner: null });
    expect(filmFrame(draw, draw.duration)).toMatchObject({ hit: 0, hitBy: null });
  });
});

describe("film-player · el pulso", () => {
  it("golpes por minuto de cada tramo, rojo y azul", () => {
    const m = modelOf(FIGHT);
    expect(m.bars[0]).toEqual({ from: 0, to: 50, red: 2.4, blue: 12 });
    expect(m.bars.map((b) => b.to)).toEqual([50, 100, 200, 350, 400]);
    expect(pulseHeight(18)).toBe(0.5);
    expect(pulseHeight(500)).toBe(1);
  });

  it("la corrección de ESPN en el mismo segundo no es una ráfaga (18659: 25 → 41 al cerrar)", () => {
    const m = modelOf([
      [800, { ssl: 48 }, { ssl: 25 }],
      [900, { ssl: 48 }, { ssl: 25 }],
      [900, { ssl: 48 }, { ssl: 41 }, "post"],
    ], { end: [3, "5:00"], method: "Decision - Majority", winner: null });
    expect(m.points.blue[m.points.blue.length - 1]).toEqual([900, 41]);
    expect(m.bars[m.bars.length - 1]).toMatchObject({ to: 900, red: 0, blue: 0 });
    expect(filmFrame(m, m.duration)).toMatchObject({ blue: 41, light: 0.5 });
  });

  it("tampoco en medio de un tramo de varias muestras", () => {
    const m = modelOf([
      [100, { ssl: 10 }, { ssl: 25 }],
      [105, { ssl: 10 }, { ssl: 25 }],
      [105, { ssl: 10 }, { ssl: 41 }],
      [120, { ssl: 10 }, { ssl: 42 }],
    ]);
    expect(m.bars[m.bars.length - 1]).toMatchObject({ from: 100, to: 120, red: 0, blue: 3 });
  });

  it("el final lleva la última cuenta aunque los decimales no cuadren (caída en el 65, sin acta)", () => {
    for (const down of [65, 133, 271]) {
      const m = modelOf([
        [down, { ssl: 9, kd: 1 }, { ssl: 3 }],
        [900, { ssl: 48, kd: 1 }, { ssl: 25 }],
        [900, { ssl: 48, kd: 1 }, { ssl: 41 }, "post"],
      ], { method: null, winner: null, end: null });
      expect(filmFrame(m, m.duration), `${down}`).toMatchObject({ t: 900, blue: 41, ended: true });
    }
  });

  it("una cuenta que baja no pinta una barra negativa, y un tramo de menos de 10 s se une al siguiente", () => {
    const m = modelOf([
      [100, { ssl: 10 }, { ssl: 1 }],
      [105, { ssl: 12 }, { ssl: 1 }],
      [160, { ssl: 8 }, { ssl: 2 }],
    ]);
    expect(m.bars.map((b) => [b.from, b.to])).toEqual([[0, 100], [100, 160]]);
    expect(m.bars[1].red).toBe(0);
  });
});

describe("film-player · eje, teclado y voz", () => {
  it("las rayas son cifras redondas que caben: 83 → 0, 40, 80", () => {
    expect(filmAxis(83).ticks).toEqual([0, 40, 80]);
    expect(filmAxis(83).ymax).toBeCloseTo(89.64);
    expect(filmAxis(10).ticks).toEqual([0, 5, 10]);
    expect(filmAxis(0)).toEqual({ ticks: [0, 1, 2], ymax: 2.16 });
    for (let v = 0; v < 300; v++) {
      const { ticks, ymax } = filmAxis(v);
      expect(ymax, `${v}`).toBeGreaterThanOrEqual(Math.max(v, ticks[2]));
    }
  });

  it("los asaltos que caben en el eje", () => {
    expect(roundStarts(modelOf(FIGHT))).toEqual([0, 300]);
  });

  it("sin muestras de una esquina no se inventa un cero: ni cifra, ni barra, ni luz para el otro", () => {
    expect(filmValueAt([], 100)).toBeNull();
    const none = null as unknown as number;
    const m = modelOf([[50, { ssl: 9 }, { ssl: none }], [100, { ssl: 20 }, { ssl: none }]], { method: null, winner: null, end: null });
    expect(m.points.blue).toEqual([]);
    expect(m.bars.map((b) => b.blue)).toEqual([null, null]);
    expect(m.bars[0].red).toBeGreaterThan(0);
    expect(filmFrame(m, playbackOf(m, 60))).toMatchObject({ light: 0.5, blue: null });
  });

  it("dos caídas en el mismo segundo: cada una con su parada, su tecla y su voz", () => {
    const m = modelOf([
      [100, { ssl: 5 }, { ssl: 5 }],
      [200, { ssl: 9, kd: 1 }, { ssl: 9, kd: 1 }],
      [400, { ssl: 20, kd: 1 }, { ssl: 9, kd: 1 }],
    ]);
    const first = filmKeyTarget(m, playbackOf(m, 100), "ArrowRight")!;
    const second = filmKeyTarget(m, first, "ArrowRight")!;
    expect(second - first).toBeCloseTo(1);
    expect(filmSpoken(m, first)).toMatch(/Vera tumba a Jourdain\.$/);
    expect(filmSpoken(m, second)).toMatch(/Jourdain tumba a Vera\.$/);
  });

  it("una caída en el último segundo: primero la caída, y el ganador solo al final", () => {
    const m = modelOf([[100, { ssl: 5 }, { ssl: 5 }], [400, { ssl: 9, kd: 1 }, { ssl: 5 }]]);
    const down = filmKeyTarget(m, playbackOf(m, 100), "ArrowRight")!;
    expect(filmSpoken(m, down)).toContain("Vera tumba a Jourdain.");
    expect(filmSpoken(m, down)).not.toContain("KO, gana Vera");
    expect(filmKeyTarget(m, down, "ArrowRight")).toBe(m.duration);
    expect(filmSpoken(m, m.duration)).toMatch(/: Vera 9 golpes, Jourdain 5 golpes\. KO, gana Vera\.$/);
  });

  it("al final la voz dice la hora del acta, o la del marcador si sigue en marcha", () => {
    const late = modelOf([...FIGHT.slice(0, 4), [401, { ssl: 50, tdl: 1, kd: 2 }, { ssl: 25 }]]);
    expect(filmSpoken(late, late.duration)).toMatch(/^Asalto 2, 1:40: /);
    expect(filmSpoken(late, late.duration, "Asalto 2, 1:02 quedan")).toMatch(/^Asalto 2, 1:02 quedan: /);
  });

  it("parada con las flechas en una caída o un derribo, la placa se ve entera", () => {
    const m = modelOf(FIGHT);
    let p = 0;
    const seen: string[] = [];
    while (p < m.duration) {
      p = filmKeyTarget(m, p, "ArrowRight")!;
      const plate = filmFrame(m, p, true).caption ?? filmFrame(m, p, true).note;
      if (!plate) continue;
      expect(plate).toMatchObject({ opacity: 1, shift: 0 });
      seen.push("title" in plate ? plate.title : plate.text);
    }
    expect(seen).toEqual(["Derribo de Vera", "Lo tumba", "Otra vez al suelo", "KO, gana Vera"]);
  });

  it("las flechas van de muestra en muestra; Inicio y Fin, a los extremos; el resto de teclas pasan", () => {
    const m = modelOf(FIGHT);
    const visited: number[] = [];
    let p = 0;
    for (let i = 0; i < 20 && p < m.duration; i++) {
      p = filmKeyTarget(m, p, "ArrowRight")!;
      visited.push(filmFrame(m, p).t);
    }
    expect(visited.map(Math.round)).toEqual([50, 100, 200, 350, 400]);
    expect(filmKeyTarget(m, m.duration, "ArrowLeft")).toBeCloseTo(playbackOf(m, 350));
    expect(filmKeyTarget(m, 5, "Home")).toBe(0);
    expect(filmKeyTarget(m, 5, "End")).toBe(m.duration);
    expect(filmKeyTarget(m, 5, "Tab")).toBeNull();
  });

  it("el lector oye el momento, los golpes y lo que pasa, sin ambigüedad en quién cae", () => {
    const m = modelOf(FIGHT);
    expect(filmSpoken(m, playbackOf(m, 200))).toBe("Asalto 1, 3:20: Vera 20 golpes, Jourdain 20 golpes. Vera tumba a Jourdain.");
    expect(filmSpoken(m, playbackOf(m, 100))).toContain("Derribo de Vera.");
    expect(filmSpoken(m, m.duration)).toContain("KO, gana Vera.");
  });
});

describe("film-ficha · final y leyenda", () => {
  const finish = (method: string | null, winner: "red" | "blue" | null, endTime: string | null = "2:00") =>
    fichaFilmFinish({ method, winner, names: NAMES, endRound: 1, endTime });

  it("cómo acaba, en palabras de la casa", () => {
    expect(finish("KO/TKO - Punch", "red")).toMatchObject({ kind: "ko", caption: "KO, gana Vera", short: "KO", round: 1, clock: "2:00" });
    expect(finish("SUB - Rear Naked Choke", "blue")).toMatchObject({ kind: "sub", caption: "Sumisión, gana Jourdain", short: "SUM" });
    expect(finish("U-DEC", "red")).toMatchObject({ caption: "Decisión, gana Vera", short: "DEC" });
    expect(finish("M-DEC", null)).toMatchObject({ caption: "Empate", winner: null, short: "FIN" });
    expect(finish("CNC", null)).toMatchObject({ caption: "Sin resultado" });
    expect(finish("DQ", "blue")).toMatchObject({ caption: "Descalificación, gana Jourdain", short: "FIN" });
  });

  it("sin acta completa no hay final", () => {
    expect(finish(null, "red")).toBeNull();
    expect(finish("KO/TKO", "red", null)).toBeNull();
  });

  it("la leyenda dice solo lo que hubo, cuánto y de quién", () => {
    const samples = samplesOf(FIGHT);
    const marks = filmMarks(buildFightTimeline(samples, 1, 2)!);
    expect(fichaFilmLegend(marks, NAMES, { red: 135, blue: 0 })).toEqual([
      { kind: "kd", corner: "red", text: "Caídas: 2 de Vera" },
      { kind: "td", corner: "red", text: "Derribo: 1 de Vera" },
      { kind: "grip", corner: "red", text: "Agarre: Vera sujeta 2:15 en total" },
    ]);
    expect(fichaFilmLegend([], NAMES, { red: 60, blue: 30 })).toEqual([
      { kind: "grip", corner: null, text: "Agarre: Vera sujeta 1:00, Jourdain sujeta 0:30 en total" },
    ]);
    expect(fichaFilmLegend([], NAMES, { red: 0, blue: 0 })).toEqual([]);
  });
});
