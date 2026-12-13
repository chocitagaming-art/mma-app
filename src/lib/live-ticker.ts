import type { TickerItem } from "@/components/broadcast/results-ticker";
import { mainBoutOf, splitEventName } from "@/lib/event-card";
import { EARLY_PRELIMS_LABEL } from "@/lib/event-sections";
import { parseEventTimestamp } from "@/lib/event-time";
import { displayLastName } from "@/lib/fight-headline";
import { formatMethod, formatWeightClass, isDecisionMethod } from "@/lib/format";
import type { LiveEventTimes } from "@/lib/live-event";
import type { LiveRow, LiveView } from "@/lib/live-view-types";
import { ciudadDeLaSede } from "@/lib/sede";
import type { EventBout } from "@/lib/types";
import { diaLogicoDeVelada, diasHastaLaVelada } from "@/lib/ufc-today";

// What the results ticker says on the night of an event. [n-18] Out of
// components/live/live-head.tsx so the home's ticker (lib/home-night-ticker.ts)
// writes the SAME lines as /en-vivo without pulling that header's client pieces
// (AutoRefresh and its Server Action) into the home. Pure. The words the header
// shares with it (the day, the slots, the method) live here too.

/** What the header and the ticker read of the event: the candidate of live-snapshot fits as is. */
export type LiveHeadEvent = LiveEventTimes & { name: string; location: string | null };

const HOUR = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZoneName: "short",
});

/** «19:00» and «CET» (or «CEST» in summer), in Madrid time. */
export function madrid(date: Date): { hm: string; zone: string } {
  const parts = HOUR.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { hm: `${get("hour")}:${get("minute")}`, zone: get("timeZoneName") };
}

const DAY = new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });

/** The event's day as the viewer in Spain lives it: «Sáb 21 nov», and «21 nov». */
export function eventDay(event: LiveHeadEvent): { long: string; short: string } | null {
  const key = diaLogicoDeVelada(event);
  if (!key) return null;
  const parts = DAY.formatToParts(new Date(`${key}T00:00:00Z`));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    (parts.find((p) => p.type === type)?.value ?? "").replace(/\./g, "");
  const weekday = get("weekday");
  const short = `${get("day")} ${get("month")}`;
  return { long: `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${short}`, short };
}

type Slot = { label: string; hm: string; zone: string };

/** The slots of the night: «Preliminares 16:00 · Estelar 19:00 CET». */
export function eventSlots(event: LiveHeadEvent): Slot[] {
  const early = parseEventTimestamp(event.earlyPrelimsTime);
  const prelims = parseEventTimestamp(event.prelimsTime);
  const main = parseEventTimestamp(event.startTime);
  const slots: Slot[] = [];
  if (early) slots.push({ label: prelims ? EARLY_PRELIMS_LABEL : "Preliminares", ...madrid(early) });
  if (prelims) slots.push({ label: "Preliminares", ...madrid(prelims) });
  if (main) slots.push({ label: "Estelar", ...madrid(main) });
  return slots;
}

function slotsText(slots: Slot[]): string | null {
  if (slots.length === 0) return null;
  return `${slots.map((s) => `${s.label} ${s.hm}`).join(" · ")} ${slots[slots.length - 1].zone}`;
}

const last = (name: string) => displayLastName(name) || name;
export const vs = (b: EventBout) => `${last(b.red.name)} vs. ${last(b.blue.name)}`;

/**
 * The method to say on the night. A decision's kind comes from the judges'
 * cards ([n-20]); without them the live method is the bare «Decisión» until
 * UFCStats brings it the next day.
 */
export function liveMethod({ bout: { method }, judges }: Pick<LiveRow, "bout" | "judges">): string | null {
  if (judges?.method) return formatMethod(judges.method);
  if (!method?.trim()) return null;
  if (isDecisionMethod(method)) return "Decisión";
  const text = formatMethod(method);
  return text === "—" ? null : text;
}

/**
 * A fight that ended with no winner, said on its own («Sin resultado»,
 * «Resultado anulado», «Empate»), so it never reads «Por Sin resultado».
 * The method's own words first: boutOutcome reads the long «No Contest» as a
 * draw (fight-result.ts only knows CNC/NC/Overturned).
 */
export function noWinnerWords(row: LiveRow): string {
  const text = row.bout.method ? formatMethod(row.bout.method) : "—";
  if (text === "Sin resultado" || text === "Resultado anulado") return text;
  return row.outcome === "nc" ? "Sin resultado" : "Empate";
}

export type LiveTickerData = { label: string; detail: string; items: TickerItem[]; live: boolean };

/** «UFC 323», else «UFC Doha», else the series, else the name (as the home's ticker). */
function shortName(event: LiveHeadEvent): string {
  const { series } = splitEventName(event.name);
  const city = ciudadDeLaSede(event.location);
  return series && /^UFC \d+$/.test(series) ? series : city ? `UFC ${city}` : (series ?? event.name);
}

/**
 * Whether a fight has a line. [n-18] A no contest and a draw are results too.
 * Never a no contest that HAS a winner (21843, 12-dic: Montague won and the
 * method said CNC for hours): the two contradict each other, so there is no line
 * until the base is right. Nor a finish whose winner is still missing:
 * boutOutcome calls it a draw, and «Empate» over a KO would be false.
 */
export function hasResultLine(row: LiveRow): boolean {
  const { outcome, bout } = row;
  if (outcome == null) return false;
  if (outcome === "nc") return bout.winnerId == null;
  if (outcome !== "draw" || noWinnerWords(row) !== "Empate") return true;
  return isDecisionMethod(bout.method) || /^draw\b/iu.test(bout.method?.trim() ?? "");
}

/**
 * One line per fight with a result, the latest to end first, as the mock-up
 * (directo.html:1877), round and time on decisions too:
 * «Luna gana a Topuria · Decisión · R3 5:00», «Hooper – Padilla · Sin resultado · R2».
 */
function resultItems(rows: LiveRow[]): TickerItem[] {
  const decided = rows.filter(hasResultLine);
  decided.sort((a, b) => {
    const t = (b.endedAt?.getTime() ?? -Infinity) - (a.endedAt?.getTime() ?? -Infinity);
    return t !== 0 && Number.isFinite(t) ? t : b.position - a.position;
  });
  return decided.map((row) => {
    const { bout, outcome } = row;
    if (outcome !== "red" && outcome !== "blue") {
      const round = bout.endRound != null ? ` · R${bout.endRound}` : "";
      return { name: `${last(bout.red.name)} – ${last(bout.blue.name)}`, text: `· ${noWinnerWords(row)}${round}` };
    }
    const winner = outcome === "red" ? bout.red : bout.blue;
    const loser = outcome === "red" ? bout.blue : bout.red;
    const method = liveMethod(row);
    const when = bout.endRound != null ? ` · R${bout.endRound}${bout.endTime ? ` ${bout.endTime}` : ""}` : "";
    return { name: last(winner.name), text: `gana a ${last(loser.name)}${method ? ` · ${method}` : ""}${when}` };
  });
}

/** «Hoy», «Mañana» (the eve is already «pre»: ufc-today.ts) or the short day, as the side plate. */
function dayWord(event: LiveHeadEvent, now: Date): string {
  const days = diasHastaLaVelada(event, now);
  if (days == null || days <= 0) return "Hoy";
  if (days === 1) return "Mañana";
  return eventDay(event)?.short ?? "Hoy";
}

/** The night's lines before any result: the slots, the main event and who opens the night. */
function nightItems(view: LiveView, event: LiveHeadEvent, now: Date): TickerItem[] {
  const items: TickerItem[] = [];
  const slots = slotsText(eventSlots(event));
  if (slots) items.push({ name: dayWord(event, now), text: slots });
  const main = mainBoutOf(view.rows.map((r) => r.bout));
  if (main) {
    // The mock-up's «Semipesado»: the division without formatWeightClass's «Peso».
    const division = formatWeightClass(main.weightClass).replace(/^Peso /, "");
    items.push({ name: "Estelar", text: `${vs(main)}${division !== "—" ? ` · ${division}` : ""}` });
  }
  const opener = view.state === "previa" ? view.focus?.bout : [...view.rows].sort((a, b) => a.position - b.position)[0]?.bout;
  if (opener && opener.fightId !== main?.fightId) {
    items.push({ name: "Abre la noche", text: vs(opener) });
  }
  return items;
}

export function liveTickerData(view: LiveView, event: LiveHeadEvent, now: Date): LiveTickerData | null {
  if (view.state === "sin") return null;
  const name = shortName(event);
  if (view.state === "previa") {
    const items = nightItems(view, event, now);
    return items.length > 0 ? { label: dayWord(event, now), detail: name, items, live: false } : null;
  }
  const results = resultItems(view.rows);
  if (view.state === "terminado") {
    if (results.length === 0) return null;
    const day = eventDay(event);
    return { label: "Resultados", detail: day ? `${name} · ${day.short}` : name, items: results, live: false };
  }
  // On the air with no result yet (combate, sellando): the band STAYS with the
  // night's lines, so the stage under it never jumps by the ticker's height
  // between previa and terminado.
  const items = results.length > 0 ? results : nightItems(view, event, now);
  return items.length > 0 ? { label: "En directo", detail: name, items, live: true } : null;
}
