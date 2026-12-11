import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PERCENTILE_RADAR, PercentileRadar } from "@/components/fighter/percentile-radar";
import { radarPolygonPoints } from "@/lib/skill-radar";

// d-7 «A + C» (T3, Op-AC-foco-y-esquinas §3): the fighter page's percentiles as
// a radar. His red pentagon against the blue dashed one of the division's 50th
// percentile (constant: 50 on the five axes), over a frame at 100. The geometry
// is lib/skill-radar.ts's (radarPolygonPoints / radarPoint), untouched; only the
// box is the mock-up's (300 × 300, radius 110).

const AXES = [
  { key: "striking", label: "Golpeo", value: 73 },
  { key: "grappling", label: "Grappling", value: 79 },
  { key: "defense", label: "Defensa", value: 41 },
  { key: "experience", label: "Experiencia", value: 97 },
  { key: "cardio", label: "Cardio", value: 57 },
];

const render = (axes = AXES) =>
  renderToStaticMarkup(createElement(PercentileRadar, { axes, divisionLabel: "Peso ligero" }));
const points = (html: string, cls: string) => html.match(new RegExp(`class="${cls}"[^>]*points="([^"]+)"`))?.[1];

describe("PercentileRadar", () => {
  const { cx, cy, radius } = PERCENTILE_RADAR;

  it("🔴 the mock-up's box: a 300 × 300 image whose label says what the shapes mean, WITHOUT the figures", () => {
    // The list beside it (rendimiento.tsx, ol.pctl__list) already reads the five
    // percentiles: the radar repeating them made a screen reader hear them twice.
    const html = render();
    expect(html).toMatch(/^<svg class="prad" viewBox="0 0 300 300" role="img"/);
    expect(html).toContain(
      'aria-label="Radar de percentiles: el pentágono rojo es el suyo y el azul, el percentil 50 de su división (Peso ligero); las cifras están en la lista"',
    );
    const label = html.match(/aria-label="([^"]*)"/)?.[1] ?? "";
    for (const axis of AXES) expect(label).not.toContain(String(axis.value));
  });

  it("🔴 his pentagon: 5 vertices on lib/skill-radar.ts's geometry, a square on each", () => {
    const html = render();
    expect(points(html, "prad__own")).toBe(radarPolygonPoints([73, 79, 41, 97, 57], cx, cy, radius));
    // the mock-up's first vertex: golpeo 73 → (150, 69.7)
    expect(points(html, "prad__own")).toMatch(/^150,69\.7 /);
    expect(html.match(/class="prad__dot"/g)).toHaveLength(5);
    expect(html).toContain('<rect class="prad__dot" x="146" y="65.7" width="8" height="8"');
  });

  it("🔴 the 50th percentile: the blue pentagon with its five radii at 50, and the frame at 100", () => {
    const html = render();
    expect(points(html, "prad__p50")).toBe(radarPolygonPoints([50, 50, 50, 50, 50], cx, cy, radius));
    expect(points(html, "prad__p50")).toMatch(/^150,95 /);
    expect(points(html, "prad__frame")).toBe(radarPolygonPoints([100, 100, 100, 100, 100], cx, cy, radius));
    expect(html.match(/class="prad__p50"/g)).toHaveLength(1);
  });

  it("🔴 the axis names sit where the mock-up puts them (none on top of a vertex)", () => {
    const html = render();
    const at = (name: string) => {
      const m = html.match(new RegExp(`x="([\\d.]+)" y="([\\d.]+)" text-anchor="(\\w+)">${name}<`));
      return m ? { x: Math.round(Number(m[1])), y: Math.round(Number(m[2])), anchor: m[3] } : null;
    };
    // mock-up: GOLPEO (150,28) middle · GRAPPLING (268,108) end · DEFENSA (232,262)
    // middle · EXPERIENCIA (72,262) middle · CARDIO (34,108) start (±2 px).
    // EXPERIENCIA goes at 68, DEFENSA's mirror: the mock-up's 72 is a hand nudge.
    const near = (got: { x: number; y: number } | null, x: number, y: number) =>
      got !== null && Math.abs(got.x - x) <= 2 && Math.abs(got.y - y) <= 2;
    expect(near(at("GOLPEO"), 150, 28) && at("GOLPEO")?.anchor).toBe("middle");
    expect(near(at("GRAPPLING"), 268, 108) && at("GRAPPLING")?.anchor).toBe("end");
    expect(near(at("DEFENSA"), 232, 262) && at("DEFENSA")?.anchor).toBe("middle");
    expect(near(at("EXPERIENCIA"), 68, 262) && at("EXPERIENCIA")?.anchor).toBe("middle");
    expect(near(at("CARDIO"), 34, 108) && at("CARDIO")?.anchor).toBe("start");
  });

  it("the axis names in capitals, one per axis; no <li> (the page counts the bars' five rows)", () => {
    const html = render();
    for (const name of ["GOLPEO", "GRAPPLING", "DEFENSA", "EXPERIENCIA", "CARDIO"]) expect(html).toContain(`>${name}</text>`);
    expect(html).not.toContain("<li");
  });

  it("out-of-range values are clamped by the shared geometry (no shape outside the frame)", () => {
    const html = render(AXES.map((axis, i) => ({ ...axis, value: i === 0 ? 140 : axis.value })));
    expect(points(html, "prad__own")).toMatch(/^150,40 /);
  });
});
