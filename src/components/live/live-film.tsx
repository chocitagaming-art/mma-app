import type { ReactNode } from "react";

import { FighterHeadshot } from "@/components/fighter-headshot";
import { CountUp } from "@/components/live/count-up";
import { FilmRounds, FilmRoundsKey, filmRoundsHaveTotals } from "@/components/live/film-rounds";
import { displayLastName } from "@/lib/fight-headline";
import { fichaFilmClock } from "@/lib/film-ficha";
import {
  ROUND_SECONDS,
  buildFightTimeline,
  type FightTimelineSample,
  type TimelinePoint,
} from "@/lib/fight-timeline";
import {
  filmAxisMax,
  filmClock,
  filmClockLeft,
  filmClockOn,
  filmMarks,
  filmMmss,
  filmRoundStrikes,
  filmTotals,
  pausedSample,
  type FilmCornerTotals,
  type FilmMark,
  type FilmMarkKind,
} from "@/lib/film-marks";
import { ENDED_WAIT, REST_WORD } from "@/lib/live-clock";
import { stoppageHeld } from "@/lib/live-event";
import type { LivePause } from "@/lib/live-stats";
import type { EventBoutFighter } from "@/lib/types";

// «LA PELÍCULA» OF /en-vivo (B6, tanda 6b; mock-up final/v2/directo.html,
// filmBlock/buildFilm, and diseno-directo-lectura «La película con vida»).
// A NEW component: fight-timeline.tsx of /fights/[id] is not touched (d-5 comes
// after 5-dic), nor lib/fight-grip-live.ts.
//
// Server-rendered SVG, redrawn by every router.refresh() (20 s). The life is
// CSS only (directo-pelicula.css), and it comes from React keeping what did
// not change:
//   · a new mark / round separator mounts with its key and fades in once;
//   · the heads, the hatch of the future, the now line and the clip that
//     uncovers the lines move by `transform` with a ≤ 300 ms transition when
//     their style changes (same element, new value);
//   · the pulse of each head is keyed by the sample count, so it beats once
//     per new sample;
//   · the two figures count up (CountUp: first render = final value).
// With reduced motion everything is the last frame, still.
//
// The geometry is fixed (the server cannot measure the column), so the SVG
// scales from its 440-unit viewBox to the column: on phones the text of the
// chart grows in viewBox units (directo-pelicula.css, ≤ 600 / ≤ 383 px) so it
// never shows under DESIGN's 12 px floor (guarded in live-film.test.ts).
//
// [pelicula] [reloj] 6-dic-2026, the owner's picks after the 1105
// (docs/experiments/2026-12-06-fallos-1105/directo.md, themes 2 and 3):
//   · under the chart, the bars per round (FilmRounds; option 2 of
//     directo-2-pelicula.html WITHOUT its faint line of total strikes: the chart
//     keeps its two lines and its axis of significant strikes);
//   · one clock, not two (directo-3-reloj.html option 1): while the fight is on,
//     the film says the time LEFT with «quedan», as the scoreboard (ESPN's
//     display_clock), the TV and ESPN; the marks too. Once it is over (sealing,
//     result) it says the time played with «final», the official format of the
//     result («R2 · 0:44»).

const W = 440;
const H = 230;
const PAD = { left: 30, right: 12, top: 30, bottom: 18 };
const PW = W - PAD.left - PAD.right;
const PH = H - PAD.top - PAD.bottom;
const BOTTOM = PAD.top + PH;

const KIND_NAME: Record<FilmMarkKind, string> = {
  td: "Derribo",
  sub: "Intento de sumisión",
  kd: "Caída (KD)",
};

// Glyphs of the mock-up (GLY): a double chevron and a padlock, centred on 0,0.
const TD_PATH = "M-4 -4.5 0 -.5 4 -4.5M-4 .5 0 4.5 4 .5";
const SUB_PATH = "M-2.6 -.8V-2.6a2.6 2.6 0 0 1 5.2 0V-.8";

type Fighter = Pick<EventBoutFighter, "id" | "name" | "headshotUrl">;

export type LiveFilmProps = {
  samples: FightTimelineSample[];
  red: Fighter;
  blue: Fighter;
  /** Rounds the fight is scheduled for (3 or 5): the width of the X axis. Default 3. */
  scheduledRounds?: number | null;
  /** The fight is on: draws the «now» line. */
  live?: boolean;
  /** For the silhouette of a fighter with no photo (women's divisions). */
  weightClass?: string | null;
  /**
   * "full" (default): the whole film, the one of «Combate a combate».
   * "strip": option D of the mobile mock-up (maqueta-pelicula, 3-dic): the score
   * line and the chart only, under the player in the AHORA grid, with a link to
   * the legend and the note, which stay in the full film below. CSS shows the
   * strip at ≤ 600 px only and hides the full film's score and chart there, so
   * each width paints ONE chart. Same props, same server render, no polling of
   * its own; its SVG ids carry a suffix so the two never collide.
   */
  part?: "full" | "strip";
  /** [t6-4] Only in the strip: the line of the pills («Asaltos con más golpes: …»), which on phones has no room above the player. */
  roundsLegend?: ReactNode;
  /**
   * [reloj] The record of the fight (bout.endRound / bout.endTime), when there is
   * one: once over, the film's clock is the official end with «final», as the
   * scoreboard's «R2 · 4:03». Ignored while it is on.
   */
  endRound?: number | null;
  endTime?: string | null;
  /** [e-ko-mitad] The page's time, for how long ESPN has held a round ended with time left (stoppageHeld). */
  now?: Date;
  /** [e-ko-mitad] The writer's last pass (live_fight_stats.updated_at): «held» is measured no later (heldUntil). */
  lastPass?: string | null;
  /** [n-20] The fight is stopped by a foul (live_fight_stats' pause): its clock waits, nothing ended. */
  pause?: LivePause | null;
};

/** The anchor of the strip's «Leyenda y detalle, más abajo ↓»: the heading of the full film's block (live-stats-band.tsx). */
export const FILM_DETAIL_ID = "pelicula-detalle";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function cornerWords(name: string, t: FilmCornerTotals): string {
  return (
    `${name} ${plural(t.ssl, "golpe", "golpes")}, ${plural(t.td, "derribo", "derribos")}, ` +
    `${plural(t.sub, "intento de sumisión", "intentos de sumisión")}, ${plural(t.kd, "caída", "caídas")} ` +
    `y ${filmMmss(t.ctrl)} de control`
  );
}

function Face({ fighter, corner, small, weightClass }: {
  fighter: Fighter;
  corner: "r" | "b";
  small?: boolean;
  weightClass?: string | null;
}) {
  // Decorative: the surname is always next to it.
  return (
    <div className={`film__av film__av--${corner}${small ? " film__av--s" : ""}`} aria-hidden="true">
      <FighterHeadshot
        name={fighter.name}
        headshotUrl={fighter.headshotUrl}
        division={weightClass}
        size="sm"
        quality="base"
        sizes={small ? "39px" : "64px"}
        className="size-full rounded-none border-0"
      />
    </div>
  );
}

function Glyph({ kind, x, y }: { kind: FilmMarkKind; x: number; y: number }): ReactNode {
  const at = `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
  if (kind === "td") {
    return (
      <>
        <path className="fm__halo" d={TD_PATH} transform={at} fill="none" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d={TD_PATH} transform={at} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  }
  if (kind === "sub") {
    return (
      <g transform={at}>
        <rect className="fm__halo-fill" x="-5.6" y="-6.4" width="11.2" height="12.6" rx="2" />
        <path d={SUB_PATH} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <rect x="-3.9" y="-.8" width="7.8" height="5.6" rx="1" fill="currentColor" />
      </g>
    );
  }
  return (
    <g transform={at}>
      <circle className="fm__halo" r="8.5" fill="none" strokeWidth="4.5" />
      <circle r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
    </g>
  );
}

/** The legend's glyph, alone (no halo), in the text colour. */
function LegendGlyph({ kind }: { kind: FilmMarkKind }) {
  const box = kind === "kd" ? "-10 -10 20 20" : "-7 -7 14 14";
  return (
    <svg viewBox={box} aria-hidden="true">
      {kind === "td" ? (
        <path d={TD_PATH} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      ) : kind === "sub" ? (
        <>
          <path d={SUB_PATH} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          <rect x="-3.9" y="-.8" width="7.8" height="5.6" rx="1" fill="currentColor" />
        </>
      ) : (
        <circle r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
      )}
    </svg>
  );
}

export function LiveFilm({
  samples,
  red,
  blue,
  scheduledRounds,
  live = false,
  weightClass,
  part = "full",
  roundsLegend = null,
  endRound,
  endTime,
  now: pageNow,
  lastPass,
  pause,
}: LiveFilmProps) {
  const timeline = buildFightTimeline(samples, red.id, blue.id);
  if (!timeline) return null;

  const names = { red: displayLastName(red.name) || red.name, blue: displayLastName(blue.name) || blue.name };
  const totals = filmTotals(samples, red.id, blue.id, timeline);
  const marks = filmMarks(timeline);
  const now = timeline.totalSeconds;
  // One clock with the scoreboard. On: the time left, «quedan» (in the break, ESPN's «-»: «R1 Descanso»,
  // as the scoreboard's «Asalto 1 · Descanso»; never after the last round: filmClockOn). Over: with a record, the OFFICIAL end and «final», as the
  // scoreboard's «R2 · 4:03» (fix 6-dic: ESPN's last sample of a KO is not the end: 21252, 3:46 vs
  // 4:03); without one (sealing), the last sample's time played and no word that claims anything.
  const played = filmClock(now);
  const clock = live
    ? {
        ...filmClockOn(
          pausedSample(samples[samples.length - 1], pause),
          scheduledRounds,
          !pause && stoppageHeld(samples, pageNow, lastPass),
        ),
        official: false,
      }
    : fichaFilmClock(now, endRound ?? null, endTime ?? null);
  // [e-ko-mitad] a round ESPN ended with time left (a KO): «Fin del R2» / «esperando a ESPN»
  const clockWord = live ? (clock.left ? "quedan" : clock.ended ? ENDED_WAIT : null) : clock.official ? "final" : null;
  const roundStrikes = filmRoundStrikes(samples, red.id, blue.id);
  const rounds = Math.max(scheduledRounds ?? 3, timeline.rounds, 1);
  const domain = Math.max(rounds * ROUND_SECONDS, now);
  const ymax = filmAxisMax(timeline.maxValue);

  const x = (s: number) => PAD.left + (PW * Math.min(Math.max(s, 0), domain)) / domain;
  const y = (v: number) => PAD.top + PH * (1 - Math.min(Math.max(v, 0), ymax) / ymax);
  const xNow = x(now);
  // One film per page (plus its mobile strip); the ids only need to be unique there.
  const uid = `film-${red.id ?? "r"}-${blue.id ?? "b"}${part === "strip" ? "-tira" : ""}`;

  // ESPN's counts are cumulative from zero: the line starts at the origin.
  const line = (points: TimelinePoint[]) =>
    [{ seconds: 0, value: 0 }, ...points.filter((p, i) => i > 0 || p.seconds > 0 || p.value > 0)]
      .map((p) => `${x(p.seconds).toFixed(1)},${y(p.value).toFixed(1)}`)
      .join(" ");
  const head = (points: TimelinePoint[]) => {
    const last = points[points.length - 1];
    return last ? `translate(${x(last.seconds).toFixed(1)}px,${y(last.value).toFixed(1)}px)` : null;
  };
  const headRed = head(timeline.red.points);
  const headBlue = head(timeline.blue.points);
  const beat = samples.length;

  const label =
    // what the samples reach: live, the scoreboard's clock (none in the break); over, their own time played
    `Muestras reales de ESPN hasta el asalto ${live ? clock.round : played.round}` +
    `${live ? (clock.left ? `, quedan ${clock.clock}` : "") : `, ${played.clock}`}. ` +
    `${cornerWords(names.red, totals.red)}; ${cornerWords(names.blue, totals.blue)}.`;

  const roundStarts = Array.from({ length: rounds }, (_, i) => i * ROUND_SECONDS).filter((s) => s <= now);
  const revealScale = Math.max(0.0001, (xNow - PAD.left + 4) / (PW + 8));

  const markNode = (m: FilmMark) => {
    const corner = m.corner === "red" ? "r" : "b";
    const when = live ? filmClockLeft(m.seconds).label : m.clock;
    const title = `${KIND_NAME[m.kind]}${m.count > 1 ? ` ×${m.count}` : ""} de ${names[m.corner]} · ${when}`;
    const mx = x(m.seconds);
    const my = y(m.value);
    let gy = my;
    if (m.kind !== "kd") {
      const dy = (m.side === "up" ? -1 : 1) * (m.level * 14 + 1);
      gy = Math.max(PAD.top - 2, Math.min(BOTTOM + 6, my + dy));
    }
    return (
      <g key={m.id} className={`fm fm--${corner}`} data-mark={m.kind}>
        <title>{title}</title>
        <Glyph kind={m.kind} x={mx} y={gy} />
        {m.count > 1 && m.kind !== "kd" ? (
          // the count sits beyond the mark, never beside it (the next sample is ~17 px away)
          <text className="fm__n" x={mx.toFixed(1)} y={(m.side === "up" ? gy - 8 : gy + 15).toFixed(1)} textAnchor="middle">
            ×{m.count}
          </text>
        ) : null}
      </g>
    );
  };

  const scoreLine = (
    <div className="film__now">
      <div className="film__sd film__sd--r">
        <Face fighter={red} corner="r" weightClass={weightClass} />
        <span className="mk mk--r" aria-hidden="true" />
        <span className="film__nm">{names.red}</span> <CountUp className="num" value={totals.red.ssl} />
      </div>
      {/* [b-descanso]: «Descanso» is three times «1:59»; --rest stacks it under «R2» on the phone */}
      <p className={live && (clock.clock === REST_WORD || clock.ended) ? "film__clk film__clk--rest" : "film__clk"} aria-hidden="true">
        {clock.ended ? null : `R${clock.round}`}
        <b>{clock.clock}</b>
        {clockWord ? <small>{clockWord}</small> : null}
      </p>
      <div className="film__sd film__sd--b">
        <Face fighter={blue} corner="b" weightClass={weightClass} />
        <span className="mk mk--b" aria-hidden="true" />
        <span className="film__nm">{names.blue}</span> <CountUp className="num" value={totals.blue.ssl} />
      </div>
    </div>
  );
  const chart = (
    <svg className="film__svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}>
      <defs>
        <pattern id={`${uid}-hatch`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className="film__hatchline" x1="0" y1="0" x2="0" y2="8" strokeWidth="1.5" />
        </pattern>
        <clipPath id={`${uid}-plot`}>
          <rect x={PAD.left} y={PAD.top} width={PW} height={PH} />
        </clipPath>
        <clipPath id={`${uid}-reveal`}>
          <rect
            className="film__clip ease"
            x={PAD.left - 4}
            y="0"
            width={PW + 8}
            height={H}
            style={{ transformOrigin: `${PAD.left - 4}px 0`, transform: `scaleX(${revealScale.toFixed(4)})` }}
          />
        </clipPath>
      </defs>

      {[0, ymax / 2, ymax].map((v) => (
        <g key={`y${v}`} className="film__grid">
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} strokeDasharray="2 4" />
          <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end">
            {v}
          </text>
        </g>
      ))}

      {/* the future, hatched: it slides right as the clock runs */}
      <g clipPath={`url(#${uid}-plot)`}>
        <rect
          className="film__future ease"
          x={PAD.left}
          y={PAD.top}
          width={PW}
          height={PH}
          fill={`url(#${uid}-hatch)`}
          style={{ transform: `translateX(${(xNow - PAD.left).toFixed(1)}px)` }}
        />
      </g>

      {/* round separators, drawn when the clock reaches them */}
      {roundStarts.map((s, i) => (
        <g key={`r${i + 1}`} className="rsep">
          {i > 0 ? <line x1={x(s)} x2={x(s)} y1={PAD.top - 22} y2={H - 4} strokeWidth="1.2" /> : null}
          <rect x={x(s) + 4} y={PAD.top - 24} width="26" height="16" />
          <text className="rl" x={x(s) + 17} y={PAD.top - 12} textAnchor="middle">
            R{i + 1}
          </text>
        </g>
      ))}

      {/* control bands + the two lines; the clip uncovers them */}
      <g clipPath={`url(#${uid}-reveal)`}>
        {timeline.control.map((band) => {
          const span = Math.max(1, band.to - band.from);
          const share = Math.min(1, band.seconds / span);
          return (
            <rect
              key={`c-${band.owner}-${band.from}`}
              className={`film__band film__band--${band.owner === "red" ? "r" : "b"}`}
              x={x(band.from).toFixed(1)}
              y={PAD.top}
              width={Math.max(0, x(band.to) - x(band.from)).toFixed(1)}
              height={PH}
              opacity={(0.05 + 0.14 * share).toFixed(3)}
            >
              <title>{`Control de ${names[band.owner]} · ${filmMmss(band.seconds)}`}</title>
            </rect>
          );
        })}
        {timeline.blue.points.length > 0 ? (
          <polyline className="film__line film__line--b" points={line(timeline.blue.points)} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="7 4" />
        ) : null}
        {timeline.red.points.length > 0 ? (
          <polyline className="film__line film__line--r" points={line(timeline.red.points)} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        ) : null}
      </g>

      {/* marks on the line, at the sample that brought them */}
      {marks.map(markNode)}

      {live ? (
        <line
          className="film__nowline ease"
          x1="0"
          x2="0"
          y1={PAD.top}
          y2={BOTTOM}
          strokeDasharray="3 3"
          style={{ transform: `translateX(${xNow.toFixed(1)}px)` }}
        />
      ) : null}

      {headBlue ? (
        // keyed by the axis top: a new Y scale remounts the head in place (lines and
        // marks jump to it at once); a plain refresh keeps it and it slides
        <g key={`hb-${ymax}`} className="film__head film__head--b ease" style={{ transform: headBlue }}>
          <circle key={`pb${beat}`} className="pulse" r="6" fill="none" strokeWidth="2" />
          <rect x="-4.5" y="-4.5" width="9" height="9" transform="rotate(45)" />
        </g>
      ) : null}
      {headRed ? (
        <g key={`hr-${ymax}`} className="film__head film__head--r ease" style={{ transform: headRed }}>
          <circle key={`pr${beat}`} className="pulse" r="6" fill="none" strokeWidth="2" />
          <circle r="5" />
        </g>
      ) : null}
    </svg>
  );

  const roundBars = <FilmRounds rounds={roundStrikes} names={names} prefix="film" />;

  if (part === "strip") {
    return (
      <div className="fstrip">
        <div className="blk-h">
          <h3>La película</h3>
        </div>
        <figure className="film film--strip">
          {scoreLine}
          {chart}
          {roundBars}
        </figure>
        {roundsLegend}
        <a className="fstrip__more" href={`#${FILM_DETAIL_ID}`}>
          Leyenda y detalle, más abajo ↓
        </a>
      </div>
    );
  }

  return (
    <figure className="film">
      {scoreLine}
      {chart}
      {roundBars}
      <ul className="film__leg">
        <li className="film__who">
          <Face fighter={red} corner="r" small weightClass={weightClass} />
          <span className="mk mk--r" aria-hidden="true" />
          {names.red}
          <svg className="film__ln film__ln--r" viewBox="0 0 22 6" aria-hidden="true">
            <line x1="1" y1="3" x2="21" y2="3" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          continua
        </li>
        <li className="film__who">
          <Face fighter={blue} corner="b" small weightClass={weightClass} />
          <span className="mk mk--b" aria-hidden="true" />
          {names.blue}
          <svg className="film__ln film__ln--b" viewBox="0 0 22 6" aria-hidden="true">
            <line x1="1" y1="3" x2="21" y2="3" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="7 4" />
          </svg>
          discontinua
        </li>
        <li>
          <LegendGlyph kind="td" />
          Derribo
        </li>
        <li>
          <LegendGlyph kind="sub" />
          Intento de sumisión
        </li>
        <li>
          <LegendGlyph kind="kd" />
          Caída (KD)
        </li>
        <li>
          <span className="film__sw" aria-hidden="true">
            <svg viewBox="0 0 14 14">
              <rect className="film__band--r" width="14" height="14" opacity=".22" />
            </svg>
            <svg viewBox="0 0 14 14">
              <rect className="film__band--b" width="14" height="14" opacity=".22" />
            </svg>
          </span>
          Control, del color de quien controla
        </li>
        {filmRoundsHaveTotals(roundStrikes) ? (
          <li>
            <FilmRoundsKey prefix="film" />
            barra llena = sig. · clara = totales
          </li>
        ) : null}
      </ul>
      <p className="film__nota">
        Las líneas son golpes significativos. Cada marca cae en la muestra de ESPN en que llega (una cada
        ~20-30{" "}s), no en el segundo exacto; la sombra cubre el tramo entre dos muestras en que creció el
        control. Son los números del directo: al cerrar, ESPN puede rehacer la cuenta.
      </p>
    </figure>
  );
}
