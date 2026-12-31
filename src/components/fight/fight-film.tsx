import { ActaGripRounds } from "@/components/fight/acta-film";
import { FightFilmPlayer, FilmGlyph } from "@/components/fight/fight-film-player";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { Titular } from "@/components/broadcast/titular";
import { FilmRounds, FilmRoundsKey, filmRoundsHaveTotals } from "@/components/live/film-rounds";
import {
  fichaFilmClock,
  fichaFilmActaMismatch,
  fichaFilmClockLead,
  fichaFilmCorrected,
  fichaFilmDomain,
  fichaFilmFinish,
  fichaFilmLabel,
  fichaFilmLegend,
  fichaFilmMarks,
  fichaFilmNote,
  fichaFilmRoundStrikes,
  fichaFilmRounds,
  fichaFilmTotals,
  type FichaActaRound,
} from "@/lib/film-ficha";
import type { ActaGripRound } from "@/lib/acta-film";
import { filmMarks, pausedSample } from "@/lib/film-marks";
import { buildFilmModel } from "@/lib/film-player";
import { filmHeadline } from "@/lib/fight-film-headline";
import { displayLastName } from "@/lib/fight-headline";
import { fullBodyPair } from "@/lib/fighter-photo";
import { inferFighterGender } from "@/lib/fighter-silhouette";
import { buildFightTimeline, type FightTimelineSample } from "@/lib/fight-timeline";
import { ENDED_WAIT, REST_WORD } from "@/lib/live-clock";
import { stoppageHeld } from "@/lib/live-event";
import type { LivePause } from "@/lib/live-stats";
import type { FightCompetitor } from "@/lib/types";

// «La película» of /fights/[id], the server piece (d-14; since [crece-6] the
// mock-up the owner picked on 31-dic-2026,
// docs/experiments/2026-12-31-pelicula-wow/index.html). Top to bottom:
//   · the film's headline, written from the data (decision 9 of the owner,
//     3-dic-2026), and one line on how to use the pulse;
//   · the player (fight-film-player.tsx, client): scoreboard, stage and pulse;
//   · the legend: only the marks this film has, with whose they are;
//   · the bars and the grip per round, as before; and the note.
// Its CSS is the `.pfilm` block of retransmision.css (pfilm-css.test.ts).
//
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
  /** Picks the silhouette (male/female) of a corner without a photo, and «Lo tumba» or «La tumba». */
  weightClass: string | null;
  endRound: number | null;
  endTime: string | null;
  /** [crece-6] How it ended, for the last plate. Without a method there is no plate. */
  method?: string | null;
  winnerId?: number | null;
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
  /**
   * The page already knows whether the fight is on (/en-vivo: ESPN closes it before the record comes, and its last
   * sample still says 'in'). Left out, the last sample decides.
   */
  live?: boolean;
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

/** A corner's whole figure: the standing photo that faces the other one, or what there is. */
function Figure({ corner, fighter, division }: { corner: "red" | "blue"; fighter: FightCompetitor; division: string | null }) {
  return (
    <FighterFullBody
      name={fighter.name}
      fullBodyUrl={fighter.fullBodyUrl ?? null}
      standingBodyUrl={fighter.standingBodyUrl ?? null}
      standingBodyUrlL={fighter.standingBodyUrlL ?? null}
      standingBodyUrlR={fighter.standingBodyUrlR ?? null}
      corner={corner}
      headshotUrl={fighter.headshotUrl}
      division={division}
      preference="standing-first"
      loading="lazy"
      className="pfilm__fig"
    />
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
  method = null,
  winnerId = null,
  beside = false,
  acta = [],
  live,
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
  const marks = fichaFilmMarks(filmMarks(timeline), totals);
  const domainSeconds = fichaFilmDomain(timeline.totalSeconds, endRound, endTime);
  const roundsFought = fichaFilmRounds(domainSeconds, endRound, endTime);
  // [reloj] 6-dic: still on (no record, ESPN's last sample 'in') → the time left, «quedan», as /en-vivo
  // (in the break, ESPN's «-»: «R2 —», as /en-vivo's scoreboard)
  const last = samples[samples.length - 1];
  const ongoing = last && (live ?? last.state === "in") ? pausedSample(last, pause) : false;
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

  const winner = winnerId == null ? null : winnerId === red.id ? "red" : winnerId === blue.id ? "blue" : null;
  const model = buildFilmModel({
    timeline,
    marks,
    names,
    domainSeconds,
    roundsFought,
    finish: fichaFilmFinish({ method, winner, names, endRound, endTime }),
    women: inferFighterGender(red.name, weightClass) === "female",
  });
  // the official grip when the record has it whole, as the bands per round below; ESPN's figure otherwise
  const official = gripTotals(grip);
  const legend = fichaFilmLegend(marks, names, official ?? { red: totals.red.ctrl, blue: totals.blue.ctrl });
  const [redBody, blueBody] = fullBodyPair(red, blue);

  return (
    <figure className="pfilm">
      <div className="pfilm__head-row">
        {titular ? (
          <Titular secondary className="pfilm__tit">
            {titular.lead} <b className={titular.hiCorner === "blue" ? "t-blue" : undefined}>{titular.hi}</b> a{" "}
            <b className={titular.hiCorner === "blue" ? undefined : "t-blue"}>{titular.lo}</b>
          </Titular>
        ) : null}
        <p className="pfilm__how">
          La barra de abajo es el pulso: los golpes de {names.red} hacia arriba y los de {names.blue} hacia abajo. Arrástrala para ir a
          cualquier momento.
        </p>
      </div>

      {/* [b-descanso] «Descanso» and [e-ko-mitad] «Fin del R2 · esperando a ESPN»: smaller, they are words */}
      <FightFilmPlayer
        model={model}
        rest={{
          lead: fichaFilmClockLead(clock.official),
          top: clock.ended ? null : `Asalto ${clock.round}`,
          clock: clock.clock,
          note: clock.left ? "quedan" : clock.ended ? ENDED_WAIT : null,
          small: clock.clock === REST_WORD || clock.ended === true,
        }}
        label={label}
        redFigure={<Figure corner="red" fighter={redBody} division={weightClass} />}
        blueFigure={<Figure corner="blue" fighter={blueBody} division={weightClass} />}
      />

      {legend.length > 0 ? (
        <ul className="pfilm__leg">
          {legend.map((row) => (
            <li key={row.kind}>
              <span className={row.corner ? `pfilm__k--${row.corner === "red" ? "r" : "b"}` : undefined} aria-hidden="true">
                {row.kind === "grip" ? <span className="pfilm__sw" /> : <FilmGlyph kind={row.kind} />}
              </span>
              {row.text}
            </li>
          ))}
        </ul>
      ) : null}

      <FilmRounds rounds={roundStrikes} names={names} prefix="pfilm" source={roundSource} />
      {filmRoundsHaveTotals(roundStrikes) ? (
        <p className="pfilm__rbl">
          <FilmRoundsKey prefix="pfilm" />
          barra llena = sig. · clara = totales
        </p>
      ) : null}

      <ActaGripRounds rounds={grip} names={names} />

      <p className="pfilm__nota">{note}</p>
    </figure>
  );
}

/** The official seconds of grip of each corner, or null when a round of the record is missing its split. */
function gripTotals(rounds: readonly ActaGripRound[]): { red: number; blue: number } | null {
  if (rounds.length === 0) return null;
  const sum = { red: 0, blue: 0 };
  for (const { grip } of rounds) {
    if (grip.kind !== "split") return null;
    for (const s of grip.segments) if (s.corner !== "nobody") sum[s.corner] += s.seconds;
  }
  return sum;
}
