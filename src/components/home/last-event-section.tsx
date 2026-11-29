import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Titular } from "@/components/broadcast/titular";
import { EventBoutRow } from "@/components/event-bout-row";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { mainBoutOf, mainResultHeadline } from "@/lib/event-card";
import { formatRelativeDate } from "@/lib/format";
import type { LastEventResults } from "@/lib/types";

// Sección "Acaba de pasar" de la home (FE10): último evento completado con los
// resultados de su cartelera estelar, reutilizando EventBoutRow como en
// /eventos/[id]. showRanks=false: en resultados el ranking ACTUAL mentiría.
// headshotSize="large" (el dueño, 29-oct-2026: «ponemos las fotos de las
// cabezas más grandes y nítidas»): caras de 72/96 px con el original de
// ufc.com. Desde el 30-oct, la misma fila grande en la cartelera de la ficha
// del evento, /ufc-hoy y /en-vivo (src/lib/bout-row-callsites.test.ts).
export function LastEventSection({ event }: { event: LastEventResults }) {
  const relative = formatRelativeDate(event.eventDate);
  const description = [
    relative ? `Celebrado ${relative}` : null,
    event.location,
  ]
    .filter(Boolean)
    .join(" · ");
  // s22, tanda 5: the headline written from the main event's result, as in
  // /eventos/[id] («Stirling tumba a Prochazka a 2 segundos del final…»),
  // with «entonación» B (the key figure in red). Only a KNOWN main event.
  const main = mainBoutOf(event.bouts);
  const headline = main ? mainResultHeadline(main) : null;

  return (
    <section className="mx-auto max-w-7xl space-y-7 px-4 pt-12 sm:px-6 lg:px-8">
      <SectionHeading
        eyebrow="ÚLTIMO EVENTO"
        title={event.name}
        description={
          description
            ? `${description}. Resultados de la cartelera estelar.`
            : "Resultados de la cartelera estelar."
        }
      />

      {headline ? (
        <Titular secondary lede={headline.lede || undefined} className="home-res-titular">
          {headline.pre}
          {headline.figure ? <b>{headline.figure}</b> : null}
          {headline.post}
        </Titular>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {event.bouts.map((bout) => (
          <EventBoutRow
            key={bout.fightId}
            bout={bout}
            showRanks={false}
            eventDate={event.eventDate}
            headshotSize="large"
          />
        ))}
      </div>

      {/* "Resultados completos" como botón DEBAJO del recuadro (estética UFC),
          en todos los tamaños (antes solo en la cabecera desktop). */}
      <div className="flex justify-center">
        <Link href={`/eventos/${event.id}`} className="w-full sm:w-auto">
          <Button size="lg" className="h-10 w-full px-6 sm:w-auto">
            Ver resultados completos
            <ArrowRight strokeWidth={2.5} />
          </Button>
        </Link>
      </div>
    </section>
  );
}
