import { displayLastName } from "@/lib/fight-headline";
import { firstSegmentStart, type LiveEventTimes } from "@/lib/live-event";
import { diaLogicoDeVelada } from "@/lib/ufc-today";
import type { EventBout } from "@/lib/types";

// The home hero (s22, tanda 5, final/v2/portada.html §1): the words of its two
// buttons and its co-main line. Pure, so the node tests read them.

type Corner = { id: number | null; name: string };

/**
 * THE red button of the home (enmienda T5): «Predecir Adesanya vs Magomedov»
 * with the bout already loaded; with a rival still to be named, or no card,
 * «Predecir una pelea» on an empty /enfrentamiento.
 */
export function predictLink(main: { red: Corner; blue: Corner } | null): { href: string; label: string } {
  if (main && main.red.id != null && main.blue.id != null) {
    const red = displayLastName(main.red.name) || main.red.name;
    const blue = displayLastName(main.blue.name) || main.blue.name;
    return { href: `/enfrentamiento?red=${main.red.id}&blue=${main.blue.id}`, label: `Predecir ${red} vs ${blue}` };
  }
  return { href: "/enfrentamiento", label: "Predecir una pelea" };
}

const WEEKDAY = new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "UTC" });

/** «sábado»: the velada's day in Spain (its first segment, as the countdown counts it). */
export function weekdayOfVelada(times: LiveEventTimes): string | null {
  const day = diaLogicoDeVelada(times);
  return day ? WEEKDAY.format(new Date(`${day}T00:00:00Z`)) : null;
}

const PANEL_DAY = new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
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
  const raw = PANEL_DAY.format(new Date(`${day}T00:00:00Z`)).replace(/\./g, "").replace(",", "");
  return month ? raw : raw.split(" ").slice(0, 2).join(" ");
}

/**
 * The hero panel's date (final/v2/portada.html §1): «Sáb 5 dic», the velada's
 * day in Spain, and the first segment's time in Spain («16:00»), which goes
 * inside the link to /ufc-hoy (1.12). Without any time, the day alone.
 *
 * A card that starts after midnight belongs to the night before (ufc-today.ts),
 * but «Sáb 16 ene · 02:00» read as the wrong day next to the footer's «Volvemos
 * el domingo 17»: it names the two days, «Noche del sáb 16 al dom 17 ene»
 * (owner, 13-dic-2026).
 */
export function panelWhen(times: LiveEventTimes): { day: string; time: string | null } | null {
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

/** «Ver la cartelera del sábado» (enmienda T5, it was «Explorar plantilla»). */
export function carteleraLabel(times: LiveEventTimes): string {
  const day = weekdayOfVelada(times);
  return day ? `Ver la cartelera del ${day}` : "Ver la cartelera";
}

/**
 * The co-main (final/v2/portada.html §2): the next bout of the KNOWN order
 * after the main event, never a cancelled one, with both corners named.
 * Without an order there is none: the first bouts by id are not the card's.
 */
export function coMainOf(bouts: EventBout[], mainFightId: number): EventBout | null {
  const ordered = bouts
    .filter((b) => b.boutOrder != null && b.fightId !== mainFightId && b.status !== "cancelled")
    .sort((a, b) => (a.boutOrder as number) - (b.boutOrder as number));
  const next = ordered[0];
  if (!next || next.red.id == null || next.blue.id == null) return null;
  return next;
}
