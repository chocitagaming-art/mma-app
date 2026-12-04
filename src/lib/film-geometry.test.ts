import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveFilm } from "@/components/live/live-film";
import {
  FILM_COLUMN,
  FILM_PAD,
  FILM_PRESETS,
  FILM_SUB_PATH,
  FILM_TD_PATH,
  filmBox,
  filmColumnWidth,
  filmPresetFor,
  filmPresetForColumn,
  filmScene,
  type FilmBox,
  type FilmScene,
} from "@/lib/film-geometry";
import velada1100 from "@/lib/__fixtures__/velada-1100.json";
import { fichaFilmDomain, fichaFilmMarks, fichaFilmRounds, fichaFilmTotals } from "@/lib/film-ficha";
import { filmMarks, type FilmMark } from "@/lib/film-marks";
import {
  buildFightTimeline,
  mapFightTimelineSample,
  type FightTimeline,
  type FightTimelineSample,
} from "@/lib/fight-timeline";
import type { EventBoutFighter } from "@/lib/types";

// d-14 (d14-2): lib/film-geometry.ts is the pure geometry of the film, copied
// from live-film.tsx so /fights can paint what /en-vivo paints without touching
// LiveFilm before a Saturday. The equivalence test below reads LiveFilm's own
// markup: if LiveFilm changes one day, it fails ON PURPOSE.

function fighter(id: number, name: string): EventBoutFighter {
  return {
    id,
    name,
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
  };
}

const RED = fighter(201, "Islam Makhachev");
const BLUE = fighter(202, "Pedro Ejemplar");

type Side = { ssl?: number; kd?: number; tdl?: number; sub?: number; ctrl?: number };

function sample(period: number, clock: string, red: Side, blue: Side = {}): FightTimelineSample {
  const mapped = mapFightTimelineSample({
    state: "in",
    status_name: `STATUS_IN_PROGRESS_${period}`,
    period,
    display_clock: clock,
    stats: { "201": { ssl: 0, ...red }, "202": { ssl: 0, ...blue } },
    sampled_at: "2026-11-29 22:00:00+00",
  });
  if (!mapped) throw new Error("bad fixture");
  return mapped;
}

// The same samples as live-film.test.ts: control bands, a ×2 takedown, a
// padlock and a knockdown ring.
const SAMPLES = [
  sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
  sample(1, "4:10", { ssl: 5 }, { ssl: 3 }),
  sample(1, "3:50", { ssl: 7, tdl: 1, ctrl: 20 }, { ssl: 4 }),
  sample(1, "3:20", { ssl: 9, tdl: 1, ctrl: 45, sub: 1 }, { ssl: 4 }),
  sample(1, "2:50", { ssl: 11, tdl: 3, ctrl: 60, sub: 1 }, { ssl: 8, kd: 1 }),
  sample(2, "3:40", { ssl: 18, tdl: 3, ctrl: 95, sub: 1 }, { ssl: 16, kd: 1 }),
];

const TIMELINE = buildFightTimeline(SAMPLES, RED.id, BLUE.id) as FightTimeline;
const MARKS = filmMarks(TIMELINE);

/** LiveFilm's fixed canvas (live-film.tsx: W 440, H 230). Not filmBox(440), which gives 229. */
const LIVE_BOX: FilmBox = { width: 440, height: 230, pad: FILM_PAD };

const liveHtml = (scheduledRounds?: number | null) =>
  renderToStaticMarkup(createElement(LiveFilm, { samples: SAMPLES, red: RED, blue: BLUE, scheduledRounds }));

/** A hand-made timeline for the cases that do not need real samples. */
function timeline(over: Partial<FightTimeline> = {}): FightTimeline {
  return {
    red: { points: [], final: null, tdTotal: 0 },
    blue: { points: [], final: null, tdTotal: 0 },
    totalSeconds: 400,
    rounds: 2,
    maxValue: 40,
    control: [],
    ...over,
  };
}

const f1 = (n: number) => n.toFixed(1);

/** What LiveFilm draws, read back from its markup. */
function readLive(html: string) {
  const one = (re: RegExp) => re.exec(html)?.[1] ?? null;
  const chunks = html.split('<g class="fm fm--').slice(1);
  return {
    lineRed: one(/class="film__line film__line--r" points="([^"]+)"/),
    lineBlue: one(/class="film__line film__line--b" points="([^"]+)"/),
    headRed: one(/class="film__head film__head--r ease" style="transform:([^"]+)"/),
    headBlue: one(/class="film__head film__head--b ease" style="transform:([^"]+)"/),
    reveal: one(/class="film__clip ease"[^>]*style="[^"]*transform:scaleX\(([^)]+)\)/),
    future: one(/class="film__future ease"[^>]*style="transform:translateX\(([^)]+)px\)/),
    plates: [...html.matchAll(/<g class="rsep">(?:<line[^>]*>(?:<\/line>)?)?<rect x="([^"]+)"[^>]*>(?:<\/rect>)?<text class="rl" x="([^"]+)"/g)].map(
      (m) => [m[1], m[2]],
    ),
    separators: [...html.matchAll(/<g class="rsep"><line x1="([^"]+)"/g)].map((m) => m[1]),
    grid: [...html.matchAll(/<g class="film__grid"><line x1="[^"]+" x2="[^"]+" y1="([^"]+)"[^>]*>(?:<\/line>)?<text x="([^"]+)" y="([^"]+)"[^>]*>([^<]+)<\/text>/g)].map(
      (m) => [m[1], m[2], m[3], m[4]],
    ),
    bands: [...html.matchAll(/class="film__band film__band--([rb])" x="([^"]+)" y="[^"]+" width="([^"]+)" height="[^"]+" opacity="([^"]+)"/g)].map(
      (m) => [m[1], m[2], m[3], m[4]],
    ),
    marks: chunks.map((c) => ({
      corner: c[0],
      kind: /data-mark="(\w+)"/.exec(c)?.[1],
      at: /transform="translate\(([^)]+)\)"/.exec(c)?.[1],
      count: /class="fm__n" x="([^"]+)" y="([^"]+)"/.exec(c)?.slice(1, 3) ?? null,
    })),
  };
}

/** The same, from the scene, formatted the way LiveFilm formats it. */
function readScene(s: FilmScene) {
  const { pad } = s.box;
  return {
    lineRed: s.lines.red,
    lineBlue: s.lines.blue,
    headRed: s.heads.red ? `translate(${f1(s.heads.red.x)}px,${f1(s.heads.red.y)}px)` : null,
    headBlue: s.heads.blue ? `translate(${f1(s.heads.blue.x)}px,${f1(s.heads.blue.y)}px)` : null,
    reveal: s.revealScale.toFixed(4),
    future: s.future ? f1(s.future.translateX) : null,
    plates: s.rounds.map((r) => [String(r.px), String(r.x + 17)]),
    separators: s.rounds.slice(1).map((r) => String(r.x)),
    grid: s.ticks.map((t) => [String(t.y), String(pad.left - 6), String(t.y + 4), String(t.value)]),
    bands: s.bands.map((b) => [b.owner === "red" ? "r" : "b", f1(b.x), f1(b.width), b.opacity.toFixed(3)]),
    marks: s.marks.map((m) => ({
      corner: m.corner === "red" ? "r" : "b",
      kind: m.kind,
      at: `${f1(m.gx)} ${f1(m.gy)}`,
      count: m.countY == null ? null : [f1(m.gx), f1(m.countY)],
    })),
  };
}

describe("film-geometry · equivale a LiveFilm", () => {
  it("equivale a LiveFilm: a 440×230 da los mismos puntos, cabezas, glifos, placas, rayas y bandas", () => {
    const live = readLive(liveHtml());
    const scene = readScene(filmScene(TIMELINE, MARKS, { box: LIVE_BOX }));
    // the fixture really exercises every layer (a vacuous match proves nothing)
    expect(live.bands.length).toBeGreaterThan(0);
    expect(live.marks).toHaveLength(4);
    expect(live.marks.some((m) => m.count)).toBe(true);
    expect(live.plates).toHaveLength(2);
    expect(live.separators).toHaveLength(1);
    expect(live.grid).toHaveLength(3);
    expect(live.lineRed).not.toBeNull();
    expect(live.reveal).not.toBeNull();
    expect(live.future).not.toBeNull();
    expect(scene).toEqual(live);
  });

  it("equivale a LiveFilm también con 5 asaltos programados (el eje de 1.500 s)", () => {
    const live = readLive(liveHtml(5));
    const scene = readScene(filmScene(TIMELINE, MARKS, { box: LIVE_BOX, scheduledRounds: 5 }));
    expect(scene).toEqual(live);
  });

  it("sin opciones nuevas = LiveFilm: domainSeconds null/undefined y hatchFuture true no cambian nada", () => {
    const base = filmScene(TIMELINE, MARKS, { box: LIVE_BOX });
    const explicit = filmScene(TIMELINE, MARKS, { box: LIVE_BOX, domainSeconds: null, hatchFuture: true });
    expect(readScene(explicit)).toEqual(readScene(base));
    expect(explicit.domain).toBe(base.domain);
  });

  it("glifos iguales: TD_PATH y SUB_PATH son la misma cadena que en live-film.tsx", () => {
    const src = readFileSync(join(process.cwd(), "src/components/live/live-film.tsx"), "utf8");
    expect(/const TD_PATH = "([^"]+)"/.exec(src)?.[1]).toBe(FILM_TD_PATH);
    expect(/const SUB_PATH = "([^"]+)"/.exec(src)?.[1]).toBe(FILM_SUB_PATH);
  });

  it("el relleno de LiveFilm es el mismo: PAD 30/12/30/18", () => {
    const src = readFileSync(join(process.cwd(), "src/components/live/live-film.tsx"), "utf8");
    expect(src).toContain("const PAD = { left: 30, right: 12, top: 30, bottom: 18 };");
    expect(FILM_PAD).toEqual({ left: 30, right: 12, top: 30, bottom: 18 });
  });
});

describe("film-geometry · cajas", () => {
  it("cajas: 358 → 358×220; 480 → 480×250; 700 → 700×270; 120 → ancho 280", () => {
    expect([filmBox(358).width, filmBox(358).height]).toEqual([358, 220]);
    expect([filmBox(480).width, filmBox(480).height]).toEqual([480, 250]);
    expect([filmBox(700).width, filmBox(700).height]).toEqual([700, 270]);
    expect(filmBox(120).width).toBe(280);
    expect(filmBox(120).height).toBe(220);
    expect(filmBox(358.6).width).toBe(359);
  });

  it("presets de servidor: cada uno es filmBox de su ancho, con nombre único y el relleno de la película", () => {
    expect(FILM_PRESETS.length).toBeGreaterThanOrEqual(3);
    const names = FILM_PRESETS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const p of FILM_PRESETS) {
      expect(p.name).toMatch(/^[a-z0-9]+$/);
      expect(p.box).toEqual(filmBox(p.box.width));
      expect(p.box.pad).toEqual(FILM_PAD);
      // no dead canvas: every preset shows on a band of columns
      expect(p.column.max == null || p.column.max > p.column.min).toBe(true);
    }
  });

  it("el área del gráfico sale de la caja: plot = caja menos el relleno", () => {
    const s = filmScene(TIMELINE, MARKS, { box: filmBox(700) });
    expect(s.plot).toEqual({ left: 30, top: 30, width: 658, height: 222, right: 688, bottom: 252 });
  });
});

// d14-4, finding of the reviewer: with only two canvases (360 and 720) stretched
// to the column, the 12-unit text read 9,8 px at 640 and 19,6 px at 639. The
// server now ships one canvas per band of viewports, so that BEFORE hydrating
// the text stays within 12-15 real px from 320 to 1440 px (the meta of d-14).
describe("film-geometry · lienzos de servidor y la columna real", () => {
  const css = readFileSync(join(process.cwd(), "src/app/retransmision.css"), "utf8");
  // The CSS picks the canvas by the COLUMN (@container), so the scrollbar counts for both.
  const text = (viewport: number, beside: boolean, scrollbar = 0) => {
    const preset = filmPresetFor(viewport, beside, scrollbar);
    return (12 * filmColumnWidth(viewport, beside, scrollbar)) / preset.box.width;
  };

  it("el modelo de la columna casa con retransmision.css (--gut, --max, .pelea-film--dos)", () => {
    expect(css).toContain(`--gut:clamp(${FILM_COLUMN.gut.min}px,${FILM_COLUMN.gut.vw}vw,${FILM_COLUMN.gut.max}px)`);
    expect(css).toContain(`--max:${FILM_COLUMN.max}px`);
    expect(css).toMatch(/\.wrap\{max-width:var\(--max\);margin:0 auto;padding:0 var\(--gut\)\}/);
    expect(css).toContain("--s7:48px");
    const dos = new RegExp(
      `@media \\(min-width:${FILM_COLUMN.beside.from}px\\)\\{\\s*\\.pelea-film--dos\\{grid-template-columns:minmax\\(0,${FILM_COLUMN.beside.fr[0]}fr\\) minmax\\(0,${FILM_COLUMN.beside.fr[1]}fr\\);gap:var\\(--s7\\)`,
    );
    expect(css).toMatch(dos);
    expect(FILM_COLUMN.beside.gap).toBe(48);
  });

  it("columna: 640 → ~589; 1100 con el agarre al lado → ~626; 1280 sin agarre → ~1178; 1440 → 1208", () => {
    expect(filmColumnWidth(640, false)).toBeCloseTo(588.8, 1);
    expect(filmColumnWidth(1099, true)).toBeCloseTo(1011.1, 1);
    expect(filmColumnWidth(1100, true)).toBeCloseTo(625.8, 1);
    expect(filmColumnWidth(1280, false)).toBeCloseTo(1177.6, 1);
    expect(filmColumnWidth(1440, false)).toBe(1208);
    expect(filmColumnWidth(320, false)).toBe(288);
    // a 17 px scrollbar eats the layout width, not the vw of the gutter
    expect(filmColumnWidth(1280, false, 17)).toBeCloseTo(1160.6, 1);
  });

  it("los casos del revisor (639, 640, 1099, 1100, 1280) quedan entre 12 y 15 px", () => {
    for (const [v, beside] of [
      [639, false],
      [640, false],
      [1099, true],
      [1100, true],
      [1280, false],
      [1280, true],
    ] as const) {
      const px = text(v, beside);
      expect(px, `${v} px${beside ? " con agarre" : ""}`).toBeGreaterThanOrEqual(12);
      expect(px, `${v} px${beside ? " con agarre" : ""}`).toBeLessThanOrEqual(15);
    }
  });

  // Codex (3-dic): with a classic 17 px scrollbar at 393 px the viewport bands showed w361 in a 344 px column
  // (11,43 px). Picked by the column, the scrollbar is just a narrower column. From 337 px: under that a 17 px
  // scrollbar leaves less than 288 px of column, where filmBox (never under 280) cannot keep 12 px either.
  it("de 320 a 1600 px, solo o con el agarre al lado, con o sin barra de 17 px, el texto antes de hidratar mide entre 12 y 15 px", () => {
    const bad: string[] = [];
    for (let v = 320; v <= 1600; v += 0.5) {
      for (const beside of [false, true]) {
        for (const scrollbar of v >= 337 ? [0, 17] : [0]) {
          const px = text(v, beside, scrollbar);
          if (px < 12 - 1e-9 || px > 15 + 1e-9) bad.push(`${v}${beside ? "+agarre" : ""}/${scrollbar}: ${px.toFixed(2)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("los tramos de columna cubren de 0 a infinito sin huecos ni solapes, y cada uno empieza en su ancho", () => {
    const bands = FILM_PRESETS.map((p) => p.column);
    expect(bands[0].min).toBe(0);
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i].min).toBe(bands[i - 1].max);
      expect(bands[i].min).toBe(FILM_PRESETS[i].box.width);
    }
    // within a band the stretch stays at most 1,25 (15 px)
    for (const p of FILM_PRESETS) {
      if (p.column.max != null) expect(p.column.max / p.box.width, p.name).toBeLessThanOrEqual(1.25);
    }
    expect(bands[bands.length - 1].max).toBeNull();
    expect(filmColumnWidth(1600, false) / FILM_PRESETS[FILM_PRESETS.length - 1].box.width).toBeLessThanOrEqual(1.25);
  });

  it("el lienzo es el de la columna: 1099 con agarre = 1099 sin él (el agarre va debajo); 1100 con agarre, otro", () => {
    expect(filmPresetFor(1099, true)).toBe(filmPresetFor(1099, false));
    expect(filmPresetFor(1100, true)).not.toBe(filmPresetFor(1100, false));
    expect(filmPresetForColumn(359.99).name).toBe("w288");
    expect(filmPresetForColumn(360).name).toBe("w360");
    expect(filmPresetForColumn(5000).name).toBe("w1096");
    // the case of Codex: 393 px with a 17 px scrollbar is a 344 px column → w288 (12 × 344 / 288 = 14,3 px)
    expect(filmPresetFor(393, false, 17).name).toBe("w288");
  });

});

describe("film-geometry · eje", () => {
  it("eje: maxValue 57 → [0,30,60]; 40 → [0,20,40]; 61 → [0,40,80]", () => {
    const ticks = (maxValue: number) =>
      filmScene(timeline({ maxValue }), [], { box: LIVE_BOX }).ticks.map((t) => t.value);
    expect(ticks(57)).toEqual([0, 30, 60]);
    expect(ticks(40)).toEqual([0, 20, 40]);
    expect(ticks(61)).toEqual([0, 40, 80]);
  });

  it("las rayas van de abajo (0) a arriba (máximo)", () => {
    const s = filmScene(timeline({ maxValue: 40 }), [], { box: LIVE_BOX });
    expect(s.ticks.map((t) => t.y)).toEqual([212, 121, 30]);
  });
});

describe("film-geometry · dominio programado (LiveFilm)", () => {
  it("dominio: 5 asaltos y now 400 → 1500; null → 900; now 950 con 3 asaltos → 950", () => {
    expect(filmScene(timeline({ totalSeconds: 400 }), [], { box: LIVE_BOX, scheduledRounds: 5 }).domain).toBe(1500);
    expect(filmScene(timeline({ totalSeconds: 400 }), [], { box: LIVE_BOX, scheduledRounds: null }).domain).toBe(900);
    expect(
      filmScene(timeline({ totalSeconds: 950, rounds: 3 }), [], { box: LIVE_BOX, scheduledRounds: 3 }).domain,
    ).toBe(950);
  });

  it("placas: KO a 200 s en 3 asaltos → solo R1 (el resto del eje, rayado)", () => {
    const s = filmScene(timeline({ totalSeconds: 200, rounds: 1 }), [], { box: LIVE_BOX, scheduledRounds: 3 });
    expect(s.rounds.map((r) => r.n)).toEqual([1]);
    expect(s.domain).toBe(900);
    expect(s.future).not.toBeNull();
  });

  it("revealScale: now=0 → el mínimo de LiveFilm, 4/(PW+8), nunca 0", () => {
    const s = filmScene(timeline({ totalSeconds: 0, rounds: 1 }), [], { box: LIVE_BOX });
    expect(s.revealScale).toBeCloseTo(4 / (398 + 8), 10);
    expect(s.revealScale).toBeGreaterThanOrEqual(0.0001);
  });
});

describe("film-geometry · dominio oficial de la ficha (decisión 3)", () => {
  it("dominio oficial: domainSeconds 874 (R3 4:34) con muestras hasta 860 → 874 y placas R1-R3", () => {
    const s = filmScene(timeline({ totalSeconds: 860, rounds: 3 }), [], {
      box: LIVE_BOX,
      scheduledRounds: 5,
      domainSeconds: 874,
    });
    expect(s.domain).toBe(874);
    expect(s.rounds.map((r) => r.n)).toEqual([1, 2, 3]);
    expect(s.x(874)).toBe(LIVE_BOX.width - FILM_PAD.right);
  });

  it("nunca menor que la última muestra: domainSeconds 500 con muestras hasta 620 → 620", () => {
    const s = filmScene(timeline({ totalSeconds: 620, rounds: 3 }), [], { box: LIVE_BOX, domainSeconds: 500 });
    expect(s.domain).toBe(620);
    expect(s.xNow).toBe(LIVE_BOX.width - FILM_PAD.right);
  });

  it("KO en R1 de un combate a 5: domainSeconds 200 → el eje acaba en 200 y solo R1", () => {
    const s = filmScene(timeline({ totalSeconds: 190, rounds: 1 }), [], {
      box: LIVE_BOX,
      scheduledRounds: 5,
      domainSeconds: 200,
    });
    expect(s.domain).toBe(200);
    expect(s.rounds.map((r) => r.n)).toEqual([1]);
  });

  it("corte exacto: domainSeconds 600 (R2 5:00) → R1 y R2, sin placa R3 en el borde", () => {
    const s = filmScene(timeline({ totalSeconds: 600, rounds: 2 }), [], { box: LIVE_BOX, domainSeconds: 600 });
    expect(s.rounds.map((r) => r.n)).toEqual([1, 2]);
  });

  it("placas de asaltos sin muestras: acta en R3 y muestras solo hasta 600 → R3 también sale", () => {
    const s = filmScene(timeline({ totalSeconds: 600, rounds: 2 }), [], { box: LIVE_BOX, domainSeconds: 874 });
    expect(s.rounds.map((r) => r.n)).toEqual([1, 2, 3]);
  });

  // Codex (3-dic): plates from the duration alone disagree with the record at the edges.
  it("placas con el asalto oficial: acta R2 0:00 (300 s) → R1 y R2 (el marcador dice R2)", () => {
    const s = filmScene(timeline({ totalSeconds: 300, rounds: 1 }), [], {
      box: LIVE_BOX,
      domainSeconds: 300,
      roundsFought: 2,
      hatchFuture: false,
    });
    expect(s.rounds.map((r) => r.n)).toEqual([1, 2]);
    // R2's plate stays inside the plot; its separator sits at the real start of R2 (the right edge)
    expect(s.rounds[1].px + 26).toBeLessThanOrEqual(s.plot.right);
    expect(s.rounds[1].x).toBe(s.x(300));
  });

  it("placas con el asalto oficial: acta R1 6:28 (388 s) → solo R1; el eje sigue llegando a 388", () => {
    const s = filmScene(timeline({ totalSeconds: 380, rounds: 2 }), [], {
      box: LIVE_BOX,
      domainSeconds: 388,
      roundsFought: 1,
      hatchFuture: false,
    });
    expect(s.rounds.map((r) => r.n)).toEqual([1]);
    expect(s.domain).toBe(388);
  });

  it("roundsFought no válido (0, decimal, NaN) → las placas del dominio; sin domainSeconds se ignora", () => {
    for (const bad of [0, 1.5, Number.NaN, null]) {
      const s = filmScene(timeline({ totalSeconds: 600, rounds: 2 }), [], { box: LIVE_BOX, domainSeconds: 601, roundsFought: bad });
      expect(s.rounds.map((r) => r.n)).toEqual([1, 2, 3]);
    }
    const live = filmScene(timeline({ totalSeconds: 600, rounds: 2 }), [], { box: LIVE_BOX, scheduledRounds: 3, roundsFought: 1 });
    expect(live.rounds.map((r) => r.n)).toEqual([1, 2, 3]);
  });

  it("domainSeconds no válido (0, negativo o NaN) → el de las muestras", () => {
    for (const d of [0, -5, Number.NaN]) {
      expect(filmScene(timeline({ totalSeconds: 410 }), [], { box: LIVE_BOX, domainSeconds: d }).domain).toBe(410);
    }
  });

  it("placa en el borde: KO R2 0:08 (308 s) → la placa R2 entera (26 px) dentro del gráfico, a cualquier ancho", () => {
    for (const box of [LIVE_BOX, ...FILM_PRESETS.map((p) => p.box), filmBox(1208)]) {
      const s = filmScene(timeline({ totalSeconds: 300, rounds: 2 }), [], { box, domainSeconds: 308, hatchFuture: false });
      expect(s.rounds.map((r) => r.n)).toEqual([1, 2]);
      for (const r of s.rounds) {
        expect(r.px, `R${r.n} a ${box.width}`).toBeGreaterThanOrEqual(s.plot.left);
        expect(r.px + 26, `R${r.n} a ${box.width}`).toBeLessThanOrEqual(s.plot.right);
      }
      // the separator still marks the real start of R2
      expect(s.rounds[1].x).toBe(s.x(300));
    }
  });

  it("placa sin acotar cuando cabe: R3 4:34 (874 s) → cada placa en x+4, como LiveFilm", () => {
    const s = filmScene(timeline({ totalSeconds: 860, rounds: 3 }), [], { box: LIVE_BOX, domainSeconds: 874 });
    for (const r of s.rounds) expect(r.px).toBe(r.x + 4);
  });

  it("sin domainSeconds (LiveFilm) la placa no se acota nunca: px = x+4", () => {
    const s = filmScene(timeline({ totalSeconds: 308, rounds: 2 }), [], { box: LIVE_BOX, scheduledRounds: 2 });
    for (const r of s.rounds) expect(r.px).toBe(r.x + 4);
  });

  it("sin rayado: hatchFuture false → future null; por defecto, el rayado empieza en el ahora", () => {
    const off = filmScene(TIMELINE, MARKS, { box: LIVE_BOX, hatchFuture: false });
    expect(off.future).toBeNull();
    const on = filmScene(TIMELINE, MARKS, { box: LIVE_BOX });
    expect(on.future?.translateX).toBeCloseTo(on.xNow - FILM_PAD.left, 10);
  });

  it("el dominio oficial mueve los puntos: la última muestra cae en el borde derecho", () => {
    const s = filmScene(TIMELINE, MARKS, { box: LIVE_BOX, domainSeconds: TIMELINE.totalSeconds, hatchFuture: false });
    expect(s.heads.red?.x).toBe(LIVE_BOX.width - FILM_PAD.right);
    expect(s.lines.red?.split(" ").at(-1)?.split(",")[0]).toBe(f1(LIVE_BOX.width - FILM_PAD.right));
  });
});

describe("film-geometry · marcas", () => {
  const mark = (over: Partial<FilmMark>): FilmMark => ({
    id: "red-td-1",
    corner: "red",
    kind: "td",
    count: 1,
    seconds: 200,
    value: 20,
    clock: "R1 3:20",
    side: "up",
    level: 1,
    ...over,
  });

  it("apilado: dos glifos en la misma muestra, por delante → gy a −15 y −29", () => {
    const s = filmScene(timeline({ maxValue: 40 }), [mark({ level: 1 }), mark({ id: "red-sub-1", kind: "sub", level: 2 })], {
      box: LIVE_BOX,
    });
    const my = s.y(20);
    expect(s.marks.map((m) => m.gy)).toEqual([my - 15, my - 29]);
    expect(s.marks.every((m) => m.gx === s.x(200))).toBe(true);
  });

  it("apilado acotado: arriba no pasa de pt−2; abajo, de bottom+6", () => {
    const top = filmScene(timeline({ maxValue: 40 }), [mark({ value: 40, level: 2 })], { box: LIVE_BOX });
    expect(top.marks[0].gy).toBe(FILM_PAD.top - 2);
    const low = filmScene(timeline({ maxValue: 40 }), [mark({ value: 0, side: "down", level: 2 })], { box: LIVE_BOX });
    expect(low.marks[0].gy).toBe(top.plot.bottom + 6);
  });

  // Codex (3-dic): a takedown and a padlock of one sample near the top both landed on pt−2.
  it("ficha: derribo y candado de la misma muestra junto al techo no se tapan (bajan juntos, a 14 px)", () => {
    const pila = [mark({ value: 20, level: 1 }), mark({ id: "red-sub-1", kind: "sub", value: 20, level: 2 })];
    // LiveFilm (no domainSeconds): one by one, verbatim → both on pt−2
    const live = filmScene(timeline({ maxValue: 20 }), pila, { box: LIVE_BOX });
    expect(live.marks.map((m) => m.gy)).toEqual([FILM_PAD.top - 2, FILM_PAD.top - 2]);
    // fight page: the stack moves as one, the top glyph on pt−2
    const ficha = filmScene(timeline({ maxValue: 20 }), pila, { box: LIVE_BOX, domainSeconds: 900, hatchFuture: false });
    const [td, sub] = ficha.marks.map((m) => m.gy);
    expect(sub).toBe(FILM_PAD.top - 2);
    expect(td - sub).toBe(14);
  });

  // Codex (3-dic): the «×2» of a level-1 takedown fell inside the level-2 padlock.
  it("ficha: derribo ×2 con candado encima en la misma muestra → la cifra no cae dentro del candado", () => {
    // the 12 px «×n»: from its baseline up to ~9 px (cap height), and the padlock's halo rect
    const textBox = (countY: number) => [countY - 9, countY + 1] as const;
    const subBox = (gy: number) => [gy - 6.4, gy + 6.2] as const;
    const cross = (a: readonly [number, number], b: readonly [number, number]) => a[0] < b[1] && a[1] > b[0];
    for (const side of ["up", "down"] as const) {
      for (const value of [0, 20, 40]) {
        const pila = [
          mark({ value, side, count: 2, level: 1 }),
          mark({ id: "red-sub-1", kind: "sub", value, side, level: 2 }),
        ];
        const ficha = filmScene(timeline({ maxValue: 40 }), pila, { box: LIVE_BOX, domainSeconds: 900, hatchFuture: false });
        const [td, sub] = ficha.marks;
        expect(td.countY).not.toBeNull();
        expect(cross(textBox(td.countY as number), subBox(sub.gy)), `${side} @${value}: ×2 en ${td.countY}, candado en ${sub.gy}`).toBe(false);
        // the stack keeps its order and stays inside the canvas
        expect(Math.sign(sub.gy - td.gy)).toBe(side === "up" ? -1 : 1);
        expect(sub.gy).toBeGreaterThanOrEqual(FILM_PAD.top - 2);
        expect(sub.gy).toBeLessThanOrEqual(ficha.plot.bottom + 6);
      }
    }
    // LiveFilm (no domainSeconds) keeps its 14 px, verbatim
    const live = filmScene(
      timeline({ maxValue: 40 }),
      [mark({ count: 2, level: 1 }), mark({ id: "red-sub-1", kind: "sub", level: 2 })],
      { box: LIVE_BOX },
    );
    expect(live.marks.map((m) => m.gy)).toEqual([live.y(20) - 15, live.y(20) - 29]);
  });

  it("ficha: por detrás junto al suelo la pila sube junta; con sitio, igual que LiveFilm", () => {
    const abajo = [
      mark({ value: 0, side: "down", level: 1 }),
      mark({ id: "red-sub-1", kind: "sub", value: 0, side: "down", level: 2 }),
    ];
    const ficha = filmScene(timeline({ maxValue: 40 }), abajo, { box: LIVE_BOX, domainSeconds: 900, hatchFuture: false });
    const [td, sub] = ficha.marks.map((m) => m.gy);
    expect(sub).toBe(ficha.plot.bottom + 6);
    expect(sub - td).toBe(14);
    // room enough: the same −15 / −29 as LiveFilm
    const sitio = [mark({ level: 1 }), mark({ id: "red-sub-1", kind: "sub", level: 2 })];
    const a = filmScene(timeline({ maxValue: 40 }), sitio, { box: LIVE_BOX, domainSeconds: 900, hatchFuture: false });
    expect(a.marks.map((m) => m.gy)).toEqual([a.y(20) - 15, a.y(20) - 29]);
  });

  it("el anillo de KD va sobre el punto, sin apilar ni cifra", () => {
    const s = filmScene(timeline({ maxValue: 40 }), [mark({ kind: "kd", level: 0, count: 2 })], { box: LIVE_BOX });
    expect(s.marks[0].gy).toBe(s.y(20));
    expect(s.marks[0].countY).toBeNull();
  });

  it("×n más allá de la marca: por delante 8 por encima, por detrás 15 por debajo", () => {
    const s = filmScene(
      timeline({ maxValue: 40 }),
      [mark({ count: 2 }), mark({ id: "blue-td-1", corner: "blue", count: 3, side: "down" })],
      { box: LIVE_BOX },
    );
    expect(s.marks[0].countY).toBe(s.marks[0].gy - 8);
    expect(s.marks[1].countY).toBe(s.marks[1].gy + 15);
  });

  // Codex (3-dic): when ESPN redid the count at the close, the head went to the
  // corrected figure and the stack stayed 15 px from the figure BEFORE it, so
  // the head landed on the glyphs (18726: Albazi's ● over his padlock; 18720:
  // Ortega's ◆ over his takedown and padlock). Same flow as fight-film.tsx.
  type Row = Parameters<typeof mapFightTimelineSample>[0] & { fight_id: number };
  type Bout = { fightId: number; endRound: number | null; endTime: string | null; red: { id: number }; blue: { id: number } };
  const V = velada1100 as unknown as { event: { bouts: Bout[] }; samples: Row[] };

  function fichaScene(fightId: number, width: number): FilmScene {
    const bout = V.event.bouts.find((b) => b.fightId === fightId);
    if (!bout) throw new Error(`no bout ${fightId}`);
    const samples = V.samples
      .filter((r) => r.fight_id === fightId)
      .map((r) => mapFightTimelineSample(r))
      .filter((s): s is FightTimelineSample => s != null);
    const t = buildFightTimeline(samples, bout.red.id, bout.blue.id) as FightTimeline;
    const marks = fichaFilmMarks(filmMarks(t), fichaFilmTotals(samples, bout.red.id, bout.blue.id, t));
    const domainSeconds = fichaFilmDomain(t.totalSeconds, bout.endRound, bout.endTime);
    const roundsFought = fichaFilmRounds(domainSeconds, bout.endRound, bout.endTime);
    return filmScene(t, marks, { box: filmBox(width), domainSeconds, roundsFought, hatchFuture: false });
  }

  /** Half sizes of what fight-film-chart.tsx draws: the heads with their pulse (r 6 + stroke), the glyphs with their halo. */
  const HEAD_HALF = 7;
  const GLYPH_HALF: Record<"td" | "sub", { x: number; top: number; bottom: number }> = {
    td: { x: 6.25, top: 6.75, bottom: 6.75 },
    sub: { x: 5.6, top: 6.4, bottom: 6.2 },
  };

  it("ficha: con la cuenta rehecha al cerrar (18720, 18726), ninguna cabeza tapa una marca", () => {
    for (const fightId of [18720, 18726]) {
      for (const width of [288, 358, 390, 626, 1096, 1208]) {
        const s = fichaScene(fightId, width);
        const last = s.marks.filter((m) => m.kind !== "kd" && m.gx === s.heads[m.corner]?.x);
        // the fixture really puts marks on the closing second of the corner
        expect(last.length).toBeGreaterThan(0);
        for (const m of s.marks) {
          if (m.kind === "kd") continue;
          const g = GLYPH_HALF[m.kind];
          for (const h of [s.heads.red, s.heads.blue]) {
            if (!h) continue;
            const crossX = Math.abs(m.gx - h.x) < g.x + HEAD_HALF;
            const crossY = m.gy - g.top < h.y + HEAD_HALF && m.gy + g.bottom > h.y - HEAD_HALF;
            expect(crossX && crossY, `${fightId} @${width}: ${m.id} (${m.gx}, ${m.gy}) vs head (${h.x}, ${h.y})`).toBe(false);
          }
        }
      }
    }
  });

  it("ficha: la pila de la última muestra sale más allá de la cabeza corregida; en el directo no cambia", () => {
    // 18726, w360: Albazi's padlock (down) went to 116.7 with his ● at 118.9
    const s = fichaScene(18726, 360);
    const sub = s.marks.find((m) => m.corner === "red" && m.kind === "sub" && m.gx === s.heads.red?.x);
    expect(sub).toBeDefined();
    expect(sub!.gy).toBeCloseTo((s.heads.red as { y: number }).y + 15, 6);
    // without domainSeconds (LiveFilm), the stack still sits 15 px from its own sample
    const live = filmScene(
      timeline({
        maxValue: 40,
        red: {
          points: [
            { seconds: 200, value: 30, period: 1, label: "", sampleIndex: 0, kdDelta: 0, tdDelta: 0, subDelta: 1, subTotal: 1 },
            { seconds: 200, value: 20, period: 1, label: "", sampleIndex: 1, kdDelta: 0, tdDelta: 0, subDelta: 0, subTotal: 1 },
          ],
          final: 20,
          tdTotal: 0,
        },
      }),
      [mark({ id: "red-sub-0", kind: "sub", value: 30, side: "down", seconds: 200 })],
      { box: LIVE_BOX },
    );
    expect(live.marks[0].gy).toBe(live.y(30) + 15);
  });

  it("conserva la marca tal cual (id, título y datos) para la capa de React", () => {
    const m = mark({ count: 2 });
    const s = filmScene(timeline({ maxValue: 40 }), [m], { box: LIVE_BOX });
    expect(s.marks[0]).toMatchObject(m);
  });
});
