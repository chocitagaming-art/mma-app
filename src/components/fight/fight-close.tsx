import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";

// pc-orden · slot 10, «Cierre» (owner, option A «Retransmisión», 8-dic-2026;
// maqueta-combate/opcion-a.html, .cierre): the way on at the end of the page —
// the rest of that night's card and the two of them as they are today. The
// odds line (FightOddsLine) stays right above it when slot 3 did not carry them.
export function FightClose({
  eventId,
  card,
  redId,
  blueId,
  upcoming,
}: {
  eventId: number | null;
  /** «UFC 317», «UFC Riad» (cardShortName); null without an event name. */
  card: string | null;
  redId: number | null;
  blueId: number | null;
  upcoming: boolean;
}) {
  const canCompare = redId != null && blueId != null;
  if (eventId == null && !canCompare) return null;
  return (
    <section className="band cierre" id="cierre" aria-labelledby="ci-t">
      <div className="wrap cierre__in">
        <div>
          <h2 className="cierre__t" id="ci-t">
            {card ? `Sigue en ${card}` : "Sigue la velada"}
          </h2>
          <p className="cierre__p">
            {upcoming
              ? "El resto de la cartelera, o los dos cara a cara con los datos de hoy."
              : "Los demás combates de aquella noche, o cómo están hoy los dos, cara a cara."}
          </p>
        </div>
        <div className="cierre__acts">
          {eventId != null ? (
            <Link className="btn btn--go" href={`/eventos/${eventId}`}>
              {card ? `Ver la cartelera de ${card}` : "Ver la cartelera"}
              <ArrowIcon />
            </Link>
          ) : null}
          {canCompare ? (
            <Link className="btn btn--line" href={`/enfrentamiento?red=${redId}&blue=${blueId}`}>
              Compararlos hoy
              <ArrowIcon />
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
