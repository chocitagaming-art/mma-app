"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { ArrowIcon } from "@/components/broadcast/arrow-icon";
import { FooterEstelar, FooterEstelarHueco } from "@/components/footer-estelar";
import { useLiveNow } from "@/components/live/use-live-now";
import { useNow } from "@/components/use-now";
import { leerEstelar, modoDelPie, type Estelar } from "@/lib/footer-estelar";
import { cuentaAtras, volvemos } from "@/lib/volvemos";

// The top of footer 3: «Volvemos el sábado 5 de diciembre» over the cage seen
// from the front, the main event and the time left, and the way to the card.
// Client because it depends on «now»; until the clock and /api/live/now answer,
// the headline box keeps its height (min-height in .p3__t) so nothing jumps.
// Loaded lazily by FooterShowLazy (footer-show-lazy.tsx) when the footer gets
// near: its code is not part of the JavaScript every page downloads. It renders
// the band's CONTENT; the band (JaulaBand) is the server's and stays mounted.
//
// h-9 (3-dic): on the right, the main event as a TV caption (footer-estelar.tsx)
// when there is a card ahead or one on air. It comes from /api/live/estelar,
// asked here, so only once the footer is near (this module loads then). While
// it comes, a reserved space (FooterEstelarHueco) keeps the height; if it fails,
// times out or there is no main event, the right side simply stays empty.

/** Give up on the caption after this long: the footer stays as it was. */
const ESTELAR_TIMEOUT_MS = 8_000;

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

  // The caption: wanted only with a card ahead or on air, for THAT card.
  const modo = ready ? modoDelPie({ live, hasCard }) : null;
  const wantId = modo ? (payload?.eventId ?? null) : null;
  const [estelar, setEstelar] = useState<{ id: number; data: Estelar | null } | null>(null);
  useEffect(() => {
    if (wantId == null) return;
    let alive = true;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ESTELAR_TIMEOUT_MS);
    const done = (data: Estelar | null) => {
      if (alive) setEstelar({ id: wantId, data });
    };
    // Every failure (no network, 503, a bad answer, the timeout) ends the same
    // way, silently: no caption.
    fetch("/api/live/estelar", { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: unknown) => done(leerEstelar(json, wantId)))
      .catch(() => done(null))
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      clearTimeout(timer);
      ctl.abort();
    };
  }, [wantId]);

  let side = null;
  if (modo && wantId != null) {
    if (estelar?.id !== wantId) side = <FooterEstelarHueco />;
    else if (estelar.data) side = <FooterEstelar estelar={estelar.data} modo={modo} />;
  }

  return (
    <>
      <div className="p3__txt">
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
      </div>
      {side}
    </>
  );
}
