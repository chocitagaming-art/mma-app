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

/** Time left until `target`, floored at zero. */
export function cuentaAtras(target: number, now: number): { days: number; hours: number; minutes: number } {
  const total = Math.max(0, Math.floor((target - now) / 60_000));
  return { days: Math.floor(total / 1440), hours: Math.floor((total % 1440) / 60), minutes: total % 60 };
}
