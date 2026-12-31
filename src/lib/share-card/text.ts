// [crece-2] What each share card SAYS, from the same data as its page: plain
// strings, no drawing (draw.tsx) and no photos (photo.ts). Mock-up A «La jaula»,
// chosen by the owner on 31-dic-2026 (docs/experiments/2026-12-31-tarjetas-compartir).
// Never odds nor bookmakers here: the picture travels alone, out of the web.

import { cardShortName } from "@/components/fight/fight-face-off";
import { mainBoutOf } from "@/lib/event-card";
import { methodKind } from "@/lib/event-figures";
import { civilDay, eventDisplayName, splitEventName } from "@/lib/eventos-lista";
import { displayLastName } from "@/lib/fight-headline";
import { countCareerFinishes, resolveFinishHighlights } from "@/lib/fighter-highlights";
import { mergeFightHistories } from "@/lib/fight-history";
import { formatMethodCategory, formatRecord, formatWeightClass, isDecisionMethod } from "@/lib/format";
import type { EventDetail, FightDetail, FighterDetail } from "@/lib/types";
import { diaLogicoDeVelada } from "@/lib/ufc-today";

export type PlateTone = "red" | "blue" | "white";
export type Plate = { text: string; tone: PlateTone };

/** «Sáb 16 ene»; with the year when it is not this one («Sáb 5 dic 2015»). */
export function cardDay(iso: string | null, now: Date): string | null {
  const day = civilDay(iso);
  if (!day) return null;
  const year = day.year === now.getUTCFullYear() || isWithinNextMonths(iso, now) ? "" : ` ${day.year}`;
  return `${day.weekday} ${day.day} ${day.month}${year}`;
}

/** In December, January's card needs no year: it is the next one. */
function isWithinNextMonths(iso: string | null, now: Date): boolean {
  const ms = Date.parse(`${iso?.slice(0, 10)}T00:00:00Z`) - now.getTime();
  return ms > 0 && ms < 180 * 86_400_000;
}

/** «A · B» is a separator of the web; on the card it reads as a comma. */
const comma = (text: string) => text.replace(/\s+·\s+/g, ", ");

const roundsText = (n: number | null) => (n ? `${n} asaltos` : null);

/** The surname that names him on the card. A rival still to be named has none. */
export function cardSurname(fighter: { id: number | null; name: string }): string {
  return fighter.id == null ? "Por confirmar" : displayLastName(fighter.name) || fighter.name;
}

export type FightCardText = {
  state: "result" | "upcoming" | "cancelled";
  plate: Plate;
  /** Under the plate: when it ended, or the division and the rounds. */
  sub: string | null;
  /** The card it was on («UFC 331»); only on a result, before it the day says it. */
  event: string | null;
  names: { red: string; blue: string };
  /** The corner left in the dark; null when nobody lost. */
  loser: "red" | "blue" | null;
};

type FightInput = Pick<
  FightDetail,
  | "status" | "winnerId" | "method" | "endRound" | "endTime" | "scheduledRounds" | "weightClass"
  | "isTitleFight" | "isBmfFight" | "eventName" | "eventDate" | "location"
> & { red: { id: number | null; name: string }; blue: { id: number | null; name: string } };

/** «Cinturón del peso ligero, 5 asaltos», «Peso pluma, 3 asaltos». */
function stakes(fight: FightInput): string | null {
  const division = fight.weightClass ? formatWeightClass(fight.weightClass).replace("(F)", "femenino") : null;
  const known = division && division !== "—" ? division : null;
  const what = fight.isBmfFight
    ? "Cinturón BMF"
    : fight.isTitleFight
      ? known
        ? `Cinturón del ${known.toLowerCase()}`
        : "Por el cinturón"
      : known
        ? known.charAt(0) + known.slice(1).toLowerCase()
        : null;
  return [what, roundsText(fight.scheduledRounds)].filter(Boolean).join(", ") || null;
}

export function fightCardText(fight: FightInput, now: Date): FightCardText {
  const names = { red: cardSurname(fight.red), blue: cardSurname(fight.blue) };
  const cardName = cardShortName(fight.eventName, fight.location, fight.eventDate);
  const event = cardName ? comma(cardName) : null;
  if (fight.status === "cancelled") {
    return { state: "cancelled", plate: { text: "Combate cancelado", tone: "white" }, sub: event, event: null, names, loser: null };
  }
  if (fight.winnerId == null && !fight.method?.trim()) {
    const day = cardDay(fight.eventDate, now);
    return {
      state: "upcoming",
      plate: { text: day ?? "Próximamente", tone: "white" },
      sub: stakes(fight),
      event: null,
      names,
      loser: null,
    };
  }

  const winner = fight.winnerId == null ? null : fight.winnerId === fight.red.id ? "red" : fight.winnerId === fight.blue.id ? "blue" : null;
  const decision = isDecisionMethod(fight.method);
  const time = /^\d{1,2}:\d{2}$/.test(fight.endTime?.trim() ?? "") ? fight.endTime!.trim() : null;
  const sub =
    fight.endRound == null
      ? null
      : decision
        ? `Tras ${fight.endRound} ${fight.endRound === 1 ? "asalto" : "asaltos"}`
        : time
          ? `Asalto ${fight.endRound}, minuto ${time}`
          : `Asalto ${fight.endRound}`;
  if (winner == null) {
    const text = decision ? "Empate" : fight.method?.trim() ? formatMethodCategory(fight.method) : "Resultado";
    return { state: "result", plate: { text, tone: "white" }, sub, event, names, loser: null };
  }
  const kind = methodKind(fight.method, 1) ?? "other";
  const how = kind === "ko" ? "KO" : kind === "sub" ? "Sumisión" : kind === "dec" ? "Decisión" : fight.method?.trim() ? formatMethodCategory(fight.method) : null;
  return {
    state: "result",
    plate: { text: `${how ? `${how}, gana` : "Gana"} ${names[winner]}`, tone: winner },
    sub,
    event,
    names,
    loser: winner === "red" ? "blue" : "red",
  };
}

export type EventCardText = { plate: Plate; line: string; mainFightId: number | null };

export function eventCardText(
  event: Pick<EventDetail, "name" | "eventDate" | "startTime" | "prelimsTime" | "earlyPrelimsTime" | "bouts">,
  now: Date,
): EventCardText {
  const main = mainBoutOf(event.bouts);
  const brand = splitEventName(event.name).brand ?? "UFC";
  const known = main != null && main.red.id != null && main.blue.id != null;
  // without a known main event, the event's own name («Payback»); the brand goes in the line under it
  const own = eventDisplayName(event.name);
  const title = known
    ? `${cardSurname(main.red)} vs. ${cardSurname(main.blue)}`
    : own.startsWith(`${brand}: `)
      ? own.slice(brand.length + 2)
      : own;
  const day = cardDay(diaLogicoDeVelada(event) ?? event.eventDate, now);
  const count = event.bouts.length;
  return {
    plate: { text: comma(title), tone: "red" },
    line: [
      // «UFC 48» alone in the plate is not said twice
      title === brand ? null : brand,
      day ? day.toLowerCase() : null,
      count > 0 ? `${count} ${count === 1 ? "combate" : "combates"}` : null,
    ]
      .filter(Boolean)
      .join(", "),
    mainFightId: known ? main.fightId : null,
  };
}

export type FighterCardText = { first: string | null; last: string; record: string | null; finishes: string | null };

export function fighterCardText(
  detail: Pick<FighterDetail, "fighter" | "history" | "espnHistory">,
): FighterCardText {
  const { fighter } = detail;
  const last = displayLastName(fighter.name) || fighter.name;
  // The rest of the name, wherever the surname goes («Zhang Weili», «Rountree Jr.»).
  const first = fighter.name.replace(last, " ").replace(/\s+/g, " ").trim() || null;
  const total = fighter.wins + fighter.losses + fighter.draws;
  // The career's, with the same honest rule as the fighter page (i7): unknown → not said.
  const won = resolveFinishHighlights(
    { winsByKo: fighter.winsByKo, winsBySubmission: fighter.winsBySubmission, firstRoundFinishes: fighter.firstRoundFinishes },
    countCareerFinishes(mergeFightHistories(detail.history, detail.espnHistory)),
    fighter.wins,
  );
  const finishes = [
    won.winsByKo ? `${won.winsByKo} por KO` : null,
    won.winsBySubmission ? `${won.winsBySubmission} por sumisión` : null,
  ].filter(Boolean);
  return {
    first,
    last,
    record: total > 0 ? formatRecord(fighter.wins, fighter.losses, fighter.draws) : null,
    finishes: finishes.length > 0 ? finishes.join(", ") : null,
  };
}
