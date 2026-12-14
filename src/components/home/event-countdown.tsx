"use client";

import { Fragment, useEffect, useState, useSyncExternalStore } from "react";

import { EARLY_PRELIMS_LABEL, EARLY_PRELIMS_NAME } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import { firstSegmentStart } from "@/lib/live-event";

// Cuenta atrás del módulo "Up Next" (FE1): días/horas/min/seg hasta el inicio
// de la cartelera. SSR-safe con el mismo patrón useSyncExternalStore que
// event-start-time.tsx: el reloj del cliente no existe en SSR, así que el
// servidor (y el primer render de hidratación) pintan un placeholder estático
// "--" idéntico en ambos lados y, ya montados, el intervalo pinta el tiempo
// real cada segundo (sin mismatch de hidratación).
const emptySubscribe = () => () => {};

// prefers-reduced-motion as an external store (false in SSR): with it the
// «clock» look refreshes once a minute instead of ticking every second
// (final/ficha.html does the same: `if(!still)setInterval(tick,1000)`).
const REDUCED = "(prefers-reduced-motion: reduce)";
function subscribeReduced(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const reducedNow = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(REDUCED).matches : false);

// «16:00» in `zone`: the caller's fixed zone if it gave one; else the visitor's
// zone once mounted (undefined) and UTC in SSR and on hydration (same rule as
// event-start-time.tsx), so server and client agree.
function hourMinute(date: Date, zone: string | undefined): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    ...(zone ? { timeZone: zone } : {}),
  }).format(date);
}
function zoneName(date: Date, zone: string | undefined): string {
  const part = new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    timeZoneName: "short",
    ...(zone ? { timeZone: zone } : {}),
  })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? "";
}

// Objetivo de la cuenta atrás: el PRIMER TRAMO con horario conocido (early
// prelims → prelims → estelar); si no hay ninguno, medianoche UTC del día del
// evento (mejor una cuenta aproximada que ninguna).
//
// ANTES contaba siempre al estelar, y ahí estaba "el desfase de 3 h": la fase
// del evento se decide sobre el primer tramo (`resolveLivePhase`) mientras el
// usuario miraba un contador que apuntaba tres horas más tarde. Para el 1087
// eso son las 21:00Z del sábado frente a las 00:00Z del domingo: el contador
// seguía corriendo con las preliminares ya empezadas.
function targetTime(times: {
  startTime: string | null;
  eventDate: string | null;
  prelimsTime: string | null;
  earlyPrelimsTime: string | null;
}): number | null {
  const primero = firstSegmentStart(times);
  if (primero) {
    return primero.getTime();
  }
  if (times.eventDate) {
    const date = new Date(`${times.eventDate.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) {
      return date.getTime();
    }
  }
  return null;
}

export function EventCountdown({
  startTime,
  eventDate,
  prelimsTime = null,
  earlyPrelimsTime = null,
  look = "boxes",
  timeZone,
  hideZeroDays = false,
  seconds = true,
  segments = true,
}: {
  startTime: string | null;
  eventDate: string | null;
  // Opcionales para no romper llamadas antiguas: sin ellos la cuenta cae al
  // estelar, que es el comportamiento de siempre.
  prelimsTime?: string | null;
  earlyPrelimsTime?: string | null;
  // "boxes": home and /en-vivo (Tailwind boxes, as always). "clock": the
  // broadcast face-off of the fighter page (retransmision.css §10 `.clock`,
  // final/ficha.html §2), with the segment times under it.
  look?: "boxes" | "clock";
  // A fixed zone for every visible hour and the timer's name, from the FIRST
  // render (server and client agree, so no mismatch). «La sala» passes
  // "Europe/Madrid" under its «Hora de España» (review of 8-dic-2026, finding
  // 6). Without it: UTC on the server, the visitor's zone once mounted.
  timeZone?: string;
  // [d-20] «clock» only: with 0 days left the box of days is not drawn (never
  // «00 días»). Only «La sala» passes it; the home and the fighter page keep
  // their four units as always.
  hideZeroDays?: boolean;
  // [ev-13] «clock» only. /ufc-hoy passes both false: its box already writes each
  // segment's hour over the clock, and the mock-up's has days, hours and minutes.
  seconds?: boolean;
  segments?: boolean;
}) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const reduced = useSyncExternalStore(subscribeReduced, reducedNow, () => false);
  const [now, setNow] = useState(() => Date.now());

  // Only the «clock» look slows down: the home's boxes keep their second.
  const step = look === "clock" && reduced ? 60_000 : 1000;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), step);
    return () => clearInterval(id);
  }, [step]);

  const target = targetTime({ startTime, eventDate, prelimsTime, earlyPrelimsTime });
  if (target == null) {
    return null;
  }

  // Antes de montar no hay reloj fiable: null → placeholder "--".
  const remaining = mounted ? target - now : null;

  // Con HTML cacheado (ISR stale) o pestaña abierta días, el objetivo puede
  // quedar MUY atrás: pasadas 12h no se afirma "¡Es hoy!" para un evento que
  // ya terminó — no se pinta nada.
  if (remaining != null && remaining <= -12 * 3_600_000) {
    return null;
  }

  if (look === "clock") {
    return (
      <ClockLook
        remaining={remaining}
        zone={timeZone ?? (mounted ? undefined : "UTC")}
        times={{ earlyPrelimsTime, prelimsTime, startTime }}
        hideZeroDays={hideZeroDays}
        seconds={seconds}
        showSegments={segments}
      />
    );
  }

  // Cuenta a cero: el evento es HOY (o ya está en marcha).
  if (remaining != null && remaining <= 0) {
    return (
      <p className="flex items-center justify-center gap-2.5 font-display text-3xl font-extrabold uppercase tracking-tight text-primary">
        <span className="live-dot inline-block size-2.5 rounded-full bg-primary shadow-[0_0_12px_2px_var(--primary)]" />
        ¡Es hoy!
      </p>
    );
  }

  const totalSeconds = remaining != null ? Math.floor(remaining / 1000) : null;
  const parts = [
    {
      label: "Días",
      value: totalSeconds != null ? Math.floor(totalSeconds / 86_400) : null,
    },
    {
      label: "Horas",
      value:
        totalSeconds != null ? Math.floor(totalSeconds / 3_600) % 24 : null,
    },
    {
      label: "Min",
      value: totalSeconds != null ? Math.floor(totalSeconds / 60) % 60 : null,
    },
    {
      label: "Seg",
      value: totalSeconds != null ? totalSeconds % 60 : null,
    },
  ];

  return (
    <div
      className="flex items-center justify-center gap-2 sm:gap-3"
      role="timer"
      aria-label="Cuenta atrás para el evento"
    >
      {parts.map((part) => (
        <div
          key={part.label}
          className="flex min-w-[3.6rem] flex-col items-center rounded-lg border border-border/70 bg-background/60 px-2 py-2 sm:min-w-[4.2rem] sm:py-2.5"
        >
          <span className="tabular font-display text-2xl font-extrabold leading-none text-foreground sm:text-3xl">
            {part.value != null ? String(part.value).padStart(2, "0") : "--"}
          </span>
          <span className="mt-1 font-mono text-[0.6rem] uppercase tracking-[0.18em] text-muted-foreground">
            {part.label}
          </span>
        </div>
      ))}
    </div>
  );
}

// `target`: how the timer's name says it (final/ficha.html §2: «Cuenta atrás
// hasta las preliminares del sábado 5 de diciembre a las 16:00").
const SEGMENTS = [
  { key: "earlyPrelimsTime", label: EARLY_PRELIMS_LABEL, target: `las ${EARLY_PRELIMS_NAME}` },
  { key: "prelimsTime", label: "Preliminares", target: "las preliminares" },
  { key: "startTime", label: "Estelar", target: "el estelar" },
] as const;

// «sábado 5 de diciembre», with the same zone rule as hourMinute.
function dayName(date: Date, zone: string | undefined): string {
  const parts = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(zone ? { timeZone: zone } : {}),
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} de ${part("month")}`;
}

function timerName(segment: { target: string; date: Date } | undefined, zone: string | undefined): string {
  if (!segment) return "Cuenta atrás para el evento";
  return `Cuenta atrás hasta ${segment.target} del ${dayName(segment.date, zone)} a las ${hourMinute(segment.date, zone)}`;
}

export type ClockUnit = { label: "días" | "horas" | "min" | "seg"; value: number | null };

/**
 * The units of the «clock» look for `total` seconds left (null before
 * mounting: «--»). With `hideZeroDays` the days go when they are 0; before
 * mounting the four stay, as the server drew them (it cannot know).
 */
export function clockUnits(total: number | null, { hideZeroDays = false, seconds = true }: { hideZeroDays?: boolean; seconds?: boolean } = {}): ClockUnit[] {
  // without seconds, the last minute would read «00 · 00 · 00» with the card still to start
  if (!seconds && total != null && total > 0 && total < 60) total = 60;
  const units: ClockUnit[] = [
    { label: "días", value: total != null ? Math.floor(total / 86_400) : null },
    { label: "horas", value: total != null ? Math.floor(total / 3_600) % 24 : null },
    { label: "min", value: total != null ? Math.floor(total / 60) % 60 : null },
    ...(seconds ? [{ label: "seg" as const, value: total != null ? total % 60 : null }] : []),
  ];
  return hideZeroDays && units[0].value === 0 ? units.slice(1) : units;
}

function ClockLook({
  remaining,
  zone,
  times,
  hideZeroDays,
  seconds,
  showSegments,
}: {
  remaining: number | null;
  zone: string | undefined;
  times: { earlyPrelimsTime: string | null; prelimsTime: string | null; startTime: string | null };
  hideZeroDays: boolean;
  seconds: boolean;
  showSegments: boolean;
}) {
  const segments = SEGMENTS.flatMap(({ key, label, target }) => {
    const date = parseEventTimestamp(times[key]);
    return date ? [{ label, target, date }] : [];
  });
  const sub =
    showSegments && segments.length > 0 ? (
      <p className="clock__sub">
        {segments.map((segment, i) => (
          <span key={segment.label}>
            {i > 0 ? " · " : null}
            {segment.label} <b>{hourMinute(segment.date, zone)}</b>
          </span>
        ))}{" "}
        ({zoneName(segments[0].date, zone)})
      </p>
    ) : null;

  if (remaining != null && remaining <= 0) {
    return (
      <div className="clock">
        <p className="clock__now">¡Es hoy!</p>
        {sub}
      </div>
    );
  }

  const total = remaining != null ? Math.floor(remaining / 1000) : null;
  const units = clockUnits(total, { hideZeroDays, seconds });
  return (
    <div className="clock">
      {/* the earliest segment is the one targetTime (firstSegmentStart) counts to */}
      <div
        className="clock__row"
        role="timer"
        aria-label={timerName(
          segments.reduce<(typeof segments)[number] | undefined>((min, s) => (!min || s.date < min.date ? s : min), undefined),
          zone,
        )}
      >
        {units.map((unit, i) => (
          <Fragment key={unit.label}>
            {i > 0 ? (
              <span className="clock__sep" aria-hidden="true">
                :
              </span>
            ) : null}
            <span className="clock__u">
              <span className="num">{unit.value != null ? String(unit.value).padStart(2, "0") : "--"}</span>
              <small>{unit.label}</small>
            </span>
          </Fragment>
        ))}
      </div>
      {sub}
    </div>
  );
}
