import type { Metadata } from "next";
import Link from "next/link";

import { ListHeader } from "@/components/broadcast/list-header";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { EventSearchCombobox } from "@/components/event-search-combobox";
import { EventRow } from "@/components/eventos/event-row";
import { WeekCard } from "@/components/eventos/week-card";
import { EventosYearFilter } from "@/components/eventos-year-filter";
import { RosterPagination } from "@/components/roster-pagination";
import { civilDay, groupByMonth, monthName, pickFeatured, splitEventName, veladasLabel } from "@/lib/eventos-lista";
import { formatCount } from "@/lib/format";
import { getEventDetail, getEventYears, getPastEvents, getUpcomingEvents } from "@/lib/queries/events";
import { parsePageParam } from "@/lib/route-params";

import "./eventos.css";

// /eventos in the Retransmisión design (s22, tanda 4, final/eventos.html):
//   1. ONE cage band (.lh, ListHeader) with the h1 «Eventos», the headline from
//      the data («9 veladas anunciadas hasta febrero» / «795 veladas
//      celebradas»), the Próximos / Pasados links with their number (.seg, real
//      links, ?view=pasados) and «Ir a un evento» (the search, i10). In
//      «Próximos» the card of the week goes INSIDE the same band (WeekCard).
//   2. Próximos: the other cards by month (EventRow). Pasados: the count, the
//      year (?anio=), the rows and the pages, which keep the year.
// No broadcast channel anywhere (i9): the base's guess is not data.
//
// 🪤 Every rule of eventos.css hangs from .evts: a route's CSS stays loaded
// after a client navigation, and .ev, .month, .seg, .year… would reach others.

export const metadata: Metadata = {
  title: "Cartelera UFC: próximos eventos y resultados",
  description:
    "Calendario de la UFC: la próxima velada con su horario en España, los eventos que vienen con su fecha y su cartelera, y los resultados de los pasados.",
  alternates: { canonical: "/eventos" },
};

function getSingleValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

// ?anio=2024 (FE7): only a 4-digit year filters; anything else (text, empty)
// falls back to the whole list.
function parseYearParam(value: string | string[] | undefined): number | undefined {
  const raw = getSingleValue(value)?.trim();
  if (!raw || !/^\d{4}$/.test(raw)) return undefined;
  return Number(raw);
}

type EventosPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const MADRID_TODAY = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  weekday: "long",
  day: "numeric",
  month: "short",
});

/** «viernes 27 nov» (Intl puts a comma after the weekday). */
function madridToday(now: Date): string {
  const parts: Record<string, string> = {};
  for (const part of MADRID_TODAY.formatToParts(now)) parts[part.type] = part.value;
  return `${parts.weekday} ${parts.day} ${parts.month.replace(/\.$/, "")}`;
}

export default async function EventosPage({ searchParams }: EventosPageProps) {
  const params = await searchParams;
  // Upcoming by default; past events need an explicit ?view=pasados.
  const view = getSingleValue(params.view) === "pasados" ? "pasados" : "proximos";
  const page = parsePageParam(params.page);
  const year = parseYearParam(params.anio);
  const now = new Date();

  // Both views say both numbers (the links carry them), so both lists are
  // asked for; each is cached on its own (10 min upcoming, 1 h past).
  const [upcoming, past, latestPast, years] = await Promise.all([
    getUpcomingEvents(),
    view === "pasados" ? getPastEvents(page, year) : getPastEvents(1),
    view === "pasados" && (year != null || page > 1) ? getPastEvents(1) : null,
    view === "pasados" ? getEventYears() : Promise.resolve([] as number[]),
  ]);
  const pastTotal = (latestPast ?? past).total;
  const { featured, rest } = pickFeatured(upcoming);
  const detail = view === "proximos" && featured ? await getEventDetail(featured.id) : null;

  const tabs = (
    <nav className="seg" aria-label="Qué eventos ver">
      <Link aria-current={view === "proximos" ? "page" : undefined} href="/eventos">
        Próximos <small>{upcoming.length}</small>
      </Link>
      <Link aria-current={view === "pasados" ? "page" : undefined} href="/eventos?view=pasados">
        Pasados <small>{formatCount(pastTotal)}</small>
      </Link>
    </nav>
  );

  const lastUpcoming = civilDay(upcoming.at(-1)?.eventDate ?? null);
  const latest = (latestPast ?? past).events[0] ?? null;
  const latestDay = latest ? civilDay(latest.eventDate) : null;

  const headline =
    view === "pasados" ? (
      <>
        <b>{formatCount(pastTotal)}</b> {veladasLabel(pastTotal)} celebradas
      </>
    ) : upcoming.length ? (
      <>
        <b>{upcoming.length}</b> {veladasLabel(upcoming.length)} {upcoming.length === 1 ? "anunciada" : "anunciadas"}
        {lastUpcoming ? ` hasta ${monthName(lastUpcoming.monthIndex).toLowerCase()}` : null}
      </>
    ) : (
      <>Ninguna velada anunciada todavía</>
    );

  const lede =
    view === "pasados" ? (
      <>
        Con la cartelera, el resultado y el método de cada pelea.
        {latest ? (
          <>
            {" "}
            La última, <strong>{splitEventName(latest.name).headline}</strong>
            {latestDay ? ` (${latestDay.day} ${latestDay.month})` : ""}.
          </>
        ) : null}
      </>
    ) : (
      <>
        Y <strong>{formatCount(pastTotal)}</strong> ya celebradas, con sus resultados.
        {featured ? " La próxima va primero; toca cualquier fila para ver la cartelera." : null}
      </>
    );

  const pastHref = (target: number) => {
    // Keeps the year while paging (FE7).
    const query = new URLSearchParams({ view: "pasados" });
    if (year != null) query.set("anio", String(year));
    if (target > 1) query.set("page", String(target));
    return `/eventos?${query.toString()}`;
  };

  const groups = groupByMonth(rest);

  return (
    <div className="evts">
      <ListHeader
        title="Eventos"
        className="evh"
        meta={
          <>
            Calendario y resultados de la UFC · <b>hoy, {madridToday(now)}</b>
          </>
        }
        headline={headline}
        lede={lede}
        controls={
          <div className="evh__ctl">
            {tabs}
            <EventSearchCombobox />
          </div>
        }
      >
        {view === "proximos" && featured ? <WeekCard event={featured} detail={detail} now={now} /> : null}
      </ListHeader>

      {view === "proximos" ? (
        <section className="band" aria-labelledby="pr-t">
          <div className="wrap">
            {upcoming.length === 0 ? (
              <div className="empty">
                <h2 className="sr" id="pr-t">
                  Próximos eventos
                </h2>
                <Titular secondary lede="Aún no hay próximos eventos en la cartelera. Mientras tanto, mira los resultados en «Pasados».">
                  Próximos eventos en camino
                </Titular>
              </div>
            ) : (
              <>
                <Rotulo
                  title={featured ? "Después" : "Próximas veladas"}
                  id="pr-t"
                  meta={
                    rest.length ? (
                      <>
                        {featured ? `${rest.length} ${veladasLabel(rest.length)} más` : `${rest.length} ${veladasLabel(rest.length)}`}
                      </>
                    ) : (
                      "No hay más veladas anunciadas por ahora"
                    )
                  }
                />
                {groups.map((group) => (
                  <div key={group.key}>
                    <h3 className="month">
                      {group.month} {group.year ? <small>{group.year}</small> : null}
                    </h3>
                    <ol className="evl">
                      {group.events.map((event) => (
                        <EventRow key={event.id} event={event} />
                      ))}
                    </ol>
                  </div>
                ))}
                <p className="note">
                  Las fechas son las de la sede. Una velada en Las Vegas o Toronto empieza de madrugada en España: la
                  hora exacta está en la ficha de cada evento.
                </p>
              </>
            )}
          </div>
        </section>
      ) : (
        <section className="band" aria-labelledby="pa-t">
          <div className="wrap">
            <h2 className="sr" id="pa-t">
              Eventos pasados
            </h2>
            <div className="past-h">
              <p>
                {year != null ? (
                  <>
                    Eventos de <b>{year}</b> · {formatCount(past.total)} celebrados
                  </>
                ) : (
                  <>
                    <b>{formatCount(past.total)}</b> eventos celebrados
                  </>
                )}
              </p>
              <EventosYearFilter years={years} current={year ?? null} />
            </div>
            {past.events.length ? (
              <ol className="evl">
                {past.events.map((event) => (
                  <EventRow key={event.id} event={event} past />
                ))}
              </ol>
            ) : (
              <div className="empty">
                <Titular secondary lede="Prueba con otro año o vuelve a todos los años.">
                  No hay eventos para mostrar
                </Titular>
              </div>
            )}
            <RosterPagination
              page={past.page}
              totalPages={past.totalPages}
              createHref={pastHref}
              label="Páginas de eventos pasados"
            />
          </div>
        </section>
      )}
    </div>
  );
}
