import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { CasasPred } from "@/components/broadcast/split-bar";
import { EARLY_PRELIMS_NAME } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import { fightsLabel, splitEventName } from "@/lib/eventos-lista";
import { formatWeightClass } from "@/lib/format";
import { marketFavorite } from "@/lib/odds";
import { sedeEs } from "@/lib/sede";
import type { EventBout, EventBoutFighter, EventDetail, UpcomingEventItem } from "@/lib/types";
import { diasHastaLaVelada } from "@/lib/ufc-today";
import { veladaWhen } from "@/lib/velada-when";

// «La velada de la semana» (final/eventos.html, .wk), INSIDE the cage band of
// the list header (DESIGN.md, «Cabecera de listado»: one cage band at the top).
// The official poster, the major heading «Próxima velada» with the day a
// Spanish viewer sees it, the headliners, the days left (the page's one XL
// figure), the estelar and co-estelar, the odds bar of the estelar («Favorito
// de las casas», never «Predicción del modelo») and the page's one red button.
//
// `detail` is getEventDetail (its 60 s cache, untouched): the bouts, their
// ranks and odds and the segment times. Without it the card still says what
// the list knows (name, date, venue, poster, fights).

const MADRID_HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function hour(value: string | null): string | null {
  const date = parseEventTimestamp(value);
  return date ? MADRID_HOUR.format(date) : null;
}

/** «Preliminares a las 16:00 y estelar a las 19:00 (hora de España)». */
export function scheduleLine(detail: Pick<EventDetail, "earlyPrelimsTime" | "prelimsTime" | "startTime"> | null): string | null {
  if (!detail) return null;
  const parts = [
    hour(detail.earlyPrelimsTime) ? `${EARLY_PRELIMS_NAME} a las ${hour(detail.earlyPrelimsTime)}` : null,
    hour(detail.prelimsTime) ? `preliminares a las ${hour(detail.prelimsTime)}` : null,
    hour(detail.startTime) ? `estelar a las ${hour(detail.startTime)}` : null,
  ].filter((part): part is string => part !== null);
  if (!parts.length) return null;
  const joined = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} (hora de España)`;
}

function rankText(fighter: EventBoutFighter): string | null {
  if (fighter.rank === null) return null;
  return fighter.rank === 0 ? "Campeón" : `#${fighter.rank}`;
}

function Corner({ fighter }: { fighter: EventBoutFighter }) {
  const rank = rankText(fighter);
  return (
    <>
      {fighter.name}
      {rank ? <small className={fighter.rank === 0 ? "wk__champ" : undefined}> {rank}</small> : null}
    </>
  );
}

function BoutLine({ label, bout }: { label: string; bout: EventBout }) {
  return (
    <li>
      <span className="lbl">{label}</span>
      <b>
        <Corner fighter={bout.red} /> vs. <Corner fighter={bout.blue} />
        {bout.weightClass ? <small> · {formatWeightClass(bout.weightClass)}</small> : null}
      </b>
    </li>
  );
}

function ExtIcon() {
  return (
    <svg className="ico" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
    </svg>
  );
}

export function WeekCard({
  event,
  detail,
  now,
}: {
  event: UpcomingEventItem;
  detail: EventDetail | null;
  now: Date;
}) {
  const times = {
    eventDate: event.eventDate,
    startTime: detail?.startTime ?? event.startTime,
    prelimsTime: detail?.prelimsTime ?? null,
    earlyPrelimsTime: detail?.earlyPrelimsTime ?? null,
  };
  // The day a Spanish viewer sees it (a Las Vegas card falls on Sunday here:
  // «Noche del sáb 16 al dom 17 ene»); its hours are in the schedule line below.
  const day = veladaWhen(times)?.day ?? null;
  const days = diasHastaLaVelada(times, now);
  const { headline, brand, tbd } = splitEventName(event.name);
  const fights = event.fightCount;
  const schedule = scheduleLine(detail);
  const [main, co] = detail?.bouts ?? [];
  const market = main ? marketFavorite(main.oddsRed, main.oddsBlue) : null;
  const href = `/eventos/${event.id}`;

  return (
    <div className="wk" data-week>
      {event.imageUrl ? (
        <Link className="wk__poster" href={href} tabIndex={-1} aria-hidden="true">
          {/* The first screen: not lazy (it is the LCP of the page). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={event.imageUrl} alt="" width={768} height={512} fetchPriority="high" />
          <span className="plate plate--dim">Póster oficial</span>
        </Link>
      ) : null}
      <div className="wk__body">
        <Rotulo
          major
          title="Próxima velada"
          meta={
            <>
              {day ? <b>{day}</b> : null}
              {day && event.location ? " · " : null}
              {sedeEs(event.location)}
            </>
          }
        />
        <h3 className="wk__name">
          <Link href={href} className={tbd ? "wk__tbd" : undefined}>
            {headline}
          </Link>
        </h3>
        <p className="wk__sub">
          {[brand, fights > 0 ? fightsLabel(fights) : "Cartelera por confirmar"].filter(Boolean).join(" · ")}
        </p>
        {days !== null && days >= 0 ? (
          <div className="wk__cd">
            {days > 0 ? <span className="num num-xl">{days}</span> : null}
            <p>
              <span>{days === 0 ? "Es hoy" : days === 1 ? "día" : "días"}</span>
              {schedule ? <small>{schedule}</small> : null}
            </p>
          </div>
        ) : null}
        {main ? (
          <ul className="wk__bouts">
            <BoutLine label="Estelar" bout={main} />
            {co ? <BoutLine label="Co-estelar" bout={co} /> : null}
          </ul>
        ) : null}
        {main && market ? (
          <CasasPred redImplied={market.redImplied} redName={main.red.name} blueName={main.blue.name} aside="Estelar" note={false} />
        ) : null}
        <div className="wk__acts">
          <Link className="btn btn--go" href={href}>
            Ver la cartelera
            <ArrowIcon />
          </Link>
          {event.ticketUrl ? (
            <a className="btn btn--line" href={event.ticketUrl} target="_blank" rel="noopener noreferrer">
              Entradas
              <span className="sr"> (web oficial, en otra pestaña)</span>
              <ExtIcon />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
