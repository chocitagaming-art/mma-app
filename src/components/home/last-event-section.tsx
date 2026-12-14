import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { markKeyword, Titular, type HeadlineKeyword } from "@/components/broadcast/titular";
import { EventCardRow } from "@/components/evento/card-row";
import { FavoriteTallyBox } from "@/components/evento/favorite-tally";
import { LastWinnerFigure } from "@/components/home/last-winner-figure";
import { favoriteTally, lastEventWinner, mainBoutOf, mainResultHeadline } from "@/lib/event-card";
import { fightsLabel } from "@/lib/eventos-lista";
import { formatDate } from "@/lib/format";
import type { WinnerBody } from "@/lib/queries/event-form";
import { sedeEs } from "@/lib/sede";
import type { EventBout, LastEventResults } from "@/lib/types";

/** mainResultHeadline's verbs, lowercase: a surname («Gane») never matches. */
const RESULT_KEYWORD: HeadlineKeyword = { re: /\b(tumba|somete|gana|empatan)\b/ };

/** The box's closing line (final/v2/portada.html §3): only while the model's forecast for that event is not kept (p-1, `modelForecastKept`). */
const MODEL_NOTE = "Cuando guardemos la predicción del modelo antes de cada velada, aquí saldrán sus aciertos.";

// lastEventWinner lives in lib/event-card (/en-vivo's live-extras asks for it
// too); re-exported here for the home's page.tsx.
export { lastEventWinner };

// «Resultados» of the home (d-2, final/v2/portada.html §3): the major rótulo,
// the headline written from the main event («Stirling tumba a Prochazka a 2
// segundos del final…», «entonación» B), the bookmakers' box and the event
// page's own row (EventCardRow), so the home and /eventos/[id] read alike.
// 🪤 NOT EventBoutRow: that one is the live scoreboard's row. No fold here:
// the home has no streak to show (fold={false}). The board shows the main card
// cut to 5 (`bouts`), the rest folded under it (portada-8); the box and the meta's «· 12 peleas» count the WHOLE card
// (`sections`, portada-res, decision 9 of 1-dic), like /eventos/[id]: the two
// pages no longer give the same night two different scores.
// From 901 px the main event winner stands full-body between the headline and
// the box (the event page's .rh__win); on a phone (≤ 700 px, movil-3, 4-dic) he
// stands beside the headline, a narrow column; on a tablet he is hidden and,
// lazy, never downloaded (portada-resultados.css).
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
  // portada-8: the rest of the card, folded under the board.
  const onBoard = new Set(event.bouts.map((b) => b.fightId));
  const rest = event.sections
    .map((s) => ({ ...s, bouts: s.bouts.filter((b) => !onBoard.has(b.fightId)) }))
    .filter((s) => s.bouts.length > 0);
  const restCount = rest.reduce((n, s) => n + s.bouts.length, 0);
  const restLabel = rest.every((s) => s.key === "prelims" || s.key === "early_prelims")
    ? "Preliminares"
    : "Resto de la cartelera";
  const row = (bout: EventBout) => (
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
  );
  const meta = [
    event.eventDate ? formatDate(event.eventDate) : null,
    sedeEs(event.location),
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
              <LastWinnerFigure
                winner={winner}
                body={winnerBody}
                method={main?.method ?? null}
                division={main?.weightClass ?? null}
                captionId="hres-win-c"
              />
            ) : null}
            {tally ? <FavoriteTallyBox tally={tally} sections={event.sections} note={event.modelForecastKept ? undefined : MODEL_NOTE} /> : null}
          </div>
        ) : null}

        <ol className="board" aria-label={cardLabel}>
          {event.bouts.map(row)}
        </ol>

        {/* A plain <details>: it opens without JavaScript, and its faces (lazy) are not downloaded until
            it opens. The box above already counts these fights. */}
        {restCount > 0 ? (
          <details className="prel">
            <summary>
              {restLabel} ({restCount} {restCount === 1 ? "combate" : "combates"})
              <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
                <path d="m6 9.5 6 6 6-6" />
              </svg>
            </summary>
            {rest.map((s) => (
              <div className="prel__g" key={s.key}>
                {rest.length > 1 ? <p className="lbl">{s.label}</p> : null}
                <ol className="board" aria-label={s.label}>
                  {s.bouts.map(row)}
                </ol>
              </div>
            ))}
          </details>
        ) : null}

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
