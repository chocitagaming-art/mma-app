import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { Rotulo } from "@/components/broadcast/rotulo";
import { Titular } from "@/components/broadcast/titular";
import { EventCardRow } from "@/components/evento/card-row";
import { FavoriteTallyBox } from "@/components/evento/favorite-tally";
import { favoriteTally, mainBoutOf, mainResultHeadline } from "@/lib/event-card";
import { formatDate } from "@/lib/format";
import type { LastEventResults } from "@/lib/types";

// «Resultados» of the home (d-2, final/v2/portada.html §3): the major rótulo,
// the headline written from the main event («Stirling tumba a Prochazka a 2
// segundos del final…», «entonación» B), the bookmakers' box and the event
// page's own row (EventCardRow), so the home and /eventos/[id] read alike.
// 🪤 NOT EventBoutRow: that one is the live scoreboard's row. No fold here:
// the home has no streak to show (fold={false}). getLastEventResults brings
// the main card cut to 5 (or the first 5 of a historical card with no
// segments), so the box counts only the rows shown and no total is stated:
// «Cartelera estelar: 5 peleas» would lie on a 6-fight main card.
// showRanks=false: on a past card today's ranking would lie.
export function LastEventSection({ event }: { event: LastEventResults }) {
  const main = mainBoutOf(event.bouts);
  const headline = main ? mainResultHeadline(main) : null;
  const tally = favoriteTally(event.bouts);
  const cardLabel = event.bouts.some((b) => b.cardSegment === "main") ? "Cartelera estelar" : "Cartelera";
  const meta = [event.eventDate ? formatDate(event.eventDate) : null, event.location, cardLabel].filter(Boolean);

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
          <div className={tally ? "res-top" : "res-top res-top--solo"}>
            {headline ? (
              <Titular secondary lede={headline.lede || undefined} className="home-res-titular">
                {headline.pre}
                {headline.figure ? <b>{headline.figure}</b> : null}
                {headline.post}
              </Titular>
            ) : (
              <span />
            )}
            {tally ? (
              <FavoriteTallyBox
                tally={tally}
                sections={[{ key: "main", label: cardLabel, bouts: event.bouts }]}
              />
            ) : null}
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
