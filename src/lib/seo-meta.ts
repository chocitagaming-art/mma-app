import { eventDisplayName, splitEventName } from "@/lib/eventos-lista";
import { formatRecord, formatWeightClass } from "@/lib/format";
import { isMainEventFinished, resolveLivePhase } from "@/lib/live-event";
import type { EventDetail, FighterDetail } from "@/lib/types";
import { diaLogicoDeVelada } from "@/lib/ufc-today";
import { pastDayText, veladaWhen, veladaWhenSentence } from "@/lib/velada-when";

// [crece-1] What Google shows of the pages with an id: the name first, then the
// words people type next to it («cartelera», «horario», «récord», «resultado»).

/** What fits in one line of a Google result (the same limit as metadatos.test.ts). */
export const TITLE_MAX = 62;
const BRAND = " | MMA STATUS";

type SeoTitle = { absolute: string };

/**
 * `name` plus the first ending that fits, and the brand only when there is room
 * left: Google already writes the site's name over the title. A name too long
 * for any ending stands alone. `absolute`, or the layout's template would add
 * the brand again.
 */
export function seoTitle(name: string, endings: string[]): SeoTitle {
  const title = endings.map((ending) => `${name}${ending}`).find((t) => t.length <= TITLE_MAX) ?? name;
  return { absolute: title.length + BRAND.length <= TITLE_MAX ? `${title}${BRAND}` : title };
}

type EventMetaInput = Pick<
  EventDetail,
  "name" | "status" | "eventDate" | "startTime" | "prelimsTime" | "earlyPrelimsTime" | "bouts"
>;

/**
 * /eventos/[id], before and after its night. 🪤 After 00:00 UTC an American
 * card's date is already «yesterday» with its fights still to come: it is not
 * «resultados» until its live window closes or the main event has a result.
 */
export function eventMeta(event: EventMetaInput, now: Date): { title: SeoTitle; description: string } {
  const name = eventDisplayName(event.name);
  const upcoming =
    event.status === "upcoming" && (event.eventDate == null || event.eventDate >= now.toISOString().slice(0, 10));
  const over = isMainEventFinished(event.bouts) || (!upcoming && resolveLivePhase(event, now) === "none");

  if (over) {
    const day = pastDayText(event.eventDate);
    return {
      title: seoTitle(name, [" · resultados"]),
      description: `Resultados de ${name}${day ? ` (${day.toLowerCase()})` : ""}: ganador, método y asalto de cada combate de la cartelera.`,
    };
  }

  const when = veladaWhen(event);
  const sentence = veladaWhenSentence(event)?.replace(/\u00a0/g, " ");
  const date = sentence ? `, ${sentence}${when?.time ? " (hora de España)" : ""}` : "";
  // ufc.com announces several «TBD vs. TBD» cards at once: without the day,
  // their titles are all the same. «Noche del sáb 6 al dom 7 mar» does not fit
  // after a Fight Night's name: there, the card's own day alone («Sáb 6 mar»).
  const tbd = name !== event.name;
  if (tbd || event.bouts.length === 0) {
    const short = veladaWhen({ eventDate: diaLogicoDeVelada(event) });
    const later = when?.time
      ? "Aquí saldrá la cartelera en cuanto se anuncie."
      : "Aquí saldrán la cartelera y los horarios en cuanto se anuncien.";
    return {
      title: seoTitle(name, when && short ? [` · ${when.day}`, ` · ${short.day}`] : []),
      // The main event may still be open with other bouts already announced.
      description:
        event.bouts.length > 0
          ? `Cartelera de ${splitEventName(event.name).brand ?? "la UFC"}${date}. Los combates anunciados hasta ahora y dónde verlo.`
          : `${name}${date}. ${later}`,
    };
  }
  return {
    title: seoTitle(name, [" · cartelera y horario", " · cartelera"]),
    description: `Cartelera de ${name}${date}. Todos los combates y dónde verlo.`,
  };
}

type FighterMetaInput = Pick<FighterDetail, "latestWeightClass" | "homonymWeightClass"> & {
  fighter: Pick<FighterDetail["fighter"], "wins" | "losses" | "draws">;
};

/** /fighters/[id]. `displayName` already tells a homonym apart («Bruno Silva · Peso Medio»). */
export function fighterMeta(detail: FighterMetaInput, displayName: string): { title: SeoTitle; description: string } {
  const { wins, losses, draws } = detail.fighter;
  const division = detail.latestWeightClass ? formatWeightClass(detail.latestWeightClass) : "";
  // «Peso Paja (F)» reads «peso paja femenino»; a catchweight is nobody's division.
  const weight =
    !detail.homonymWeightClass && division.startsWith("Peso ") && division !== "Peso Pactado"
      ? `, ${division.toLowerCase().replace("(f)", "femenino")}`
      : "";
  const record = wins + losses + draws > 0 ? `: récord ${formatRecord(wins, losses, draws)}` : "";
  return {
    title: seoTitle(displayName, [": récord, peleas y estadísticas", ": récord y peleas"]),
    description: `${displayName}${weight}${record}. Sus peleas con resultado, método y asalto, y sus estadísticas de golpeo y lucha en la UFC.`,
  };
}
