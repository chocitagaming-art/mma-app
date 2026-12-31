"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

import {
  FILM_SUB_PATH,
  FILM_TD_PATH,
  filmFrame,
  filmKeyTarget,
  filmSpoken,
  playbackAfter,
  playbackOf,
  pulseHeight,
  roundStarts,
  type FilmFrame,
  type FilmModel,
  type FilmPoint,
} from "@/lib/film-player";
import type { FilmCorner } from "@/lib/film-marks";

// [crece-6] The film of /fights/[id] that plays (mock-up the owner picked on
// 31-dic-2026: docs/experiments/2026-12-31-pelicula-wow/index.html): the
// scoreboard, the cage with the two fighters lit by who is landing more, the
// chart that draws itself between them, and the pulse, which is also the bar
// to move along the fight.
//
// Everything on screen comes from filmFrame(model, p) (lib/film-player.ts), so
// the server paints the FINAL picture and playing is only changing `p`. All in
// percentages of the box: nothing is measured, nothing jumps on hydrating.
//
// It never plays by itself: only the button starts it. With reduced motion the
// chart still advances (the reader asked for it), but nothing shakes, zooms or
// ripples (retransmision.css).

/** What the scoreboard's centre says at rest: the official end, or ESPN's live clock (fight-film.tsx). */
export type FilmRestClock = { lead: string; top: string | null; clock: string; note: string | null; small: boolean };

export type FightFilmPlayerProps = {
  model: FilmModel;
  rest: FilmRestClock;
  /** The accessible description of the whole film (fichaFilmLabel). */
  label: string;
  redFigure: ReactNode;
  blueFigure: ReactNode;
};

/** Pixels a finger moves sideways before it is dragging the film. */
const TOUCH_SLOP = 6;

const pct = (n: number) => `${Math.round(n * 1000) / 1000}%`;
const cornerClass = (corner: FilmCorner) => (corner === "red" ? "r" : "b");

export function FilmGlyph({ kind }: { kind: "kd" | "td" | "sub" }) {
  return (
    <svg className="pfilm__gl" viewBox="-10 -10 20 20" aria-hidden="true">
      {kind === "kd" ? (
        <circle className="pfilm__ring" r="7" strokeWidth="3" />
      ) : kind === "td" ? (
        <>
          <path className="pfilm__halo" d={FILM_TD_PATH} fill="none" strokeWidth="6" />
          <path d={FILM_TD_PATH} fill="none" stroke="currentColor" strokeWidth="3" />
        </>
      ) : (
        <g transform="scale(1.4)">
          <rect className="pfilm__halo-fill" x="-5.6" y="-6.4" width="11.2" height="12.6" />
          <path d={FILM_SUB_PATH} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <rect x="-3.9" y="-.8" width="7.8" height="5.6" fill="currentColor" />
        </g>
      )}
    </svg>
  );
}

function Glyphs({ glyphs }: { glyphs: FilmModel["groups"][number]["glyphs"] }) {
  return glyphs.map((g) => (
    <span key={g.kind} className="pfilm__g" data-mark={g.kind}>
      <FilmGlyph kind={g.kind} />
      {g.count > 1 ? <b>×{g.count}</b> : null}
    </span>
  ));
}

function Plot({ model, frame, atEnd }: { model: FilmModel; frame: FilmFrame; atEnd: boolean }) {
  const gradient = useId();
  const x = (s: number) => (s / model.total) * 100;
  const y = (v: number) => (1 - v / model.ymax) * 100;
  const line = (points: readonly FilmPoint[]) =>
    [[0, 0] as FilmPoint, ...points].map(([s, v]) => `${x(s).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const { red, blue } = model.points;
  const last = (points: readonly FilmPoint[]) => points[points.length - 1]?.[0] ?? 0;
  const head = (corner: FilmCorner) => {
    const value = frame[corner];
    if (value == null) return null;
    return (
      <i
        className={`pfilm__head pfilm__head--${cornerClass(corner)}`}
        style={{ left: pct(x(Math.min(frame.t, last(model.points[corner])))), top: pct(y(value)) }}
      />
    );
  };
  return (
    <div className="pfilm__plot">
      {model.ticks.map((v) => (
        <span key={v} className="pfilm__tick" style={{ top: pct(y(v)) }}>
          <b>{v}</b>
        </span>
      ))}
      {roundStarts(model).map((s, i) => (
        <span key={s} className={x(s) > 93 ? "pfilm__rd pfilm__rd--flip" : "pfilm__rd"} data-first={i === 0 || undefined} style={{ left: pct(x(s)) }}>
          <b>R{i + 1}</b>
        </span>
      ))}

      {/* what the film uncovers: the grip, the shade under the red line and the two lines */}
      <div className="pfilm__shown" style={{ clipPath: `inset(-20px ${atEnd ? "-12px" : pct(100 - x(frame.t))} -20px -4px)` }}>
        {model.grips.map((g) => (
          <i
            key={`${g.owner}-${g.from}`}
            className={`pfilm__grip pfilm__grip--${cornerClass(g.owner)}`}
            style={{ left: pct(x(g.from)), width: pct(x(g.to) - x(g.from)) }}
          />
        ))}
        <svg className="pfilm__svg" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop className="pfilm__stop" stopOpacity=".34" />
              <stop className="pfilm__stop" offset="1" stopOpacity="0" />
            </linearGradient>
          </defs>
          {red.length > 0 ? (
            <polygon points={`${line(red)} ${x(last(red)).toFixed(2)},100 0,100`} fill={`url(#${gradient})`} />
          ) : null}
          {blue.length > 0 ? (
            <polyline className="pfilm__line pfilm__line--b" points={line(blue)} fill="none" strokeWidth="3" strokeDasharray="8 5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ) : null}
          {red.length > 0 ? (
            <polyline className="pfilm__line pfilm__line--r" points={line(red)} fill="none" strokeWidth="3.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ) : null}
        </svg>
      </div>

      {/* takedowns and attempts beyond the line; a stack near an edge moves in whole */}
      {model.groups.map((g) => {
        const room = g.glyphs.length * 20;
        const near = g.side === "down" ? y(g.value) : 100 - y(g.value);
        return (
          <span
            key={g.id}
            className={`pfilm__fm pfilm__fm--${cornerClass(g.corner)} pfilm__fm--${g.side}`}
            style={{
              left: pct(x(g.seconds)),
              [g.side === "down" ? "top" : "bottom"]: `min(calc(${pct(near)} + 9px), calc(100% - ${room - (g.side === "down" ? 6 : 14)}px))`,
              opacity: frame.t >= g.seconds ? 1 : 0,
            }}
          >
            <Glyphs glyphs={g.glyphs} />
          </span>
        );
      })}

      {/* each knockdown: a white post and a ring on the line of who scored it, with one ripple */}
      {model.stops.map((s, i) => {
        const points = model.points[s.corner];
        const value = points.filter((p) => p[0] <= s.seconds).pop()?.[1] ?? 0;
        const ripple = i === frame.downs - 1 ? frame.ripple : 1;
        // the ring grows by its size and not by scale(): that thickened its line up to 27 px
        const wave = 19 * (1 + (1 - (1 - ripple) ** 3) * 8);
        return (
          <span
            key={i}
            className={`pfilm__kd pfilm__kd--${cornerClass(s.corner)}`}
            data-mark="kd"
            style={{ left: pct(x(s.seconds)), top: pct(y(value)), opacity: i < frame.downs ? 1 : 0 }}
          >
            <i className="pfilm__wave" style={{ width: wave, height: wave, margin: -wave / 2, opacity: (1 - ripple) * 0.9 }} />
            <i className="pfilm__o" />
          </span>
        );
      })}
      {head("blue")}
      {head("red")}
    </div>
  );
}

function Pulse({ model, p, frame, atEnd }: { model: FilmModel; p: number; frame: FilmFrame; atEnd: boolean }) {
  const x = (seconds: number) => (seconds / model.duration) * 100;
  const at = (t: number) => x(playbackOf(model, t));
  const after = (t: number) => x(playbackAfter(model, t));
  const downs = model.stops.map((s, i) => ({
    ...s,
    // two in the same second hold one after the other
    x: x(playbackOf(model, s.seconds) + model.stops.slice(0, i).filter((o) => o.seconds === s.seconds).length + 0.5),
  }));
  const end = after(model.total);
  return (
    <div className="pfilm__pulse" aria-hidden="true">
      {model.grips.map((g) => (
        <i key={`${g.owner}-${g.from}`} className={`pfilm__pg pfilm__grip--${cornerClass(g.owner)}`} style={{ left: pct(at(g.from)), width: pct(at(g.to) - at(g.from)) }} />
      ))}
      {model.bars.map((b) => {
        const left = after(b.from);
        const opacity = 0.28 + 0.72 * Math.min(1, Math.max(0, (frame.t - b.from) / (b.to - b.from)));
        const box = { left: `calc(${pct(left)} + 1px)`, width: `max(2px, calc(${pct(at(b.to) - left)} - 2px))`, opacity };
        return (["red", "blue"] as const).map((corner) => b[corner] == null ? null : (
          <i
            key={`${corner}-${b.from}`}
            className={`pfilm__q pfilm__q--${cornerClass(corner)}`}
            style={{ ...box, height: `${Math.max(2, Math.round(pulseHeight(b[corner] ?? 0) * 44))}px` }}
          />
        ));
      })}
      {roundStarts(model).map((s, i) => (
        <span key={s} className={at(s) > 93 ? "pfilm__pr pfilm__pr--flip" : "pfilm__pr"} data-first={i === 0 || undefined} style={{ left: pct(at(s)) }}>
          <b>R{i + 1}</b>
        </span>
      ))}
      {model.groups.map((g) => (
        <span key={g.id} className={`pfilm__pm pfilm__fm--${cornerClass(g.corner)}`} style={{ left: pct(at(g.seconds)) }}>
          <Glyphs glyphs={g.glyphs} />
        </span>
      ))}
      {downs.map((d, i) => (
        <span key={i} className="pfilm__pk" style={{ left: pct(d.x) }}>
          {/* the word only where it does not run into the one before */}
          {i === 0 || d.x - downs[i - 1].x > 11 ? <b>Caída</b> : null}
        </span>
      ))}
      {model.finish ? (
        <span
          className={`pfilm__fin${model.finish.winner ? ` pfilm__fin--${cornerClass(model.finish.winner)}` : ""}`}
          style={{ left: `calc(${pct(end)} + 4px)` }}
        >
          {model.finish.short}
        </span>
      ) : null}
      {atEnd ? null : <span className="pfilm__cur" style={{ left: `clamp(3px, ${pct(x(p))}, calc(100% - 3px))` }} />}
    </div>
  );
}

const restSpoken = (rest: FilmRestClock) => [rest.top, [rest.clock, rest.note].filter(Boolean).join(" ")].filter(Boolean).join(", ");

export function FightFilmPlayer({ model, rest, label, redFigure, blueFigure }: FightFilmPlayerProps) {
  // null = at the end: a new live sample then shows up at once, without replaying
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  /** A finger that has touched the bar and has not said yet whether it moves the film or the page. */
  const touch = useRef<{ x: number; dragging: boolean } | null>(null);
  const { duration } = model;
  const p = at == null ? duration : Math.min(at, duration);
  const atEnd = p >= duration;
  const frame = filmFrame(model, p, !playing);
  // a live correction can shorten the film: whoever was past the new end is at the end, and follows the fight again
  if (at != null && at >= duration) setAt(null);

  useEffect(() => {
    if (!playing) return;
    let last: number | null = null;
    let id = 0;
    const tick = (now: number) => {
      // a tab left in the background does not jump ahead when it comes back
      const step = last == null ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      setAt((prev) => (prev == null || prev + step >= duration ? null : prev + step));
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing, duration]);

  // reaching the end stops it (adjusted while rendering: no extra pass on screen)
  if (playing && at == null) setPlaying(false);

  const toggle = () => {
    if (playing) return setPlaying(false);
    if (atEnd) setAt(0);
    setSeen(true);
    setPlaying(true);
  };
  const go = (seconds: number) => {
    setPlaying(false);
    setAt(seconds >= duration ? null : Math.max(0, seconds));
  };
  const drag = (el: HTMLElement, clientX: number) => {
    const box = el.getBoundingClientRect();
    if (box.width > 0) go(((clientX - box.left) / box.width) * duration);
  };

  const cage = { transform: `scale(${(1.06 + frame.hit * 0.03).toFixed(4)}) translateX(${pct((0.5 - frame.t / model.total) * 2.4)})` };
  const man = (corner: FilmCorner): CSSProperties => {
    const lit = corner === "red" ? frame.light : 1 - frame.light;
    const gives = frame.hitBy === corner;
    const takes = frame.hitBy != null && !gives;
    const step = lit * 14 * (corner === "red" ? 1 : -1);
    return {
      filter: `brightness(${(0.34 + 0.72 * lit).toFixed(3)})${takes ? ` grayscale(${(frame.hit * 0.8).toFixed(3)})` : ""}`,
      transform: `translate(${step.toFixed(2)}px, ${takes ? (frame.hit * 16).toFixed(2) : 0}px) scale(${gives ? (1 + frame.hit * 0.03).toFixed(4) : 1})`,
    };
  };

  const side = (corner: FilmCorner) => (
    <div className={`pfilm__sd pfilm__sd--${cornerClass(corner)}`}>
      <span className={`pfilm__mk pfilm__mk--${cornerClass(corner)}`} aria-hidden="true" />
      <span className="pfilm__nm">{model.names[corner]}</span> <span className="pfilm__num">{frame[corner] ?? "—"}</span>
    </div>
  );

  return (
    <div className="pfilm__player">
      <div className="pfilm__now">
        {side("red")}
        {atEnd ? (
          <p className={rest.small ? "pfilm__clk pfilm__clk--rest" : "pfilm__clk"}>
            <span className="sr-only">{rest.lead}</span>
            {rest.top ? <span>{rest.top} </span> : null}
            <b>{rest.clock}</b>
            {rest.note ? <small>{rest.note}</small> : null}
          </p>
        ) : (
          <p className="pfilm__clk">
            <span>Asalto {frame.round} </span>
            <b>{frame.clock}</b>
          </p>
        )}
        {side("blue")}
      </div>

      <div className="pfilm__stage air" role="img" aria-label={label}>
        <div className="pfilm__cage" style={cage} />
        <div className="pfilm__man pfilm__man--r" style={man("red")}>
          {redFigure}
        </div>
        <div className="pfilm__man pfilm__man--b" style={man("blue")}>
          {blueFigure}
        </div>
        <Plot model={model} frame={frame} atEnd={atEnd} />
        {frame.caption ? (
          <div
            className={`pfilm__cap${frame.caption.corner ? ` pfilm__cap--${cornerClass(frame.caption.corner)}` : ""}`}
            style={{ opacity: frame.caption.opacity, transform: `translateX(calc(-50% - ${(frame.caption.shift * 46).toFixed(1)}px))` }}
          >
            <b>{frame.caption.title}</b>
            <span>{frame.caption.when}</span>
          </div>
        ) : null}
        {frame.note ? (
          <div
            className="pfilm__cap pfilm__cap--note"
            style={{ opacity: frame.note.opacity, transform: `translateX(calc(-50% - ${(frame.note.shift * 36).toFixed(1)}px))` }}
          >
            <span>{frame.note.text}</span>
          </div>
        ) : null}
      </div>

      <div className="pfilm__ctl">
        <button type="button" className="btn btn--go pfilm__play" onClick={toggle}>
          {playing ? "Pausa" : atEnd ? (seen ? "Ver otra vez" : "Ver") : "Seguir"}
        </button>
        {/* The pointer is read here and not by the range: iOS only drags a range by its thumb, and this one is
            invisible. The range keeps the keyboard and the screen reader. */}
        <div
          className="pfilm__bar"
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            if (e.pointerType === "touch") {
              touch.current = { x: e.clientX, dragging: false };
              return;
            }
            inputRef.current?.focus({ preventScroll: true });
            drag(e.currentTarget, e.clientX);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            if (touch.current && !touch.current.dragging) {
              if (Math.abs(e.clientX - touch.current.x) < TOUCH_SLOP) return;
              touch.current.dragging = true;
            }
            drag(e.currentTarget, e.clientX);
          }}
          onPointerUp={(e) => {
            // a tap goes there; a scroll of the page ends in pointercancel and leaves the film as it was
            if (touch.current && !touch.current.dragging) drag(e.currentTarget, e.clientX);
            touch.current = null;
          }}
          onPointerCancel={() => {
            touch.current = null;
          }}
        >
          <Pulse model={model} p={p} frame={frame} atEnd={atEnd} />
          <input
            ref={inputRef}
            type="range"
            min={0}
            max={duration}
            step="any"
            value={p}
            aria-label="Momento del combate"
            aria-valuetext={filmSpoken(model, p, atEnd ? restSpoken(rest) : undefined)}
            onChange={(e) => go(Number(e.target.value))}
            onKeyDown={(e) => {
              const target = filmKeyTarget(model, p, e.key);
              if (target == null) return;
              e.preventDefault();
              go(target);
            }}
          />
        </div>
      </div>
    </div>
  );
}
