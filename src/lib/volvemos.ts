// Footer 3 «Volvemos el sábado» and the header countdown (remodelación s22).
// Pure functions of (target, now) so the client renders them without a
// hydration mismatch and the tests pin every case.

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const MADRID_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const MADRID_HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function madridDay(ms: number): { y: number; m: number; d: number } {
  const parts: Record<string, string> = {};
  for (const p of MADRID_DAY.formatToParts(new Date(ms))) parts[p.type] = p.value;
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}

/** The footer headline, split so the page can put `strong` inside <b>. */
export function volvemos(target: number | null, now: number): { lead: string; strong: string } {
  // No card, or one that already started: never «Volvemos hoy» for a past time.
  if (target === null || target <= now) return { lead: "Volvemos", strong: "pronto" };
  const a = madridDay(now);
  const b = madridDay(target);
  const dayUtc = Date.UTC(b.y, b.m - 1, b.d);
  const days = Math.round((dayUtc - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
  const weekday = DIAS[new Date(dayUtc).getUTCDay()];
  if (days > 6) return { lead: `Volvemos el ${weekday}`, strong: `${b.d} de ${MESES[b.m - 1]}` };
  const when = days <= 0 ? "hoy" : days === 1 ? "mañana" : `el ${weekday}`;
  return { lead: `Volvemos ${when} a las`, strong: MADRID_HOUR.format(new Date(target)) };
}

/**
 * «Preliminares de UFC Dallas a las 23:00 y estelar a las 02:00». A card whose
 * sources only give one time (or the same one twice) does not say it twice:
 * «La velada de UFC Dallas, a las 02:00» (owner's footer, 13-dic-2026).
 */
export function horasDeLaVelada(prelims: number, main: number, city: string | null): string {
  const hour = (ms: number) => MADRID_HOUR.format(new Date(ms));
  const where = city ? ` de UFC ${city}` : "";
  if (main === prelims) return `La velada${where}, a las ${hour(prelims)}`;
  const first = `Preliminares${where} a las ${hour(prelims)}`;
  return Number.isNaN(main) ? first : `${first} y estelar a las ${hour(main)}`;
}

/**
 * The footer's «Faltan 2 días y 5 horas.» A zero unit is not said [v-3]: on
 * the day of the card it read «Faltan 0 días y 5 horas»; now «Faltan 5 horas.»
 * (the same rule as «La sala» of d-20, never «00 días»). Under an hour,
 * «Falta menos de una hora.»; with nothing left, null (say nothing).
 */
export function faltan(left: { days: number; hours: number; minutes: number }): string | null {
  const { days, hours, minutes } = left;
  const dias = `${days} ${days === 1 ? "día" : "días"}`;
  const horas = `${hours} ${hours === 1 ? "hora" : "horas"}`;
  if (days > 0) {
    if (hours > 0) return `Faltan ${dias} y ${horas}.`;
    return `${days === 1 ? "Falta" : "Faltan"} ${dias}.`;
  }
  if (hours > 0) return `${hours === 1 ? "Falta" : "Faltan"} ${horas}.`;
  return minutes > 0 ? "Falta menos de una hora." : null;
}

// The countdown lives in cuenta-atras.ts (the header and its chip use it on every
// page; the month and weekday names above only the footer, which loads lazily).
export { cuentaAtras } from "@/lib/cuenta-atras";
