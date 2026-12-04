"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { FilmChartInteractive, type FilmStopMark } from "@/components/fight/film-chart-interactive";
import {
  FILM_KIND_NAME,
  FILM_PLATE_WIDTH,
  FILM_PRESETS,
  FILM_SUB_PATH,
  FILM_TD_PATH,
  filmBox,
  filmScene,
  type FilmBox,
  type FilmScene,
  type FilmSceneMark,
} from "@/lib/film-geometry";
import { filmMmss, type FilmMark, type FilmMarkKind } from "@/lib/film-marks";
import { buildFilmTipStops, type FilmTipGeometry, type FilmTipStop } from "@/lib/film-tip";
import { periodForSeconds, timelinePointLabel, type FightTimeline } from "@/lib/fight-timeline";

// d-14 (d14-4) · «La película» of /fights/[id], the canvas (mock-up
// final/v2/directo.html, buildFilm). The server piece (fight-film.tsx) writes
// the scoreboard, the legend and the note; this one draws the chart.
//
// Like the mock-up, the SVG is drawn at the REAL width of the column
// (W = clientWidth, H = W·0,52 within 220-270: lib/film-geometry.ts), so its
// 12 px text is 12 real px at any width. The server cannot measure, so until
// the client mounts it paints one canvas per band of column widths
// (FILM_PRESETS, lib/film-geometry.ts) and the CSS shows the one of the band
// (@container on .pfilm__chart, so a classic scrollbar or the grip beside it
// count): stretched to the column, its text reads 12-15 real px before
// hydrating. (Two canvases, 360 and 720, gave 9,8 px at 640 and 19,6 at 639.)
// The server HTML and the first client render are the same (no hydration
// mismatch). After mounting, a layout effect
// measures the column and paints ONE canvas; a ResizeObserver redraws it (at
// most every 120 ms, as the mock-up's resize). Its height is the CSS's
// (height:auto from the viewBox), never fed back into the width: no loop.
//
// The fight is over (decision 3 of the owner, 3-dic-2026): no hatched future,
// no «now» line, the X axis ends at the official end (domainSeconds) and only
// the rounds fought get a plate. The ends of the lines are a red ● and a blue
// ◆, as v2 (decision 1): the faces live in the scoreboard and the legend.
//
// d-5 stays: the island (film-chart-interactive.tsx) wraps the canvases ONCE,
// so swapping the presets for the measured canvas never remounts it nor
// replays the draw; it draws `.pfilm__lines` and shows the label.
//
// House words (decision 5): the bands are «Agarre de X», never «control».

const RESIZE_MS = 120;

export type FightFilmChartProps = {
  timeline: FightTimeline;
  /** The marks already capped for the fight page (fichaFilmMarks). */
  marks: FilmMark[];
  /** Surnames, as the scoreboard shows them. */
  names: { red: string; blue: string };
  /** The X axis: the official end of the fight in seconds (fichaFilmDomain). */
  domainSeconds: number;
  /** Round plates: the official round of the record (fichaFilmRounds). */
  roundsFought?: number | null;
  /** The chart's accessible label (fichaFilmLabel). */
  label: string;
  /** Prefix of the SVG ids; unique on the page. */
  uid: string;
};

/** A server canvas (FILM_PRESETS[].name, e.g. "w563") or the measured one ("m"). */
export type FightFilmVariant = string;

/**
 * What happened at a stop, in words: the marks the scene drew at that second
 * («Derribo de Sousa», «Intento de sumisión ×2 de Miranda»), in the scene's
 * order. A screen reader and the keyboard reach them through the label: the
 * <title> of a glyph inside a role="img" svg is never read (Codex, 3-dic).
 */
export function fightFilmStopEvents(scene: FilmScene, names: { red: string; blue: string }, seconds: number): string[] {
  return scene.marks
    .filter((m) => m.seconds === seconds)
    .map((m) => `${FILM_KIND_NAME[m.kind]}${m.count > 1 ? ` ×${m.count}` : ""} de ${names[m.corner]}`);
}

/** The label's stops and where each sits on a canvas, plus the geometry the island needs. */
export function fightFilmTip(
  timeline: FightTimeline,
  scene: FilmScene,
  /** With the surnames, each stop carries its marks in words (fightFilmStopEvents). */
  names?: { red: string; blue: string },
): {
  stops: FilmTipStop[];
  marks: FilmStopMark[];
  geometry: FilmTipGeometry & { height: number; padTop: number; plotHeight: number };
} {
  const { box, plot } = scene;
  const plain = buildFilmTipStops(timeline.red.points, timeline.blue.points, (s) =>
    timelinePointLabel(s, periodForSeconds(s)),
  );
  const stops = names
    ? plain.map((stop) => {
        const events = fightFilmStopEvents(scene, names, stop.seconds);
        return events.length > 0 ? { ...stop, events } : stop;
      })
    : plain;
  const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
  const marks = stops.map((stop) => ({
    x: round4(scene.x(stop.seconds) / box.width),
    y: round4(scene.y(Math.max(stop.red ?? 0, stop.blue ?? 0)) / box.height),
  }));
  return {
    stops,
    marks,
    geometry: {
      width: box.width,
      height: box.height,
      padLeft: plot.left,
      padTop: plot.top,
      plotWidth: plot.width,
      plotHeight: plot.height,
      totalSeconds: scene.domain,
    },
  };
}

function Glyph({ kind, x, y }: { kind: FilmMarkKind; x: number; y: number }): ReactNode {
  const at = `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
  if (kind === "td") {
    return (
      <>
        <path className="pfilm__halo" d={FILM_TD_PATH} transform={at} fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={FILM_TD_PATH} transform={at} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  }
  if (kind === "sub") {
    return (
      <g transform={at}>
        <rect className="pfilm__halo-fill" x="-5.6" y="-6.4" width="11.2" height="12.6" rx="2" />
        <path d={FILM_SUB_PATH} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <rect x="-3.9" y="-.8" width="7.8" height="5.6" rx="1" fill="currentColor" />
      </g>
    );
  }
  return (
    <g transform={at}>
      <circle className="pfilm__halo" r="8.5" fill="none" strokeWidth="4.5" />
      <circle r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </g>
  );
}

/**
 * One canvas of the film, already laid out (no hooks): the two server presets
 * and the measured canvas are this same drawing at different boxes.
 */
export function FightFilmSvg({
  scene,
  names,
  uid,
  variant,
  label,
}: {
  scene: FilmScene;
  names: { red: string; blue: string };
  uid: string;
  variant: FightFilmVariant;
  label: string;
}) {
  const { box, plot } = scene;
  const id = `${uid}-${variant}`;

  const markNode = (m: FilmSceneMark) => {
    const corner = m.corner === "red" ? "r" : "b";
    const title = `${FILM_KIND_NAME[m.kind]}${m.count > 1 ? ` ×${m.count}` : ""} de ${names[m.corner]} · ${m.clock}`;
    return (
      <g key={m.id} className={`pfilm__fm pfilm__fm--${corner}`} data-mark={m.kind}>
        <title>{title}</title>
        <Glyph kind={m.kind} x={m.gx} y={m.gy} />
        {m.countY != null ? (
          <text className="pfilm__n" x={m.gx.toFixed(1)} y={m.countY.toFixed(1)} textAnchor="middle">
            ×{m.count}
          </text>
        ) : null}
      </g>
    );
  };

  return (
    <svg
      className={`pfilm__svg pfilm__svg--${variant}`}
      viewBox={`0 0 ${box.width} ${box.height}`}
      width={box.width}
      height={box.height}
      role="img"
      aria-label={label}
    >
      <defs>
        {/* the plot, with room for the 2,5 stroke: keeps the lines inside while they draw in */}
        <clipPath id={`${id}-plot`}>
          <rect x={plot.left - 4} y={plot.top - 4} width={plot.width + 8} height={plot.height + 8} />
        </clipPath>
      </defs>

      {/* three rules: 0, the half and the top */}
      {scene.ticks.map((t) => (
        <g key={`y${t.value}`} className="pfilm__grid">
          <line x1={plot.left} x2={plot.right} y1={t.y} y2={t.y} strokeDasharray="2 4" />
          <text x={plot.left - 6} y={t.y + 4} textAnchor="end">
            {t.value}
          </text>
        </g>
      ))}

      {/* round plates ON TOP of the plot, and the separator from R2 on. The
          plate is at r.px: kept inside the plot when the fight ends right
          after a round starts (KO at R2 0:08); the line stays at r.x. */}
      {scene.rounds.map((r) => (
        <g key={`r${r.n}`} className="pfilm__rsep">
          {r.n > 1 ? <line x1={r.x} x2={r.x} y1={plot.top - 22} y2={box.height - 4} strokeWidth="1.2" /> : null}
          <rect x={r.px} y={plot.top - 24} width={FILM_PLATE_WIDTH} height="16" />
          <text className="pfilm__rl" x={r.px + FILM_PLATE_WIDTH / 2} y={plot.top - 12} textAnchor="middle">
            R{r.n}
          </text>
        </g>
      ))}

      {/* grip bands + the two lines (blue first, red on top): what d-5 draws in */}
      <g clipPath={`url(#${id}-plot)`}>
        <g className="pfilm__lines" style={{ transformBox: "view-box", transformOrigin: `${plot.left}px 0` }}>
          {scene.bands.map((band) => (
            <rect
              key={`c-${band.owner}-${band.from}`}
              className={`pfilm__band pfilm__band--${band.owner === "red" ? "r" : "b"}`}
              x={band.x.toFixed(1)}
              y={plot.top}
              width={band.width.toFixed(1)}
              height={plot.height}
              opacity={band.opacity.toFixed(3)}
            >
              <title>{`Agarre de ${names[band.owner]} · ${filmMmss(band.seconds)}`}</title>
            </rect>
          ))}
          {scene.lines.blue ? (
            <polyline className="pfilm__line pfilm__line--b" points={scene.lines.blue} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="7 4" />
          ) : null}
          {scene.lines.red ? (
            <polyline className="pfilm__line pfilm__line--r" points={scene.lines.red} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          ) : null}
        </g>
      </g>

      {/* marks on the line, at the sample that brought them */}
      {scene.marks.map(markNode)}

      {/* the ends: a blue ◆ and a red ●, each with its (one-shot, CSS) pulse */}
      {scene.heads.blue ? (
        <g className="pfilm__head pfilm__head--b" transform={`translate(${scene.heads.blue.x.toFixed(1)} ${scene.heads.blue.y.toFixed(1)})`}>
          <circle className="pfilm__pulse" r="6" fill="none" strokeWidth="2" />
          <rect x="-4.5" y="-4.5" width="9" height="9" transform="rotate(45)" />
        </g>
      ) : null}
      {scene.heads.red ? (
        <g className="pfilm__head pfilm__head--r" transform={`translate(${scene.heads.red.x.toFixed(1)} ${scene.heads.red.y.toFixed(1)})`}>
          <circle className="pfilm__pulse" r="6" fill="none" strokeWidth="2" />
          <circle r="5" />
        </g>
      ) : null}
    </svg>
  );
}

export function FightFilmChart({ timeline, marks, names, domainSeconds, roundsFought, label, uid }: FightFilmChartProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  // null until the client measures the column: the server's presets.
  const [width, setWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      // a hidden column measures 0: keep what is drawn until it has a width
      if (w > 0) setWidth((prev) => (prev != null && filmBox(prev).width === filmBox(w).width ? prev : w));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(measure, RESIZE_MS);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  const scene = (box: FilmBox) => filmScene(timeline, marks, { box, domainSeconds, roundsFought, hatchFuture: false });
  const measured = width != null ? scene(filmBox(width)) : null;
  const presets = measured ? [] : FILM_PRESETS.map((p) => ({ name: p.name, scene: scene(p.box) }));
  // The island needs ONE geometry; until measuring (no pointer can reach it
  // before hydration anyway) it is the widest preset's.
  const tip = fightFilmTip(timeline, measured ?? presets[presets.length - 1].scene, names);

  return (
    <div ref={boxRef} className="pfilm__chart">
      <FilmChartInteractive
        stops={tip.stops}
        marks={tip.marks}
        geometry={tip.geometry}
        redName={names.red}
        blueName={names.blue}
        drawSelector=".pfilm__lines"
      >
        {measured ? (
          <FightFilmSvg scene={measured} names={names} uid={uid} variant="m" label={label} />
        ) : (
          presets.map((p) => (
            <FightFilmSvg key={p.name} scene={p.scene} names={names} uid={uid} variant={p.name} label={label} />
          ))
        )}
      </FilmChartInteractive>
    </div>
  );
}
