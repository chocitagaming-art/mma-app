"use client";

import Link from "next/link";

import { cuentaAtras } from "@/lib/cuenta-atras";
import { etiquetaChipDirecto, type LiveNowPayload } from "@/lib/live-event";

// The state chip inside the header bar (remodelación s22, header 1 «Señal en
// directo»). On phones and once the strip has folded away it carries the
// state: «● En directo» (or «Hoy» / «Mañana» in the 24 h before) linking to
// /en-vivo, or «Próxima 8d 04h» linking to the card.
//
// It no longer fetches: the header owns the single useLiveNow (with the
// adaptive polling explained in use-live-now.ts) and passes the payload in.
//
// Contrast: the chip sits on the always-dark header and uses the system's plates
// (retransmision.css), whose pairs are measured in contrast-retransmision.test.ts.

// `onNavigate`: the header closes its mobile menu with it (site-header.tsx).
export function LiveNavChip({
  payload,
  now,
  onNavigate,
}: {
  payload: LiveNowPayload | null;
  now: number | null;
  onNavigate?: () => void;
}) {
  if (!payload) return null;

  if (payload.phase !== "none") {
    return (
      <Link href="/en-vivo" onClick={onNavigate} className="c1__mini is-live">
        <span className="plate plate--tally">
          <span className="dot is-live" aria-hidden="true" />
          {etiquetaChipDirecto(payload.live, payload.daysUntil ?? null)}
        </span>
      </Link>
    );
  }

  const target = payload.prelimsAt ? Date.parse(payload.prelimsAt) : NaN;
  // Only a card still to come (adversarial review 28-nov: no «0d 00h» after it).
  if (!payload.eventId || Number.isNaN(target) || now === null || target <= now) return null;
  const left = cuentaAtras(target, now);
  return (
    <Link
      href={`/eventos/${payload.eventId}`}
      onClick={onNavigate}
      className="c1__mini"
      aria-label={`Próxima velada en ${left.days} días y ${left.hours} horas: ver la cartelera`}
    >
      <span className="lbl">Próxima</span>
      <span className="cd" aria-hidden="true">
        {left.days}
        <small>d</small>
        {String(left.hours).padStart(2, "0")}
        <small>h</small>
      </span>
    </Link>
  );
}
