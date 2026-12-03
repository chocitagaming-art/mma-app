"use client";

import { ChevronDown } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";

import {
  diamondPoints,
  estimateLabelPlate,
  RADAR_GEOMETRY,
  RADAR_RING_TICKS,
  RADAR_RINGS,
  radarHitWedge,
  radarLabelLayout,
  radarRingPoints,
  radarRingTick,
  radarShapePoints,
  radarVertex,
  type RadarView,
  type SkillAxes,
} from "@/lib/skill-radar";

// d-4 · Skill radar with the new design (final/pelea.html §17, retransmision.css
// §17 .rdr). One block: the pentagon (web, two shapes, vertices, the biggest
// gap) and the mirrored table, both drawn from the same `view.axes`.
//
// Hydration: the server and the first client render paint the FINAL frame
// (whole shapes, full bars). The entrance only plays in the browser, after
// mount, when the block first enters the viewport (IntersectionObserver), with
// the Web Animations API (element.animate): no class for React to fight over,
// and fill "backwards" so the CSS rest state rules again when it ends.
// Nothing plays under prefers-reduced-motion, nor when the block is already on
// screen at mount (it would flash from the final frame back to the start).
//
// The 1.1 s growth of the shapes breaks the ≤ 500 ms rule of DESIGN.md on
// purpose: the owner chose this one authored moment (3-dic-2026).

const EASE = "cubic-bezier(0.16,1,0.3,1)";

// What each axis measures (lib/queries/skill-radar.ts), in plain words.
const AXIS_MEASURES: Record<keyof SkillAxes, string> = {
  striking: "golpes significativos por minuto, puntería y knockdowns",
  grappling: "derribos, su acierto, intentos de sumisión y tiempo de control",
  defense: "golpes y derribos que evita, y lo poco que encaja",
  experience: "peleas en la UFC, minutos en la jaula y combates por el título",
  cardio: "minutos totales y lo que duran de media sus peleas",
};

type Plate = { x: number; y: number; width: number; height: number };

function reducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

/** The mock-up's entrance: web, blue shape, red shape, vertices, gap bar, values axis by axis, table bars. */
function playIntro(root: HTMLElement) {
  const run = (el: Element | null, frames: Keyframe[], duration: number, delay: number) => {
    if (!el || typeof (el as HTMLElement).animate !== "function") return;
    (el as HTMLElement).animate(frames, { duration, delay, easing: EASE, fill: "backwards" });
  };
  const fade: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
  const grow: Keyframe[] = [
    { transform: "scale(0.06)", opacity: 0 },
    { transform: "scale(1)", opacity: 1 },
  ];

  run(root.querySelector(".rdr__svg .web"), fade, 500, 0);
  run(root.querySelector(".rdr__svg .ser--b"), grow, 1100, 180);
  run(root.querySelector(".rdr__svg .ser--r"), grow, 1100, 380);
  run(root.querySelector(".rdr__svg .mk"), fade, 360, 1150);
  const gap = root.querySelector<SVGLineElement>(".rdr__svg .gap");
  if (gap) {
    const len = gap.dataset.len ?? "200";
    run(gap, [{ strokeDashoffset: len }, { strokeDashoffset: "0" }], 700, 1350);
  }
  root.querySelectorAll(".rdr__svg .axv").forEach((el, i) => run(el, fade, 420, 650 + i * 70));
  root.querySelectorAll(".rdr__bar i").forEach((el) => {
    const row = el.closest<HTMLElement>(".rdr__r");
    const delay = Number(row?.dataset.i ?? 0) * 60;
    run(el, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 900, delay);
  });
}

export function SkillRadarFigure({ view }: { view: RadarView }) {
  const { axes, maxIndex, red, blue, hasRed, hasBlue } = view;
  const total = axes.length;
  const { width, height, cx, cy } = RADAR_GEOMETRY;

  const rootRef = useRef<HTMLDivElement>(null);
  const maxLabelRef = useRef<SVGTextElement>(null);
  const [on, setOn] = useState<number | null>(null);

  const maxLayout = maxIndex != null ? radarLabelLayout(maxIndex, total) : null;
  const [plate, setPlate] = useState<Plate | null>(() =>
    maxIndex != null && maxLayout
      ? estimateLabelPlate(axes[maxIndex].label, maxLayout.x, maxLayout.yName, maxLayout.anchor)
      : null,
  );

  // The ink plate behind the biggest-gap label: measured once the fonts are in.
  useEffect(() => {
    const measure = () => {
      const text = maxLabelRef.current;
      if (!text) return;
      try {
        const box = text.getBBox();
        if (box.width === 0) return;
        setPlate({ x: box.x - 7, y: box.y - 3, width: box.width + 14, height: box.height + 5 });
      } catch {
        // not rendered (display: none): keep the estimate
      }
    };
    measure();
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) measure();
    });
    return () => {
      alive = false;
    };
  }, [maxIndex]);

  // The entrance, once, when the block first enters the viewport.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || reducedMotion() || !("IntersectionObserver" in window)) return;
    let first = true;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (first) {
          first = false;
          // Already on screen at mount: the final frame stays, no flash back.
          if (visible) io.disconnect();
          return;
        }
        if (visible) {
          io.disconnect();
          playIntro(root);
        }
      },
      { threshold: 0, rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  const redValues = axes.map((axis) => axis.red);
  const blueValues = axes.map((axis) => axis.blue);
  const shapeOrigin: CSSProperties = { transformOrigin: `${cx}px ${cy}px` };

  const gap =
    maxIndex != null
      ? (() => {
          const a = radarVertex(maxIndex, total, axes[maxIndex].red);
          const b = radarVertex(maxIndex, total, axes[maxIndex].blue);
          const len = Math.hypot(a.x - b.x, a.y - b.y).toFixed(1);
          return { a, b, len };
        })()
      : null;

  return (
    <div className="rdr" ref={rootRef} data-on={on ?? undefined}>
      <figure className="rdr__fig">
        <div className="rdr__svg" role="img" aria-label={view.ariaLabel}>
          <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
            <g className="web">
              {RADAR_RINGS.map((level) => (
                <polygon
                  key={level}
                  className={`rg${level === 50 ? " rg--50" : level === 100 ? " rg--100" : ""}`}
                  points={radarRingPoints(level, total)}
                />
              ))}
              {axes.map((axis, i) => {
                const end = radarVertex(i, total, 100);
                return (
                  <line
                    key={axis.key}
                    className={on === i ? "sp on" : "sp"}
                    x1={cx}
                    y1={cy}
                    x2={end.x.toFixed(1)}
                    y2={end.y.toFixed(1)}
                  />
                );
              })}
              {RADAR_RING_TICKS.map((level) => {
                const tick = radarRingTick(level, total);
                return (
                  <text key={level} className="tk" textAnchor="middle" x={tick.x} y={tick.y}>
                    {level}
                  </text>
                );
              })}
            </g>

            {/* Blue solid underneath, red dashed on top. */}
            {hasBlue ? (
              <g className="ser ser--b" style={shapeOrigin}>
                <polygon className="ab" points={radarShapePoints(blueValues)} />
              </g>
            ) : null}
            {hasRed ? (
              <g className="ser ser--r" style={shapeOrigin}>
                <polygon className="ar" points={radarShapePoints(redValues)} />
              </g>
            ) : null}

            {gap ? (
              <line
                className="gap"
                x1={gap.a.x.toFixed(1)}
                y1={gap.a.y.toFixed(1)}
                x2={gap.b.x.toFixed(1)}
                y2={gap.b.y.toFixed(1)}
                data-len={gap.len}
                style={{ strokeDasharray: gap.len }}
              />
            ) : null}

            <g className="mk">
              {hasBlue
                ? axes.map((axis, i) => {
                    if (axis.blue == null) return null;
                    const p = radarVertex(i, total, axis.blue);
                    return (
                      <polygon
                        key={axis.key}
                        className={on === i ? "mb on" : "mb"}
                        data-i={i}
                        points={diamondPoints(p.x, p.y)}
                      />
                    );
                  })
                : null}
              {hasRed
                ? axes.map((axis, i) => {
                    if (axis.red == null) return null;
                    const p = radarVertex(i, total, axis.red);
                    return (
                      <circle
                        key={axis.key}
                        className={on === i ? "mr on" : "mr"}
                        data-i={i}
                        cx={p.x.toFixed(1)}
                        cy={p.y.toFixed(1)}
                        r={6}
                      />
                    );
                  })
                : null}
            </g>

            {axes.map((axis, i) => {
              const layout = radarLabelLayout(i, total);
              const isMax = i === maxIndex;
              const cls = ["ax", isMax ? "mx" : "", on === i ? "on" : ""].filter(Boolean).join(" ");
              return (
                <g key={axis.key} className={cls} data-i={i}>
                  <g className="axv" style={{ "--d": `${i * 70}ms` } as CSSProperties}>
                    {isMax && plate ? (
                      <rect x={plate.x} y={plate.y} width={plate.width} height={plate.height} />
                    ) : null}
                    <text
                      ref={isMax ? maxLabelRef : undefined}
                      className="lab"
                      x={layout.x}
                      y={layout.yName}
                      textAnchor={layout.anchor}
                    >
                      {axis.label}
                    </text>
                    <text className="val" x={layout.x} y={layout.yValue} textAnchor={layout.anchor}>
                      <tspan className="r">{axis.red ?? "—"}</tspan>
                      <tspan className="s"> · </tspan>
                      <tspan className="b">{axis.blue ?? "—"}</tspan>
                    </text>
                  </g>
                </g>
              );
            })}

            {/* One wedge per axis: the pointer lights an axis from the chart; a tap toggles it. */}
            {axes.map((axis, i) => (
              <polygon
                key={axis.key}
                className="hit"
                data-i={i}
                points={radarHitWedge(i, total)}
                onPointerEnter={(e) => {
                  if (e.pointerType === "mouse") setOn(i);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === "mouse") setOn(null);
                }}
                onClick={() => setOn((cur) => (cur === i ? null : i))}
              />
            ))}
          </svg>
        </div>
        <figcaption className="rdr__key">
          {hasRed ? (
            <span className="rdr__lg rdr__lg--r">
              <svg viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <line x1="1" y1="7" x2="39" y2="7" />
                <circle cx="20" cy="7" r="5" />
              </svg>
              {red.short} · discontinua
            </span>
          ) : null}
          {hasBlue ? (
            <span className="rdr__lg rdr__lg--b">
              <svg viewBox="0 0 40 14" aria-hidden="true" focusable="false">
                <line x1="1" y1="7" x2="39" y2="7" />
                <rect x="15" y="2" width="10" height="10" transform="rotate(45 20 7)" />
              </svg>
              {blue.short} · continua
            </span>
          ) : null}
        </figcaption>
      </figure>

      <div className="rdr__side">
        <div
          className="rdr__t"
          role="table"
          aria-label={`Percentiles frente a su división: ${red.name} a la izquierda, ${blue.name} a la derecha`}
        >
          <div className="rdr__h" role="row">
            <span className="l" role="columnheader">
              {red.short}
            </span>
            <span className="c" role="columnheader">
              Percentil
            </span>
            <span className="r" role="columnheader">
              {blue.short}
            </span>
          </div>
          {axes.map((axis, i) => {
            const cls = ["rdr__r", i === maxIndex ? "max" : "", on === i ? "on" : ""].filter(Boolean).join(" ");
            return (
              <div
                key={axis.key}
                className={cls}
                role="row"
                tabIndex={0}
                data-i={i}
                style={{ "--d": `${i * 60}ms` } as CSSProperties}
                onMouseEnter={() => setOn(i)}
                onMouseLeave={() => setOn(null)}
                onFocus={() => setOn(i)}
                onBlur={() => setOn(null)}
              >
                <span
                  className={axis.redAdv ? "rdr__bar l adv" : "rdr__bar l"}
                  style={{ "--w": (axis.red ?? 0) / 100 } as CSSProperties}
                  aria-hidden="true"
                >
                  <i />
                </span>
                <span className={axis.redLead ? "rdr__v l adv" : "rdr__v l"} role="cell">
                  {axis.red ?? "—"}
                </span>
                <span className="rdr__k" role="rowheader">
                  {axis.label}
                  {axis.note ? <small>{axis.note}</small> : null}
                </span>
                <span className={axis.blueLead ? "rdr__v r adv" : "rdr__v r"} role="cell">
                  {axis.blue ?? "—"}
                </span>
                <span
                  className={axis.blueAdv ? "rdr__bar r adv" : "rdr__bar r"}
                  style={{ "--w": (axis.blue ?? 0) / 100 } as CSSProperties}
                  aria-hidden="true"
                >
                  <i />
                </span>
              </div>
            );
          })}
        </div>
        {view.percentile ? (
          <p className="rdr__pct">
            <b>Percentil, en sencillo:</b> {view.percentile}
          </p>
        ) : null}
        <details className="rdr__more">
          <summary>
            Qué mide cada eje <ChevronDown className="ico" aria-hidden="true" />
          </summary>
          <dl>
            {axes.map((axis) => (
              <Fragment key={axis.key}>
                <dt>{axis.label}</dt>
                <dd>{AXIS_MEASURES[axis.key]}</dd>
              </Fragment>
            ))}
          </dl>
        </details>
      </div>
    </div>
  );
}
