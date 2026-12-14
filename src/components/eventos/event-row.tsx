import Link from "next/link";

import { ETIQUETA_TIER, type EventTier } from "@/lib/event-tier";
import { civilDay, eventBadge, eventDisplayName, fightsLabel, splitEventName } from "@/lib/eventos-lista";
import { sedeEs } from "@/lib/sede";

// One row of /eventos (final/eventos.html, ol.evl > li.ev): the venue's date,
// the poster thumbnail (or the typographic badge where there is none), the
// headliners in big type with the brand and venue below, the fights and, for an
// upcoming card with tickets, «Entradas». The whole row is a link (.ev__go)
// under «Entradas», which sits above it.
//
// 🪤 Not event-bout-row: that is a FIGHT row (/en-vivo, the home). This is an
// EVENT row, and lives only here.
//
// No broadcast channel (i9, 29-nov): the base's `broadcast` is a guess the
// scraper makes from the name (numbered → PPV, the rest → ESPN+ / Fight Pass),
// not data, and not where a Spanish viewer watches it.

export type EventRowData = {
  id: number;
  name: string;
  eventDate: string | null;
  location: string | null;
  imageUrl?: string | null;
  fightCount: number;
  ticketUrl?: string | null;
  tier?: EventTier;
};

function ExtIcon() {
  return (
    <svg className="ico ext" aria-hidden="true" viewBox="0 0 24 24">
      <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
    </svg>
  );
}

export function EventRow({ event, past = false }: { event: EventRowData; past?: boolean }) {
  const day = civilDay(event.eventDate);
  const { headline, brand, tbd } = splitEventName(event.name);
  const badge = eventBadge(event.name);
  const tierLabel = event.tier ? ETIQUETA_TIER[event.tier] : null;
  const when = day ? `, ${day.weekday.toLowerCase()} ${day.day} ${day.month} ${day.year}` : "";
  const sub = [brand, sedeEs(event.location)].filter(Boolean).join(" · ");

  return (
    <li className="ev" data-event-row>
      <Link className="ev__go" href={`/eventos/${event.id}`} aria-label={`${eventDisplayName(event.name)}${when}`} />
      {day ? (
        <time className="ev__d" dateTime={event.eventDate!.slice(0, 10)}>
          <span>{day.weekday}</span>
          <b className="num num-m">{day.day}</b>
          <span>{past ? `${day.month} ${String(day.year).slice(2)}` : day.month}</span>
        </time>
      ) : (
        <span className="ev__d" aria-hidden="true">
          <span>Fecha</span>
          <b className="num num-m">—</b>
        </span>
      )}
      {event.imageUrl ? (
        // The poster in the badge's square, cropped to its centre (DESIGN.md,
        // «Regla del póster en la parrilla»). Plain <img>: the site serves
        // ufc.com's files as they are (next.config.ts, `unoptimized`).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="ev__k ev__k--img"
          src={event.imageUrl}
          alt={`Póster de ${event.name}`}
          loading="lazy"
          decoding="async"
          width={144}
          height={144}
        />
      ) : (
        <span className={badge.numbered ? "ev__k ev__k--ppv" : "ev__k"} aria-hidden="true">
          <span>
            <b>{badge.code}</b>
            <small>{badge.label}</small>
          </span>
        </span>
      )}
      <div className="ev__m">
        {tierLabel ? <p className="ev__tier lbl">{tierLabel}</p> : null}
        <p className={tbd ? "ev__n ev__n--tbd" : "ev__n"}>{headline}</p>
        {sub ? <p className="ev__s">{sub}</p> : null}
      </div>
      {event.fightCount === 0 ? (
        <span className="ev__c ev__c--tbd">Cartelera por confirmar</span>
      ) : (
        <span className="ev__c">{fightsLabel(event.fightCount)}</span>
      )}
      {!past && event.ticketUrl ? (
        <a
          className="ev__t"
          href={event.ticketUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Entradas para ${event.name} (web oficial)`}
        >
          Entradas <ExtIcon />
        </a>
      ) : (
        <span className="ev__t ev__t--none" aria-hidden="true" />
      )}
    </li>
  );
}
