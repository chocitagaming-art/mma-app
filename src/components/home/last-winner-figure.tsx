import { FighterFullBody } from "@/components/fighter/fighter-full-body";
import { formatMethod } from "@/lib/format";
import type { WinnerBody } from "@/lib/queries/event-form";
import type { EventBoutFighter } from "@/lib/types";

// The last event's main event winner, full-body, with «Gana», his name and the
// method (the event page's .rh__win). Shared by the home's «Resultados»
// (last-event-section.tsx) and /en-vivo's «Así acabó la última»
// (live-idle.tsx, h-13): both sections are .hres, so portada-resultados.css
// lays it out from 901 px; on a phone (≤ 700 px, movil-3, 4-dic) the home sets
// it beside the headline, on a tablet it hides it, and /en-vivo shows it as a
// small row (directo-sin.css).
//
// Lazy: it is never either page's LCP; on a phone it is asked for only near the
// section, and on the home's tablet (701-900 px, display:none) never.
// No record in the caption: the row's is the stored one, not the one the win
// left him with (as on /eventos/[id]).
export function LastWinnerFigure({
  winner,
  body,
  method,
  division,
  captionId,
}: {
  winner: EventBoutFighter;
  body: WinnerBody | null;
  method: string | null;
  division: string | null;
  /** Unique per page: the figure is labelled by its caption. */
  captionId: string;
}) {
  return (
    <figure className="rh__win" aria-labelledby={captionId}>
      <FighterFullBody
        name={winner.name}
        fullBodyUrl={body?.fullBodyUrl ?? null}
        standingBodyUrl={body?.standingBodyUrl ?? null}
        headshotUrl={winner.headshotUrl}
        division={division}
        preference="full-first"
        loading="lazy"
        className="rh__ph"
      />
      <figcaption id={captionId}>
        <span className="plate plate--tally">Gana</span>
        <b>{winner.name}</b>
        {method ? <span>{formatMethod(method)}</span> : null}
      </figcaption>
    </figure>
  );
}
