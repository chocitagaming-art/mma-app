import { firstSegmentStart, type LiveEventTimes } from "@/lib/live-event";
import { diaLogicoDeVelada } from "@/lib/ufc-today";

// The date of an UPCOMING event, written the same everywhere (fecha-velada, the
// owner, 14-dic-2026). It was born in the home's panel (panelWhen) and every
// other page had its own: the event page said «16 ene 2027» over «Estelar
// 02:00», when at that hour Spain is already on the 17th, and /ufc-hoy said
// «domingo, 17 de enero» and, lower down, «Sábado 16 de enero». Past events keep
// the plain date (formatDate): nobody sets an alarm for them.

/** An event's day and segment times; what is missing counts as not known. */
export type VeladaTimes = Pick<LiveEventTimes, "eventDate"> & Partial<LiveEventTimes>;

const SHORT_DAY = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const SPAIN_TIME = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/Madrid",
});
const MADRID_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** «2027-01-17» in Madrid, from the parts: some engines write en-CA as «1/17/2027». */
function madridDay(date: Date): string {
  const parts = MADRID_DAY.formatToParts(date);
  const value = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/** «sáb 5 dic» of a civil day («2026-12-05»), or without its month. */
function shortDay(day: string, month = true): string {
  const raw = SHORT_DAY.format(new Date(`${day}T00:00:00Z`)).replace(/\./g, "").replace(",", "");
  return month ? raw : raw.split(" ").slice(0, 2).join(" ");
}

/**
 * «Sáb 5 dic», the event's day in Spain, and the first segment's time in Spain
 * («16:00»), apart so each page can set them. Without any time, the day alone.
 *
 * A card that starts after midnight belongs to the night before (ufc-today.ts),
 * but «Sáb 16 ene · 02:00» read as the wrong day next to the footer's «Volvemos
 * el domingo 17»: it names the two days, «Noche del sáb 16 al dom 17 ene»
 * (owner, 13-dic-2026).
 */
export function veladaWhen(event: VeladaTimes): { day: string; time: string | null } | null {
  const times: LiveEventTimes = {
    eventDate: event.eventDate,
    startTime: event.startTime ?? null,
    prelimsTime: event.prelimsTime ?? null,
    earlyPrelimsTime: event.earlyPrelimsTime ?? null,
  };
  const dia = diaLogicoDeVelada(times);
  if (!dia) return null;
  const first = firstSegmentStart(times);
  const time = first ? SPAIN_TIME.format(first) : null;
  const civil = first ? madridDay(first) : dia;
  if (civil !== dia) {
    // the month once, unless the night crosses it: «Noche del sáb 31 oct al dom 1 nov»
    const sameMonth = civil.slice(0, 7) === dia.slice(0, 7);
    return { day: `Noche del ${shortDay(dia, !sameMonth)} al ${shortDay(civil)}`, time };
  }
  const raw = shortDay(dia);
  return { day: raw.charAt(0).toUpperCase() + raw.slice(1), time };
}

/** [juez-15] A past event's own date with its weekday, «Sáb 21 nov 2026»: no night, no hour. */
export function pastDayText(eventDate: string | null): string | null {
  const when = veladaWhen({ eventDate });
  return when ? `${when.day} ${eventDate!.slice(0, 4)}` : null;
}

/** «Noche del sáb 16 al dom 17 ene · 02:00» in one string; the hour never parts from its «·». */
export function veladaWhenText(event: VeladaTimes): string | null {
  const when = veladaWhen(event);
  if (!when) return null;
  return when.time ? `${when.day} ·\u00a0${when.time}` : when.day;
}

/**
 * The same date inside a sentence: «la noche del sáb 16 al dom 17 ene, a las
 * 02:00», «el sáb 5 dic, a las 16:00» («a la 01:00», RAE: «a la una»).
 */
export function veladaWhenSentence(event: VeladaTimes): string | null {
  const when = veladaWhen(event);
  if (!when) return null;
  const day = `${when.day.charAt(0).toLowerCase()}${when.day.slice(1)}`;
  const named = `${day.startsWith("noche ") ? "la" : "el"} ${day}`;
  return when.time ? `${named}, a ${when.time.startsWith("01:") ? "la" : "las"}\u00a0${when.time}` : named;
}
