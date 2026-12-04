import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  FightFilmChart,
  FightFilmSvg,
  fightFilmStopEvents,
  fightFilmTip,
  type FightFilmChartProps,
} from "@/components/fight/fight-film-chart";
import f14232 from "@/lib/__fixtures__/grip-live-14232.json";
import { FILM_PRESETS, FILM_SUB_PATH, FILM_TD_PATH, filmBox, filmScene } from "@/lib/film-geometry";
import { fichaFilmDomain, fichaFilmMarks, fichaFilmTotals } from "@/lib/film-ficha";
import { filmMarks, type FilmMark } from "@/lib/film-marks";
import { nearestFilmStop, pointerToSeconds } from "@/lib/film-tip";
import {
  buildFightTimeline,
  mapFightTimelineSample,
  type FightTimeline,
  type FightTimelineSample,
} from "@/lib/fight-timeline";

// d-14 (d14-4): the client canvas of «La película» on /fights/[id]. vitest runs
// in node, so this reads the SERVER markup (the two preset canvases the page
// ships until the client measures the column) and the measured canvas rendered
// directly through FightFilmSvg, which is what the client paints after mounting.

const leer = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

// ── 14232, Sousa (red, 7245) vs Miranda (blue, 9109): U-DEC, R3 5:00 ──
const SAMPLES_14232 = f14232 as unknown as FightTimelineSample[];
const RED_14232 = 7245;
const BLUE_14232 = 9109;
const T14232 = buildFightTimeline(SAMPLES_14232, RED_14232, BLUE_14232) as FightTimeline;
const TOTALS_14232 = fichaFilmTotals(SAMPLES_14232, RED_14232, BLUE_14232, T14232);
const MARKS_14232 = fichaFilmMarks(filmMarks(T14232), TOTALS_14232);
const DOMAIN_14232 = fichaFilmDomain(T14232.totalSeconds, 3, "5:00");

const NAMES = { red: "Sousa", blue: "Miranda" };

function props(over: Partial<FightFilmChartProps> = {}): FightFilmChartProps {
  return {
    timeline: T14232,
    marks: MARKS_14232,
    names: NAMES,
    domainSeconds: DOMAIN_14232,
    label: "Golpes significativos según las muestras de ESPN.",
    uid: "pfilm-14232",
    ...over,
  };
}

const serverHtml = (over: Partial<FightFilmChartProps> = {}) =>
  renderToStaticMarkup(createElement(FightFilmChart, props(over)));

function measuredHtml(width: number, over: Partial<FightFilmChartProps> = {}) {
  const p = props(over);
  const scene = filmScene(p.timeline, p.marks, {
    box: filmBox(width),
    domainSeconds: p.domainSeconds,
    hatchFuture: false,
  });
  return renderToStaticMarkup(
    createElement(FightFilmSvg, { scene, names: p.names, uid: p.uid, variant: "m", label: p.label }),
  );
}

/** Every <svg …>…</svg> of a chunk of markup. */
const svgs = (html: string) => [...html.matchAll(/<svg [^>]*class="pfilm__svg[^"]*"[\s\S]*?<\/svg>/g)].map((m) => m[0]);

// ── A hand-made fight for the icons: a ×2 takedown, a padlock and a knockdown ──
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
const SAMPLES_ICONS = [
  sample(1, "4:40", { ssl: 2 }, { ssl: 1 }),
  sample(1, "4:10", { ssl: 5 }, { ssl: 3 }),
  sample(1, "3:50", { ssl: 7, tdl: 1, ctrl: 20 }, { ssl: 4 }),
  sample(1, "3:20", { ssl: 9, tdl: 1, ctrl: 45, sub: 1 }, { ssl: 4 }),
  sample(1, "2:50", { ssl: 11, tdl: 3, ctrl: 60, sub: 1 }, { ssl: 8, kd: 1 }),
  sample(2, "3:40", { ssl: 18, tdl: 3, ctrl: 95, sub: 1 }, { ssl: 16, kd: 1 }),
];
const T_ICONS = buildFightTimeline(SAMPLES_ICONS, 201, 202) as FightTimeline;
const MARKS_ICONS: FilmMark[] = filmMarks(T_ICONS);

describe("fight-film-chart · el dibujo de v2", () => {
  it("sin un punto por muestra: círculos = cabeza roja + 2 pulsos + anillos de KD (halo y aro)", () => {
    const server = svgs(serverHtml());
    expect(server).toHaveLength(FILM_PRESETS.length);
    const kd = MARKS_14232.filter((m) => m.kind === "kd").length;
    // 14232 has 42 samples: one circle per sample would be dozens
    expect(SAMPLES_14232.length).toBeGreaterThan(30);
    for (const svg of [...server, measuredHtml(1100)]) {
      expect((svg.match(/<circle\b/g) ?? []).length).toBe(1 + 2 + 2 * kd);
      expect((svg.match(/class="pfilm__pulse"/g) ?? []).length).toBe(2);
    }
  });

  it("líneas: .pfilm__line--r sin dasharray; --b con '7 4'; las dos de 2,5; primero la azul", () => {
    const svg = measuredHtml(720);
    const red = /<polyline class="pfilm__line pfilm__line--r"[^>]*>/.exec(svg)?.[0];
    const blue = /<polyline class="pfilm__line pfilm__line--b"[^>]*>/.exec(svg)?.[0];
    expect(red).toBeDefined();
    expect(blue).toBeDefined();
    expect(red).not.toContain("stroke-dasharray");
    expect(blue).toContain('stroke-dasharray="7 4"');
    expect(red).toContain('stroke-width="2.5"');
    expect(blue).toContain('stroke-width="2.5"');
    expect(svg.indexOf("pfilm__line--b")).toBeLessThan(svg.indexOf("pfilm__line--r"));
    // both inside the group d-5 draws in, with its origin at the plot's left edge
    const lines = /<g class="pfilm__lines"[^>]*>([\s\S]*?)<\/g>/.exec(svg);
    expect(lines?.[0]).toContain("transform-box:view-box");
    expect(lines?.[0]).toContain("transform-origin:30px 0");
    expect(lines?.[1]).toContain("pfilm__line--r");
    expect(lines?.[1]).toContain("pfilm__line--b");
  });

  it("asalto arriba: cada <text>Rn en y = pt−12; ningún «Asalto» ni minutos bajo el eje", () => {
    const svg = measuredHtml(720);
    const plates = [...svg.matchAll(/<text class="pfilm__rl" x="[^"]+" y="([^"]+)"[^>]*>R(\d)<\/text>/g)];
    expect(plates.map((m) => m[2])).toEqual(["1", "2", "3"]);
    for (const m of plates) expect(Number(m[1])).toBe(30 - 12);
    expect(svg).not.toMatch(/Asalto/i);
    // no «m:ss» tick text anywhere in the drawing (the <title>s are not drawn)
    const drawn = svg.replace(/<title>[\s\S]*?<\/title>/g, "");
    expect(drawn).not.toMatch(/>\d+:\d\d</);
  });

  it("eje: 3 <text> (0, ymax/2, ymax) en x = pad.left−6", () => {
    const svg = measuredHtml(720);
    const scene = filmScene(T14232, MARKS_14232, { box: filmBox(720), domainSeconds: DOMAIN_14232, hatchFuture: false });
    const ticks = [...svg.matchAll(/<g class="pfilm__grid">[\s\S]*?<text x="([^"]+)" y="[^"]+"[^>]*>([^<]+)<\/text>/g)];
    expect(ticks.map((m) => m[2])).toEqual(["0", String(scene.ymax / 2), String(scene.ymax)]);
    for (const m of ticks) expect(Number(m[1])).toBe(30 - 6);
  });

  it("iconos: derribo = TD_PATH, sumisión = candado, KD = anillo de r 8,5; cada <g> con <title>", () => {
    const svg = measuredHtml(720, { timeline: T_ICONS, marks: MARKS_ICONS, names: { red: "Makhachev", blue: "Ejemplar" }, domainSeconds: 900 });
    const groups = [...svg.matchAll(/<g class="pfilm__fm pfilm__fm--([rb])" data-mark="(\w+)">([\s\S]*?)<\/g>(?=<g class="pfilm__fm|<g class="pfilm__head)/g)];
    expect(groups.map((g) => g[2]).sort()).toEqual(["kd", "sub", "td", "td"]);
    const td = groups.find((g) => g[2] === "td")![3];
    expect(td).toContain(`d="${FILM_TD_PATH}"`);
    expect(td).toContain('class="pfilm__halo"');
    const sub = groups.find((g) => g[2] === "sub")![3];
    expect(sub).toContain(`d="${FILM_SUB_PATH}"`);
    expect(sub).toContain('class="pfilm__halo-fill"');
    const kd = groups.find((g) => g[2] === "kd")![3];
    expect(kd.match(/<circle[^>]*r="8.5"/g)).toHaveLength(2);
    // titles, in the house words, with the round clock
    expect(td).toMatch(/<title>Derribo de Makhachev · R1 1:10<\/title>/);
    expect(svg).toContain("<title>Derribo ×2 de Makhachev · R1 2:10</title>");
    expect(sub).toMatch(/<title>Intento de sumisión de Makhachev · R1 1:40<\/title>/);
    expect(kd).toMatch(/<title>Caída \(KD\) de Ejemplar · R1 2:10<\/title>/);
    // the ×2 count sits beyond the glyph
    expect(svg).toMatch(/<text class="pfilm__n"[^>]*>×2<\/text>/);
  });

  it("agarre: rect .pfilm__band--r/--b con opacidad entre 0,05 y 0,19 y <title> «Agarre de X · m:ss»", () => {
    const svg = measuredHtml(720);
    const bands = [...svg.matchAll(/<rect class="pfilm__band pfilm__band--([rb])"[^>]*opacity="([^"]+)"[^>]*><title>([^<]+)<\/title>/g)];
    expect(bands.length).toBe(T14232.control.length);
    expect(bands.length).toBeGreaterThan(0);
    expect(new Set(bands.map((b) => b[1]))).toEqual(new Set(["r", "b"]));
    for (const b of bands) {
      expect(Number(b[2])).toBeGreaterThanOrEqual(0.05);
      expect(Number(b[2])).toBeLessThanOrEqual(0.19);
      expect(b[3]).toMatch(/^Agarre de (Sousa|Miranda) · \d+:\d\d$/);
    }
    // house vocabulary: never «control» in what the ficha draws or says
    expect(svg.toLowerCase()).not.toContain("control");
    expect(serverHtml().toLowerCase()).not.toContain("control");
  });

  it("decisión 3: sin rayado del futuro, sin línea de ahora, placas solo de los asaltos disputados", () => {
    const html = serverHtml();
    expect(html).not.toContain("hatch");
    expect(html).not.toContain("pattern");
    expect(html).not.toMatch(/nowline|pfilm__now\b/);
    // KO at 200 s of a fight scheduled for 3: the axis ends at 200 and only R1 has a plate
    const ko = measuredHtml(720, { timeline: T_ICONS, marks: MARKS_ICONS, domainSeconds: 200 + 0 });
    // T_ICONS reaches R2 1:20 (380 s): the domain is never shorter than the last sample
    expect([...ko.matchAll(/class="pfilm__rl"/g)]).toHaveLength(2);
    const short = buildFightTimeline(SAMPLES_ICONS.slice(0, 5), 201, 202) as FightTimeline;
    const ko200 = measuredHtml(720, { timeline: short, marks: filmMarks(short), domainSeconds: 200 });
    expect([...ko200.matchAll(/class="pfilm__rl"/g)]).toHaveLength(1);
  });

  it("placa en el borde: KO R2 0:08 → la placa R2 (rect de 26 y su texto) dentro del lienzo, servidor y medido", () => {
    const ko = [...SAMPLES_ICONS.slice(0, 5), sample(2, "4:52", { ssl: 13, tdl: 3, ctrl: 60, sub: 1 }, { ssl: 9, kd: 1 })];
    const t = buildFightTimeline(ko, 201, 202) as FightTimeline;
    expect(t.totalSeconds).toBe(308);
    const over = { timeline: t, marks: filmMarks(t), domainSeconds: 308 };
    const canvases = [...svgs(serverHtml(over)), measuredHtml(288, over), measuredHtml(1100, over)];
    for (const svg of canvases) {
      const width = Number(/viewBox="0 0 (\d+) /.exec(svg)![1]);
      const plates = [
        ...svg.matchAll(/<g class="pfilm__rsep">(?:<line[^>]*>(?:<\/line>)?)?<rect x="([^"]+)"[^>]*width="26"[^>]*>(?:<\/rect>)?<text class="pfilm__rl" x="([^"]+)"[^>]*>R(\d)/g),
      ];
      expect(plates.map((m) => m[3]), `${width}`).toEqual(["1", "2"]);
      for (const [, rx, tx, n] of plates) {
        expect(Number(rx), `R${n} a ${width}`).toBeGreaterThanOrEqual(30);
        expect(Number(rx) + 26, `R${n} a ${width}`).toBeLessThanOrEqual(width - 12);
        expect(Number(tx)).toBeCloseTo(Number(rx) + 13, 6);
      }
    }
  });

  it("ids únicos entre los lienzos de servidor y el medido, y cada url(#…) apunta a su propio lienzo", () => {
    const server = svgs(serverHtml());
    const measured = measuredHtml(1100);
    const all: string[] = [];
    for (const svg of [...server, measured]) {
      const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(id.startsWith("pfilm-14232-")).toBe(true);
      for (const ref of svg.matchAll(/url\(#([^)]+)\)/g)) expect(ids).toContain(ref[1]);
      all.push(...ids);
    }
    expect(new Set(all).size).toBe(all.length);
    FILM_PRESETS.forEach((p, i) => expect(server[i]).toContain(`id="pfilm-14232-${p.name}-`));
    expect(measured).toContain('id="pfilm-14232-m-');
  });

  it("servidor: un lienzo por cada FILM_PRESETS, en su orden, con su clase para alternarlos por CSS", () => {
    const server = svgs(serverHtml());
    expect(server).toHaveLength(FILM_PRESETS.length);
    FILM_PRESETS.forEach((p, i) => {
      expect(server[i]).toContain(`class="pfilm__svg pfilm__svg--${p.name}"`);
      expect(server[i]).toContain(`viewBox="0 0 ${p.box.width} ${p.box.height}"`);
    });
    // all carry the accessible label; CSS shows one, so a reader hears it once
    for (const svg of server) {
      expect(svg).toContain('role="img"');
      expect(svg).toContain('aria-label="Golpes significativos según las muestras de ESPN."');
    }
    // the measured canvas draws at the real width (12 px of text are 12 real px)
    expect(measuredHtml(1100)).toContain(`viewBox="0 0 1100 ${filmBox(1100).height}"`);
    expect(measuredHtml(1100)).toContain('class="pfilm__svg pfilm__svg--m"');
  });

  it("servidor: el HTML de todos los lienzos de 14232 cabe en 64 KB (cuesta un lienzo por tramo)", () => {
    const html = serverHtml();
    expect(Buffer.byteLength(html, "utf8")).toBeLessThan(64 * 1024);
  });

  it("cabezas ●/◆ al final de cada línea, en el último punto (decisión 1: sin cara)", () => {
    const svg = measuredHtml(720);
    const scene = filmScene(T14232, MARKS_14232, { box: filmBox(720), domainSeconds: DOMAIN_14232, hatchFuture: false });
    const r = scene.heads.red!;
    const b = scene.heads.blue!;
    expect(svg).toContain(`<g class="pfilm__head pfilm__head--r" transform="translate(${r.x.toFixed(1)} ${r.y.toFixed(1)})">`);
    expect(svg).toContain(`<g class="pfilm__head pfilm__head--b" transform="translate(${b.x.toFixed(1)} ${b.y.toFixed(1)})">`);
    expect(svg).not.toContain("<image");
    expect(svg).not.toContain("<img");
  });
});

describe("fight-film-chart · la etiqueta d-5", () => {
  it("etiqueta: puntero en (30+398·150/900)/440 con caja de 440 → pointerToSeconds = 150 ± 1", () => {
    const scene = filmScene(T14232, MARKS_14232, { box: filmBox(440), domainSeconds: 900, hatchFuture: false });
    const { geometry, stops, marks } = fightFilmTip(T14232, scene);
    expect(geometry).toMatchObject({ width: 440, padLeft: 30, plotWidth: 398, totalSeconds: 900, padTop: 30 });
    expect(geometry.height).toBe(filmBox(440).height);
    const s = pointerToSeconds((30 + (398 * 150) / 900) / 440, geometry);
    expect(Math.abs(s - 150)).toBeLessThanOrEqual(1);
    // one mark per stop, as fractions of the canvas, at the higher of the two lines
    expect(marks).toHaveLength(stops.length);
    const last = stops.length - 1;
    const top = Math.max(stops[last].red ?? 0, stops[last].blue ?? 0);
    expect(marks[last].x).toBeCloseTo(scene.x(stops[last].seconds) / 440, 3);
    expect(marks[last].y).toBeCloseTo(scene.y(top) / scene.box.height, 3);
    expect(stops[0].label).toMatch(/^R1 · \d:\d\d$/);
  });

  // Codex (3-dic): the hour of each mark lived only in a <title> inside role="img": never read.
  it("con los apellidos, cada parada lleva sus marcas en palabras; sin ellos, como d-5", () => {
    const scene = filmScene(T14232, MARKS_14232, { box: filmBox(440), domainSeconds: 900, hatchFuture: false });
    const names = { red: "Sousa", blue: "Miranda" };
    const plain = fightFilmTip(T14232, scene);
    expect(plain.stops.some((s) => "events" in s)).toBe(false);
    const { stops } = fightFilmTip(T14232, scene, names);
    expect(stops).toHaveLength(plain.stops.length);
    const con = stops.filter((s) => s.events);
    expect(con.length, "14232 tiene marcas: alguna parada debe llevarlas").toBeGreaterThan(0);
    // every mark of the scene is said at its own stop, once
    const dichas = con.flatMap((s) => s.events!);
    expect(dichas).toHaveLength(scene.marks.length);
    for (const m of scene.marks) {
      const stop = stops.find((s) => s.seconds === m.seconds)!;
      expect(stop.events!.join("|")).toContain(`de ${names[m.corner]}`);
    }
    expect(dichas.join(" ")).not.toMatch(/control/i);
  });

  it("fightFilmStopEvents: nombre de la marca, ×n si son varias y de quién", () => {
    const short = buildFightTimeline(SAMPLES_ICONS, 201, 202) as FightTimeline;
    const scene = filmScene(short, filmMarks(short), { box: filmBox(440), domainSeconds: 900, hatchFuture: false });
    const m = scene.marks[0];
    const said = fightFilmStopEvents(scene, { red: "Rojo", blue: "Azul" }, m.seconds);
    const kind = { td: "Derribo", sub: "Intento de sumisión", kd: "Caída (KD)" }[m.kind];
    expect(said[0]).toBe(`${kind}${m.count > 1 ? ` ×${m.count}` : ""} de ${m.corner === "red" ? "Rojo" : "Azul"}`);
    expect(fightFilmStopEvents(scene, { red: "Rojo", blue: "Azul" }, -1)).toEqual([]);
  });

  it("KO a 200 s: el eje acaba en 200 y el borde derecho cae en la parada de 200 s", () => {
    const short = buildFightTimeline(SAMPLES_ICONS.slice(0, 5), 201, 202) as FightTimeline;
    expect(short.totalSeconds).toBe(130);
    const scene = filmScene(short, filmMarks(short), { box: filmBox(440), domainSeconds: 200, hatchFuture: false });
    const { geometry, stops } = fightFilmTip(short, scene);
    expect(geometry.totalSeconds).toBe(200);
    const at = pointerToSeconds(1, geometry);
    expect(at).toBe(200);
    // the last sample (130 s) is the closest stop: nothing is made up after it
    expect(stops[nearestFilmStop(stops, at)].seconds).toBe(130);
    const ko = buildFightTimeline([...SAMPLES_ICONS.slice(0, 5), sample(1, "1:40", { ssl: 14 }, { ssl: 9 })], 201, 202) as FightTimeline;
    const sceneKo = filmScene(ko, filmMarks(ko), { box: filmBox(440), domainSeconds: 200, hatchFuture: false });
    const tipKo = fightFilmTip(ko, sceneKo);
    expect(tipKo.stops[nearestFilmStop(tipKo.stops, pointerToSeconds(1, tipKo.geometry))].seconds).toBe(200);
  });
});

describe("fight-film-chart · la isla d-5", () => {
  const island = leer("src/components/fight/film-chart-interactive.tsx");
  const chart = leer("src/components/fight/fight-film-chart.tsx");

  it("FightTimeline intacto: FilmChartInteractive sin drawSelector anima '.film__lines'", () => {
    expect(island).toMatch(/drawSelector = "\.film__lines"/);
    expect(island).toMatch(/drawSelector\?: string/);
    // fight-timeline.tsx does not pass it
    expect(leer("src/components/fight/fight-timeline.tsx")).not.toContain("drawSelector");
  });

  it("la ficha le pasa '.pfilm__lines' y monta la isla UNA vez, alrededor de los lienzos", () => {
    expect(chart).toContain('drawSelector=".pfilm__lines"');
    expect(chart.match(/<FilmChartInteractive\b/g)).toHaveLength(1);
    expect(chart.startsWith('"use client";')).toBe(true);
  });

  it("el lienzo se mide como la maqueta: useLayoutEffect + ResizeObserver, como mucho cada 120 ms", () => {
    expect(chart).toContain("useLayoutEffect(");
    expect(chart).toContain("new ResizeObserver(");
    expect(chart).toMatch(/RESIZE_MS = 120\b/);
    expect(chart).not.toMatch(/Math\.random|Date\.now|new Date/);
  });

  it("la isla busca el grupo al entrar en pantalla (el lienzo medido sustituye al del servidor) y avisa al acabar", () => {
    // the lookup happens inside the observer callback, not when the effect runs
    const io = island.slice(island.indexOf("new IntersectionObserver("));
    expect(io.slice(0, io.indexOf("io.observe(root)"))).toContain("drawTarget(root, drawSelector)");
    // and it picks the canvas that is laid out (CSS hides the other preset)
    expect(island).toMatch(/function drawTarget[\s\S]*querySelectorAll[\s\S]*getClientRects\(\)/);
    expect(island).toContain("data-drawing");
  });

  // Codex (3-dic): switched on after mounting, reduced motion still let the 1,1 s draw run.
  it("movimiento reducido activado tarde: se mira justo antes de animar, se escucha el cambio y se para; al desmontar, todo fuera", () => {
    const io = island.slice(island.indexOf("new IntersectionObserver("));
    const callback = io.slice(0, io.indexOf(".animate("));
    expect(callback, "la preferencia no se vuelve a leer antes de animar").toContain("if (reducedMotion()) return;");
    expect(island).toMatch(/addEventListener\?\.\("change", onMotionChange\)/);
    const onChange = island.slice(island.indexOf("const onMotionChange"));
    expect(onChange.slice(0, onChange.indexOf("};"))).toMatch(/io\.disconnect\(\);[\s\S]*draw\?\.cancel\(\);/);
    const cleanup = island.slice(island.indexOf("return () => {", island.indexOf("onMotionChange")));
    const body = cleanup.slice(0, cleanup.indexOf("}, [drawSelector]);"));
    for (const step of ["io.disconnect()", 'removeEventListener?.("change", onMotionChange)', "draw?.cancel()", "stopDrawing()"]) {
      expect(body, `al desmontar falta ${step}`).toContain(step);
    }
  });

  it("el pulso de las cabezas late UNA vez, al acabar el dibujo: cuelga de [data-drawn], que pone la isla al terminar", () => {
    const css = leer("src/app/retransmision.css");
    const block = css.slice(css.indexOf("/* d-14 · la película de la ficha"), css.indexOf("/* fin d-14"));
    const rules = [...block.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const pulsing = rules.filter(([, , body]) => /animation:\s*pfilm-pulse/.test(body));
    expect(pulsing.length).toBeGreaterThan(0);
    for (const [, sel] of pulsing) {
      // never on «not drawing» (that matched the server HTML and every canvas swap)
      expect(sel).not.toContain(":not(");
      for (const one of sel.split(",")) expect(one.trim(), one).toMatch(/\[data-drawn\][\s\S]*\.pfilm__pulse$/);
    }
    // the island sets it only when the draw has FINISHED (and never with reduced motion: it never draws)
    const io = island.slice(island.indexOf("new IntersectionObserver("), island.indexOf("io.observe(root)"));
    expect(io).toMatch(/\.finished\.then\(\s*[\s\S]*data-drawn/);
    expect(island.indexOf("reducedMotion()")).toBeLessThan(island.indexOf("data-drawn"));
    // the server markup never carries it: nothing pulses before the draw
    expect(serverHtml()).not.toContain("data-drawn");
  });
});
