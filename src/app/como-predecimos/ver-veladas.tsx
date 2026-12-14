import { Suspense } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import type { ForecastHistory } from "@/lib/forecasts";
import { getForecastHistory } from "@/lib/queries/model-forecasts";

// [p-5] Section 8's link to where the model and the bookmakers are measured on
// the same fights: the history of the last night that is measured. From the
// same cached read as every event page (getForecastHistory, 5 min); while it
// answers, and whenever it cannot, the list of events. The page never waits
// for the base nor depends on it.

function Enlace({ eventId }: { eventId?: number }) {
  return (
    <Link className="cp-ver" href={eventId ? `/eventos/${eventId}#historial` : "/eventos"} prefetch={false}>
      <span>
        <span className="cp-k">Los dos, sobre los mismos combates</span>
        <span className="cp-ver__t">Debajo de los pronósticos de cada velada guardada</span>
      </span>
      <span className="cp-ver__a">
        {eventId ? "Ver los de la última velada" : "Ver eventos"}
        <ArrowIcon />
      </span>
    </Link>
  );
}

export async function UltimaVelada() {
  const history: ForecastHistory | null = await getForecastHistory().catch(() => null);
  // Newest first. Measured, not just frozen: Friday's card has not been fought.
  return <Enlace eventId={history?.rows.find((r) => r.measured)?.eventId} />;
}

export function VerVeladas() {
  return (
    <Suspense fallback={<Enlace />}>
      <UltimaVelada />
    </Suspense>
  );
}
