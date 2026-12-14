import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { splitEventName } from "@/lib/eventos-lista";
import { formatDate } from "@/lib/format";
import { firstSegmentStart } from "@/lib/live-event";
import { sedeCorta } from "@/lib/sede";
import type { EventNeighbour, EventNeighbours } from "@/lib/types";
import { diasHastaLaVelada, formatFechaVeladaCorta } from "@/lib/ufc-today";
import { veladaWhen } from "@/lib/velada-when";

// [n-30] «Otras veladas», the end of every event page (final/v2/evento-proximo.html
// §4 and evento-pasado.html): the event before and the one after, in two boxes.

/** «21 nov»; with its year when it is not the year of the event on screen. Still to come, the night in Spain. */
function dayLabel(event: EventNeighbour, currentDate: string | null, now: Date): string {
  const start = firstSegmentStart(event);
  const toCome = start ? start > now : (diasHastaLaVelada(event, now) ?? -1) >= 0;
  const when = toCome ? veladaWhen(event) : null;
  if (when) return when.day;
  const full = formatFechaVeladaCorta(event) ?? formatDate(event.eventDate);
  const year = currentDate?.slice(0, 4);
  return year && full.endsWith(` ${year}`) ? full.slice(0, -(year.length + 1)) : full;
}

function Words({ when, event, currentDate, now }: { when: string; event: EventNeighbour; currentDate: string | null; now: Date }) {
  const { headline, brand } = splitEventName(event.name);
  const place = [brand, sedeCorta(event.location)].filter(Boolean).join(" · ");
  return (
    <span>
      <span className="lbl">{`${when} · ${dayLabel(event, currentDate, now)}`}</span>
      <b>{headline}</b>
      {place ? <small>{place}</small> : null}
    </span>
  );
}

export function EventNav({ prev, next, eventDate, now }: EventNeighbours & { eventDate: string | null; now: Date }) {
  if (!prev && !next) return null;
  return (
    <section className="band band--2 band--tight" aria-label="Otras veladas">
      <nav className="wrap evnav" aria-label="Velada anterior y siguiente">
        {prev ? (
          <Link className="nx-l" href={`/eventos/${prev.id}`}>
            <ArrowIcon />
            <Words when="Anterior" event={prev} currentDate={eventDate} now={now} />
          </Link>
        ) : null}
        {next ? (
          <Link className="nx-r" href={`/eventos/${next.id}`}>
            <Words when="Siguiente" event={next} currentDate={eventDate} now={now} />
            <ArrowIcon />
          </Link>
        ) : null}
      </nav>
    </section>
  );
}
