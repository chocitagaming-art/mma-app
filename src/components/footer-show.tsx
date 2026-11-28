"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { JaulaBand } from "@/components/broadcast/jaula-band";
import { useLiveNow } from "@/components/live/use-live-now";
import { useNow } from "@/components/use-now";
import { cuentaAtras, volvemos } from "@/lib/volvemos";

// The top of footer 3: «Volvemos el sábado 5 de diciembre» over the cage seen
// from the front, the main event and the time left, and the way to the card.
// Client because it depends on «now»; until the clock and /api/live/now answer,
// the headline box keeps its height (min-height in .p3__t) so nothing jumps.

const HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** «Adesanya vs. Magomedov» out of «UFC Fight Night: Adesanya vs. Magomedov». */
function mainEvent(name: string | null): string | null {
  if (!name) return null;
  const i = name.indexOf(":");
  const pair = (i >= 0 ? name.slice(i + 1) : name).trim();
  return /\bvs\.?\s/i.test(pair) ? pair.replace(/\bvs\.?\s/i, "contra ") : null;
}

export function FooterShow() {
  // Same adaptive polling as the header (only on a card day; one shared request):
  // the footer lives in the root layout and never remounts, so on its own it kept
  // «Volvemos hoy a las 16:00» all night (adversarial review 28-nov).
  const payload = useLiveNow(2 * 60_000);
  const now = useNow(60_000);
  const live = payload?.phase === "live";
  const prelims = payload?.prelimsAt ? Date.parse(payload.prelimsAt) : NaN;
  const main = payload?.mainAt ? Date.parse(payload.mainAt) : NaN;
  const hasCard = Boolean(payload?.eventId) && !Number.isNaN(prelims) && (now === null || prelims > now);
  const city = payload?.city ?? null;
  const pair = mainEvent(payload?.eventName ?? null);
  // If /api/live/now fails (database down) the payload never comes: after 6 s the
  // footer says «Volvemos pronto» instead of an empty heading.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGaveUp(true), 6_000);
    return () => clearTimeout(id);
  }, []);
  const ready = now !== null && (payload !== null || gaveUp);

  let headline: { lead: string; strong: string } | null = null;
  if (ready)
    headline = live
      ? { lead: "Estamos en directo desde", strong: city ?? "la jaula" }
      : volvemos(hasCard ? prelims : null, now);

  const left = ready && hasCard ? cuentaAtras(prelims, now) : null;

  // The cage photo is requested only when the footer is near (800 px away).
  const lazyRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = lazyRef.current;
    if (!el || near) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  return (
    <div ref={lazyRef} className={near ? undefined : "is-far"}>
      <JaulaBand frente className="p3__show">
        <h2 className="p3__t">
          {headline ? (
            <>
              {headline.lead} <b>{headline.strong}</b>
            </>
          ) : null}
        </h2>
        {ready && payload ? (
          <p className="p3__sub">
            {live ? (
              <>
                La velada está en marcha
                {pair ? (
                  <>
                    : <b>{pair}</b> cierra la noche
                  </>
                ) : null}
                . Cada resultado cae en la página del directo en cuanto se
                anuncia.
              </>
            ) : hasCard ? (
              <>
                Preliminares{city ? ` de UFC ${city}` : ""} a las{" "}
                {HOUR.format(new Date(prelims))}
                {Number.isNaN(main)
                  ? ""
                  : ` y estelar a las ${HOUR.format(new Date(main))}`}{" "}
                (hora de España)
                {pair ? (
                  <>
                    , con <b>{pair}</b>
                  </>
                ) : null}
                .
                {left
                  ? ` Faltan ${left.days} ${left.days === 1 ? "día" : "días"} y ${left.hours} ${left.hours === 1 ? "hora" : "horas"}.`
                  : null}
              </>
            ) : (
              <>
                Aún no hay velada anunciada. En cuanto la UFC publique la
                cartelera, la cuenta atrás sale aquí.
              </>
            )}
          </p>
        ) : null}
        {ready && (live || hasCard) ? (
          <div className="p3__acts">
            {/* Outline button: the header already carries the red way into the live
              page (one --go per screen, DESIGN rule 3). */}
            <Link
              className="btn btn--line"
              href={live ? "/en-vivo" : `/eventos/${payload?.eventId}`}
            >
              {live ? "Ir al directo" : "Ver la cartelera"}
              <ArrowIcon />
            </Link>
          </div>
        ) : null}
      </JaulaBand>
    </div>
  );
}
