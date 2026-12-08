import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";

// pc-orden · slot 10, «Cierre» (owner, option A «Retransmisión», 8-dic-2026;
// maqueta-combate/opcion-a.html, .cierre): the way on at the end of the page.
// A fought bout (or one on now): the rest of that night's card and the two of
// them as they are today. A bout still to come (mock-up, upcoming variant):
// «Antes del domingo», the model first and then the card. The odds line
// (FightOddsLine) stays right above it when slot 3 did not carry them.

/** The weekday of the card's first block in Spain («domingo»); null without a start. */
export function previewDay(start: Date | null): string | null {
  if (!start) return null;
  return new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "Europe/Madrid" }).format(start);
}

export function FightClose({
  eventId,
  card,
  redId,
  blueId,
  upcoming,
  preview = null,
}: {
  eventId: number | null;
  /** «UFC 317», «UFC Riad» (cardShortName); null without an event name. */
  card: string | null;
  redId: number | null;
  blueId: number | null;
  upcoming: boolean;
  /** Only for a bout still to come (not on now): the day and where «Predecir con el modelo» goes. */
  preview?: { day: string | null; predictHref: string } | null;
}) {
  const canCompare = redId != null && blueId != null;
  if (eventId == null && !canCompare) return null;
  if (preview) {
    return (
      <section className="band cierre" id="cierre" aria-labelledby="ci-t">
        <div className="wrap cierre__in">
          <div>
            <h2 className="cierre__t" id="ci-t">
              {preview.day ? `Antes del ${preview.day}` : "Antes de la velada"}
            </h2>
            <p className="cierre__p">
              {`Vuelve a pasar el combate por el modelo con los datos de ahora${
                eventId != null ? `, o mira el resto de la cartelera${card ? ` de ${card}` : ""}` : ""
              }.`}
            </p>
          </div>
          <div className="cierre__acts">
            <a className="btn btn--go" href={preview.predictHref}>
              Predecir con el modelo
              <ArrowIcon />
            </a>
            {eventId != null ? (
              <Link className="btn btn--line" href={`/eventos/${eventId}`}>
                {card ? `Cartelera de ${card}` : "Ver la cartelera"}
                <ArrowIcon />
              </Link>
            ) : null}
          </div>
        </div>
      </section>
    );
  }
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
