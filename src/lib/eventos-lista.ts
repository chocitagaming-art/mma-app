import { TIER_DESTACABLE, type EventTier } from "@/lib/event-tier";

// /eventos in the Retransmisión design (s22, final/eventos.html): the pure
// pieces of the list, so the page only lays them out and the tests pin them.

/** «1 pelea» / «8 peleas» (until 29-nov the list said «1 peleas»). */
export function fightsLabel(count: number): string {
  return `${count} ${count === 1 ? "pelea" : "peleas"}`;
}

/** «1 velada» / «9 veladas». */
export function veladasLabel(count: number): string {
  return count === 1 ? "velada" : "veladas";
}

/**
 * The headliners lead and the brand of the card goes below with the venue:
 * «UFC Fight Night: Adesanya vs. Magomedov» → headline «Adesanya vs.
 * Magomedov», brand «UFC Fight Night». A card whose two names are still «TBD»
 * says so in Spanish instead of printing «TBD vs. TBD».
 */
export function splitEventName(name: string): { headline: string; brand: string | null; tbd: boolean } {
  const i = name.indexOf(": ");
  const head = i < 0 ? name : name.slice(i + 2);
  const brand = i < 0 ? null : name.slice(0, i);
  const tbd = TBD_PAIR.test(head);
  return { headline: tbd ? NO_RIVALS : head, brand, tbd };
}

const TBD_PAIR = /\bTBD vs\.? TBD\b/i;
const NO_RIVALS = "Rivales por anunciar";

/** [ev-10] The event's whole name, for a title or a sentence: «UFC Fight Night: Rivales por anunciar». */
export function eventDisplayName(name: string): string {
  return name.replace(TBD_PAIR, NO_RIVALS);
}

/**
 * The typographic badge that stands where the poster would go when an event
 * has none: the number of a numbered card (an ink plate), «FN» for a Fight
 * Night, «NU» for a Noche UFC, «UFC» for anything else.
 */
export function eventBadge(name: string): { code: string; label: string; numbered: boolean } {
  const numbered = /\bUFC (\d{3,})\b/.exec(name);
  if (numbered) return { code: numbered[1], label: "UFC", numbered: true };
  if (/Fight Night/i.test(name)) return { code: "FN", label: "Fight Night", numbered: false };
  if (/Noche UFC/i.test(name)) return { code: "NU", label: "Noche UFC", numbered: false };
  return { code: "UFC", label: "Especial", numbered: false };
}

/**
 * The card that leads /eventos: the first upcoming one that may be «the» card
 * of the week (TIER_DESTACABLE: never a Road To UFC or a Contender Series,
 * which still get their row below) and that has at least one active fight
 * ([n-1]: a card announced with no bouts yet keeps its row, it does not lead;
 * `fightCount` already leaves the cancelled ones out). The rest keeps its order.
 */
export function pickFeatured<T extends { tier: EventTier; fightCount: number }>(
  events: T[],
): { featured: T | null; rest: T[] } {
  const index = events.findIndex((event) => TIER_DESTACABLE[event.tier] && event.fightCount > 0);
  if (index < 0) return { featured: null, rest: events };
  return { featured: events[index], rest: events.filter((_, i) => i !== index) };
}

const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const MONTHS_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const DAYS_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/** A civil day «YYYY-MM-DD» (the venue's, as the base keeps it) in parts. */
export function civilDay(iso: string | null): { weekday: string; day: number; month: string; year: number; monthIndex: number } | null {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const day = Number(m[3]);
  const weekday = DAYS_SHORT[new Date(Date.UTC(year, monthIndex, day)).getUTCDay()];
  return { weekday, day, month: MONTHS_SHORT[monthIndex], year, monthIndex };
}

/** «Febrero» for the headline «9 veladas anunciadas hasta febrero». */
export function monthName(monthIndex: number): string {
  return MONTHS[monthIndex] ?? "";
}

/** The upcoming list, grouped by the month of the venue's date (no date → «Fecha por confirmar»). */
export function groupByMonth<T extends { eventDate: string | null }>(
  events: T[],
): { key: string; month: string; year: number | null; events: T[] }[] {
  const groups: { key: string; month: string; year: number | null; events: T[] }[] = [];
  for (const event of events) {
    const day = civilDay(event.eventDate);
    const key = day ? `${day.year}-${day.monthIndex}` : "sin-fecha";
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, month: day ? monthName(day.monthIndex) : "Fecha por confirmar", year: day?.year ?? null, events: [] };
      groups.push(group);
    }
    group.events.push(event);
  }
  return groups;
}
