import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { markKeyword, Titular, type HeadlineKeyword } from "@/components/broadcast/titular";
import { EventCardRow } from "@/components/evento/card-row";
import { FavoriteTallyBox } from "@/components/evento/favorite-tally";
import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { favoriteTally, mainBoutOf, mainResultHeadline } from "@/lib/event-card";
import { fightsLabel } from "@/lib/eventos-lista";
import { formatDate, formatMethod } from "@/lib/format";
import type { WinnerBody } from "@/lib/queries/event-form";
import type { EventBoutFighter, LastEventResults } from "@/lib/types";

/** mainResultHeadline's verbs, lowercase: a surname («Gane») never matches. */
const RESULT_KEYWORD: HeadlineKeyword = { re: /\b(tumba|somete|gana|empatan)\b/ };

/** The box's closing line (final/v2/portada.html §3): only while the model's forecast for that event is not kept (p-1, `modelForecastKept`). */
const MODEL_NOTE = "Cuando guardemos la predicción del modelo antes de cada velada, aquí saldrán sus aciertos.";

/**
 * The main event's winner of the last event (the bout with the lowest
 * bout_order, as the headline): null on a draw, a no contest, a result not
 * written yet or a winner id that matches neither corner. The home asks for
 * his body photos (getFighterBody) with it.
 */
export function lastEventWinner(event: LastEventResults): EventBoutFighter | null {
  const main = mainBoutOf(event.bouts);
  if (!main || main.winnerId == null) return null;
  if (main.winnerId === main.red.id) return main.red;
  if (main.winnerId === main.blue.id) return main.blue;
  return null;
}

// «Resultados» of the home (d-2, final/v2/portada.html §3): the major rótulo,
// the headline written from the main event («Stirling tumba a Prochazka a 2
// segundos del final…», «entonación» B), the bookmakers' box and the event
// page's own row (EventCardRow), so the home and /eventos/[id] read alike.
// 🪤 NOT EventBoutRow: that one is the live scoreboard's row. No fold here:
// the home has no streak to show (fold={false}). The board shows the main card
// cut to 5 (`bouts`); the box and the meta's «· 12 peleas» count the WHOLE card
// (`sections`, portada-res, decision 9 of 1-dic), like /eventos/[id]: the two
// pages no longer give the same night two different scores.
// From 901 px the main event winner stands full-body between the headline and
// the box (the event page's .rh__win); on a phone and a tablet he is hidden
// and, lazy, never downloaded (portada-resultados.css).
// showRanks=false: on a past card today's ranking would lie.
export function LastEventSection({
  event,
  winnerBody = null,
}: {
  event: LastEventResults;
  winnerBody?: WinnerBody | null;
}) {
  const main = mainBoutOf(event.bouts);
  const headline = main ? mainResultHeadline(main) : null;
  const winner = lastEventWinner(event);
  const card = event.sections.flatMap((s) => s.bouts);
  const tally = favoriteTally(card);
  const cardLabel = event.bouts.some((b) => b.cardSegment === "main") ? "Cartelera estelar" : "Cartelera";
  const meta = [
    event.eventDate ? formatDate(event.eventDate) : null,
    event.location,
    card.length > 0 ? fightsLabel(card.length) : null,
  ].filter(Boolean);
  const topClass = ["res-top", tally ? null : "res-top--solo", winner ? "res-top--win" : null]
    .filter(Boolean)
    .join(" ");

  return (
    <section className="band band--2 hres" aria-labelledby="res-t">
      <div className="wrap">
        <Rotulo
          major
          id="res-t"
          title="Resultados"
          meta={
            <>
              <b>{event.name}</b> · {meta.join(" · ")}
            </>
          }
        />

        {headline || tally ? (
          <div className={topClass}>
            {headline ? (
              <Titular secondary lede={headline.lede || undefined} className="home-res-titular">
                {/* «Titulares» option 2: the verb in red too («tumba», «somete», «gana»). */}
                {markKeyword(headline.pre, RESULT_KEYWORD)}
                {headline.figure ? <b>{headline.figure}</b> : null}
                {headline.post}
              </Titular>
            ) : (
              <span />
            )}
            {winner ? (
              <figure className="rh__win" aria-labelledby="hres-win-c">
                <FighterFullBody
                  name={winner.name}
                  fullBodyUrl={winnerBody?.fullBodyUrl ?? null}
                  standingBodyUrl={winnerBody?.standingBodyUrl ?? null}
                  headshotUrl={winner.headshotUrl}
                  division={main?.weightClass ?? null}
                  preference="full-first"
                  // Not the home's LCP (the hero is), and display:none up to
                  // 900 px: lazy, so a phone never asks for it.
                  loading="lazy"
                  className="rh__ph"
                />
                <figcaption id="hres-win-c">
                  <span className="plate plate--tally">Gana</span>
                  <b>{winner.name}</b>
                  {/* No record: the row's is the stored one, not the one the
                      win left him with (as on /eventos/[id]). */}
                  {main?.method ? <span>{formatMethod(main.method)}</span> : null}
                </figcaption>
              </figure>
            ) : null}
            {tally ? <FavoriteTallyBox tally={tally} sections={event.sections} note={event.modelForecastKept ? undefined : MODEL_NOTE} /> : null}
          </div>
        ) : null}

        <ol className="board" aria-label={cardLabel}>
          {event.bouts.map((bout) => (
            <EventCardRow
              key={bout.fightId}
              bout={bout}
              past
              showRanks={false}
              eventDate={event.eventDate}
              form={null}
              formCutoff={null}
              fold={false}
            />
          ))}
        </ol>

        <div className="res-foot">
          <p className="meta">
            V = gana (placa llena) · D = pierde (placa hueca). El % es lo que las casas de apuestas daban a su
            favorito: es el mercado, no el modelo.
          </p>
          <Link className="btn btn--line" href={`/eventos/${event.id}`}>
            Ver el evento completo
            <ArrowIcon />
          </Link>
        </div>
      </div>
    </section>
  );
}
