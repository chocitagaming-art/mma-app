import { ActaGripRounds } from "@/components/fight/acta-film";
import { FightFilmChart } from "@/components/fight/fight-film-chart";
import { Titular } from "@/components/broadcast/titular";
import { FighterHeadshot } from "@/components/fighter-headshot";
import { FilmRounds, FilmRoundsKey, filmRoundsHaveTotals } from "@/components/live/film-rounds";
import { FILM_SUB_PATH, FILM_TD_PATH } from "@/lib/film-geometry";
import {
  FICHA_FILM_TEXT,
  fichaFilmClock,
  fichaFilmActaMismatch,
  fichaFilmClockLead,
  fichaFilmCorrected,
  fichaFilmDomain,
  fichaFilmLabel,
  fichaFilmMarks,
  fichaFilmNote,
  fichaFilmRoundStrikes,
  fichaFilmRounds,
  fichaFilmTotals,
  type FichaActaRound,
} from "@/lib/film-ficha";
import type { ActaGripRound } from "@/lib/acta-film";
import { filmClockLeft, filmMarks, pausedSample } from "@/lib/film-marks";
import { filmHeadline } from "@/lib/fight-film-headline";
import { displayLastName } from "@/lib/fight-headline";
import { buildFightTimeline, type FightTimelineSample } from "@/lib/fight-timeline";
import { ENDED_WAIT, REST_WORD } from "@/lib/live-clock";
import { stoppageHeld } from "@/lib/live-event";
import type { LivePause } from "@/lib/live-stats";
import type { FightCompetitor } from "@/lib/types";

// d-14 (d14-5) · «La película» of /fights/[id], the server piece (mock-up
// final/v2/directo.html, .film: filmBlock + its CSS). Top to bottom:
//   · the film's headline, the very one fight-timeline.tsx wrote (decision 9
//     of the owner, 3-dic-2026: «Stirling conectó más del doble: 48 a 23»);
//   · the v2 scoreboard: face + ●/◆ + surname + figure per corner, blue
//     mirrored, and the OFFICIAL end of the fight in the centre (decision 8);
//   · the chart (fight-film-chart.tsx, client: drawn at the column's width);
//   · the legend in v2's order, faces of 24 px, ALWAYS its six rows, as v2
//     (directo.html:1812-1816): it is the key to read any film, not a list of
//     what this one has; and the note (lib/film-ficha.ts).
// Its CSS is the `.pfilm` block of retransmision.css (pfilm-css.test.ts).
//
// 🪤 FighterHeadshot paints a div: never inside a paragraph (React error #418,
// megatest of 3-dic). The scoreboard sides are divs, each face in its span.
// 🪤 House words (decision 5): «agarre», «sujeta». Never «control» on screen
// nor in the aria (fight-film.test.ts reads the HTML).

export type FightFilmProps = {
  samples: FightTimelineSample[];
  red: FightCompetitor;
  blue: FightCompetitor;
  /**
   * Not for the X axis on purpose: it ends at the official end (decision 3),
   * not at the scheduled rounds. Only for the live clock (review 7-dic): at
   * the bell of the LAST round the judges decide, it is no «Descanso».
   */
  scheduledRounds?: number | null;
  /** Picks the silhouette (male/female) of a corner without a photo. */
  weightClass: string | null;
  endRound: number | null;
  endTime: string | null;
  /**
   * The page has the official grip block (FightGrip, page.tsx hasGrip): BESIDE
   * the film from 1100 px (`.pelea-film--dos`; the server canvas follows the
   * column, @container), under it below. The note only points at
   * «el agarre oficial, al lado» when it is there.
   */
  beside?: boolean;
  /**
   * [b-acta] The official record per round (fight_stats_rounds, UFCStats): the
   * rows the page already reads for «Asalto a asalto» (getFightRoundStats).
   * Whole → the bars are the record's; missing or partial → ESPN's live count.
   */
  acta?: readonly FichaActaRound[];
  /** [e-ko-mitad] The time to measure against how long ESPN has held a round ended with time left (stoppageHeld); default now. */
  now?: Date;
  /** [e-ko-mitad] The writer's last pass (live_fight_stats.updated_at): «held» is measured no later (heldUntil). */
  lastPass?: string | null;
  /** [n-20] The fight is stopped by a foul (live_fight_stats' pause): its clock waits, nothing ended. */
  pause?: LivePause | null;
  /**
   * [pc-pelicula] 8-dic-2026 · the official grip per round as bands under the
   * strike bars (lib/acta-film.ts actaGripRounds), in place of FightGrip's flat
   * bar beside the film. Empty (a fight on tonight, before UFCStats) → nothing.
   */
  grip?: readonly ActaGripRound[];
};

type Corner = "r" | "b";

/**
 * The crop of v2 (directo.html .film__av img: object-position 50% 12%) and of
 * the live row's faces (live-bout-row.tsx FACE_IMG): a vertical photo in a
 * square face shows the forehead to the chin, not the top of the head.
 */
const FACE_IMG = "object-[50%_12%]";

function Face({
  corner,
  small = false,
  fighter,
  division,
}: {
  corner: Corner;
  small?: boolean;
  fighter: FightCompetitor;
  division: string | null;
}) {
  return (
    <span className={`pfilm__av pfilm__av--${corner}${small ? " pfilm__av--s" : ""}`} aria-hidden="true">
      <FighterHeadshot
        name={fighter.name}
        headshotUrl={fighter.headshotUrl}
        division={division}
        size="sm"
        sizes={small ? "38px" : "64px"}
        className="pfilm__face size-full rounded-none border-0 bg-transparent"
        imageClassName={FACE_IMG}
      />
    </span>
  );
}

const Mark = ({ corner }: { corner: Corner }) => <span className={`pfilm__mk pfilm__mk--${corner}`} aria-hidden="true" />;

/** A legend swatch of a line: red solid, blue dashed 7 4 (as the chart). */
function LineKey({ corner }: { corner: Corner }) {
  return (
    <svg className={`pfilm__ln pfilm__ln--${corner}`} viewBox="0 0 22 6" aria-hidden="true">
      <line x1="1" y1="3" x2="21" y2="3" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={corner === "b" ? "7 4" : undefined} />
    </svg>
  );
}

export function FightFilm({
  samples,
  red,
  blue,
  scheduledRounds,
  weightClass,
  endRound,
  endTime,
  beside = false,
  acta = [],
  now,
  lastPass,
  pause,
  grip = [],
}: FightFilmProps) {
  // Same condition as the page's hasFilm (fights/[id]/page.tsx): no timeline,
  // no film.
  const timeline = buildFightTimeline(samples, red.id, blue.id);
  if (!timeline) return null;

  const names = { red: displayLastName(red.name), blue: displayLastName(blue.name) };
  // decision 9: the headline of the old film, word for word (fight-timeline.tsx)
  const titular = filmHeadline(names.red, names.blue, timeline.red.final, timeline.blue.final);

  const totals = fichaFilmTotals(samples, red.id, blue.id, timeline);
  const marksRaw = fichaFilmMarks(filmMarks(timeline), totals);
  const domainSeconds = fichaFilmDomain(timeline.totalSeconds, endRound, endTime);
  const roundsFought = fichaFilmRounds(domainSeconds, endRound, endTime);
  // [reloj] 6-dic: still on (no record, ESPN's last sample 'in') → the time left, «quedan», as /en-vivo
  // (in the break, ESPN's «-»: «R2 —», as /en-vivo's scoreboard)
  const last = samples[samples.length - 1];
  const ongoing = last?.state === "in" ? pausedSample(last, pause) : false;
  const clock = fichaFilmClock(
    timeline.totalSeconds,
    endRound,
    endTime,
    ongoing,
    scheduledRounds,
    ongoing && !pause ? stoppageHeld(samples, now, lastPass) : false,
  );
  // [pelicula] 6-dic: the bars per round under the chart (film-rounds.tsx, shared with /en-vivo).
  // [b-acta] 7-dic: from the official record when the page has it whole; ESPN's live count otherwise.
  const { rounds: roundStrikes, source: roundSource } = fichaFilmRoundStrikes(samples, acta, red.id, blue.id, endRound);
  // the marks' titles speak the scoreboard's clock: the time left while it is on
  const marks = clock.left ? marksRaw.map((m) => ({ ...m, clock: filmClockLeft(m.seconds).label })) : marksRaw;
  const label = fichaFilmLabel(names, totals, clock, {
    red: timeline.red.final != null,
    blue: timeline.blue.final != null,
  });
  // [b-acta] the big figure and the chart's line are ESPN's: if the record's bars add up to something else, the
  // note says why. [e-nota-acta] Ronda 3: only the sum, not round by round (that lit it on 212 of 238 films)
  const actaMismatch =
    roundSource === "acta" &&
    fichaFilmActaMismatch(roundStrikes, { red: timeline.red.final, blue: timeline.blue.final });
  // [pc-pelicula] the official grip is in the film now (bands per round), no longer beside it
  const note = fichaFilmNote(fichaFilmCorrected(timeline), beside || grip.length > 0, actaMismatch);
  // One film per page: the ids of the fighters make its SVG ids unique.
  const uid = `pfilm-${red.id ?? "r"}-${blue.id ?? "b"}`;

  return (
    <figure className={beside ? "pfilm pfilm--beside" : "pfilm"}>
      {titular ? (
        <Titular secondary className="pfilm__tit">
          {titular.lead} <b>{titular.hi}</b> a <b>{titular.lo}</b>
        </Titular>
      ) : null}

      <div className="pfilm__now">
        <div className="pfilm__sd pfilm__sd--r">
          <Face corner="r" fighter={red} division={weightClass} />
          <Mark corner="r" />
          <span className="pfilm__tx">
            <span className="pfilm__nm">{names.red}</span> <span className="pfilm__num">{timeline.red.final ?? "—"}</span>
          </span>
        </div>
        {/* [b-descanso] 7-dic: the break («R2 Descanso», filmClockOn) is smaller on the phone, as /en-vivo's strip */}
        {/* [e-ko-mitad] 7-dic: a round ESPN ended with time left (a KO): «Fin del R2» / «esperando a ESPN» */}
        <p className={clock.clock === REST_WORD || clock.ended ? "pfilm__clk pfilm__clk--rest" : "pfilm__clk"}>
          <span className="sr-only">{fichaFilmClockLead(clock.official)}</span>
          {clock.ended ? null : `R${clock.round} `}
          <b>{clock.clock}</b>
          {clock.left ? <small>quedan</small> : clock.ended ? <small>{ENDED_WAIT}</small> : null}
        </p>
        <div className="pfilm__sd pfilm__sd--b">
          <Face corner="b" fighter={blue} division={weightClass} />
          <Mark corner="b" />
          <span className="pfilm__tx">
            <span className="pfilm__nm">{names.blue}</span> <span className="pfilm__num">{timeline.blue.final ?? "—"}</span>
          </span>
        </div>
      </div>

      <FightFilmChart
        timeline={timeline}
        marks={marks}
        names={names}
        domainSeconds={domainSeconds}
        roundsFought={roundsFought}
        label={label}
        uid={uid}
      />

      <FilmRounds rounds={roundStrikes} names={names} prefix="pfilm" source={roundSource} />

      <ActaGripRounds rounds={grip} names={names} />

      <ul className="pfilm__leg">
        <li className="pfilm__who">
          <Face corner="r" small fighter={red} division={weightClass} />
          <Mark corner="r" />
          {names.red}
          <LineKey corner="r" />
          continua
        </li>
        <li className="pfilm__who">
          <Face corner="b" small fighter={blue} division={weightClass} />
          <Mark corner="b" />
          {names.blue}
          <LineKey corner="b" />
          discontinua
        </li>
        <li>
          <svg viewBox="-7 -7 14 14" aria-hidden="true">
            <path d={FILM_TD_PATH} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Derribo
        </li>
        <li>
          <svg viewBox="-7 -7 14 14" aria-hidden="true">
            <path d={FILM_SUB_PATH} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <rect x="-3.9" y="-.8" width="7.8" height="5.6" rx="1" fill="currentColor" />
          </svg>
          Intento de sumisión
        </li>
        <li>
          <svg viewBox="-10 -10 20 20" aria-hidden="true">
            <circle r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          Caída (KD)
        </li>
        <li>
          <span className="pfilm__sw" aria-hidden="true">
            <svg className="pfilm__sw--r" viewBox="0 0 14 14">
              <rect width="14" height="14" opacity=".22" />
            </svg>
            <svg className="pfilm__sw--b" viewBox="0 0 14 14">
              <rect width="14" height="14" opacity=".22" />
            </svg>
          </span>
          {FICHA_FILM_TEXT.legendGrip}
        </li>
        {filmRoundsHaveTotals(roundStrikes) ? (
          <li>
            <FilmRoundsKey prefix="pfilm" />
            barra llena = sig. · clara = totales
          </li>
        ) : null}
      </ul>

      <p className="pfilm__nota">{note}</p>
    </figure>
  );
}
