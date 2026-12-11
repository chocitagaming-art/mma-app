import { radarAxisPoint, radarPoint, radarPolygonPoints } from "@/lib/skill-radar";

// d-7 «A + C» (T3, Op-AC-foco-y-esquinas §3): the fighter page's percentiles as
// a radar, next to the bars. His pentagon in red (filled, the side of the
// fighter) against the division's 50th percentile in blue, dashed (the
// reference: 50 on the five axes, nothing to compute), over a frame at 100.
//
// The geometry is lib/skill-radar.ts's (radarPoint, radarAxisPoint,
// radarPolygonPoints), untouched: that file also draws the fight's radar of
// /fights and /enfrentamiento. Only the box is the mock-up's: 300 × 300,
// centre (150, 150), radius 110.
//
// A server component: no state, no pointer. Colours from the tokens, in
// ficha-ac-rendimiento.css (all under .ficha). No <li> in here: the page
// counts the five rows of the bars (e2e/ficha-retransmision.spec.ts).

export const PERCENTILE_RADAR = { size: 300, cx: 150, cy: 150, radius: 110 } as const;

export type PercentileAxis = { key: string; label: string; value: number };

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Where an axis name goes (the mock-up's places): above the top axis, inside
 *  the box on the two sides, under the two bottom ones. */
function labelAt(index: number, total: number) {
  const { cx, cy } = PERCENTILE_RADAR;
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / total;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (s < -0.9) {
    const p = radarAxisPoint(index, total, cx, cy, 122);
    return { x: p.x, y: p.y, anchor: "middle" as const };
  }
  // the side axes (±18°: |cos| 0.95); the bottom two (±54° from the bottom:
  // |cos| 0.59) go under their vertex, not beside it
  if (Math.abs(c) > 0.8) {
    const p = radarAxisPoint(index, total, cx, cy, 124);
    return { x: p.x, y: p.y - 4, anchor: c > 0 ? ("end" as const) : ("start" as const) };
  }
  const p = radarAxisPoint(index, total, cx, cy, 139);
  return { x: p.x, y: p.y, anchor: "middle" as const };
}

export function PercentileRadar({ axes, divisionLabel }: { axes: PercentileAxis[]; divisionLabel: string }) {
  const { size, cx, cy, radius } = PERCENTILE_RADAR;
  const total = axes.length;
  const values = axes.map((axis) => axis.value);
  const ring = (level: number) => radarPolygonPoints(axes.map(() => level), cx, cy, radius);
  const spokes = axes
    .map((_, index) => {
      const end = radarAxisPoint(index, total, cx, cy, radius);
      return `M${cx} ${cy} ${round2(end.x)} ${round2(end.y)}`;
    })
    .join("");
  // What the shapes mean, not the figures: the list beside it (rendimiento.tsx,
  // ol.pctl__list) already reads the five percentiles, and saying them here too
  // made a screen reader hear them twice.
  const label = `Radar de percentiles: el pentágono rojo es el suyo y el azul, el percentil 50 de su división (${divisionLabel}); las cifras están en la lista`;

  return (
    <svg className="prad" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <polygon className="prad__frame" points={ring(100)} />
      <polygon className="prad__p50" points={ring(50)} />
      <path className="prad__spokes" d={spokes} />
      <polygon className="prad__own" points={radarPolygonPoints(values, cx, cy, radius)} />
      {axes.map((axis, index) => {
        const vertex = radarPoint(index, total, axis.value, cx, cy, radius);
        return (
          <rect
            key={axis.key}
            className="prad__dot"
            x={round2(vertex.x - 4)}
            y={round2(vertex.y - 4)}
            width="8"
            height="8"
          />
        );
      })}
      {axes.map((axis, index) => {
        const at = labelAt(index, total);
        return (
          <text key={axis.key} className="prad__lbl" x={round2(at.x)} y={round2(at.y)} textAnchor={at.anchor}>
            {axis.label.toLocaleUpperCase("es")}
          </text>
        );
      })}
    </svg>
  );
}
