import { cuentaAtras } from "@/lib/cuenta-atras";
import { displayLastName } from "@/lib/fight-headline";
import { formatDate, formatMethodCategory } from "@/lib/format";
import type { DirectMatchupFight, FightScorecard } from "@/lib/types";

// pc-orden (owner, option A «Retransmisión», 8-dic-2026): the pure pieces of
// the frame shared by /fights/[id] and /enfrentamiento — the judges as plates,
// the centre of the slim bar that stays on top while scrolling, and the other
// meetings of the pair. Pinned by fight-frame.test.ts.

export type JudgePlate = {
  key: string;
  judge: string;
  /** «29-28» when the corner is known; «29 · 28» when it is not. */
  score: string;
  /** The corner this judge scored the winner, or null (even card, or unknown). */
  corner: "red" | "blue" | null;
};

/**
 * The judges' cards as plates. 🪤 Without an official winner (draws and no
 * contests, 82 fights) ufcstats' pair has no anchor: the figures are kept but
 * nobody is told which corner each went to (the rule of the old FightOfficials).
 */
export function judgePlates(cards: FightScorecard[], oriented: boolean): JudgePlate[] {
  return cards.map((card, index) => ({
    // index in the key: repeated judge names are not impossible
    key: `${card.judgeName}-${index}`,
    judge: card.judgeName,
    score: oriented ? `${card.redScore}-${card.blueScore}` : `${card.redScore} · ${card.blueScore}`,
    corner: !oriented
      ? null
      : card.redScore > card.blueScore
        ? "red"
        : card.blueScore > card.redScore
          ? "blue"
          : null,
  }));
}

export type StickyBarInput = {
  state: "finished" | "upcoming" | "live" | "sealing" | "cancelled";
  winnerName: string | null;
  method: string | null;
  endRound: number | null;
  endTime: string | null;
  /** First block of the card (firstSegmentStart); null without a real time. */
  start: Date | null;
  eventDate: string | null;
};

export type StickyBarCenter = { plate: string | null; main: string | null; sub: string | null };

/** What the slim bar says between the two faces: the result, or the countdown. */
export function stickyBarCenter(input: StickyBarInput, now: number): StickyBarCenter | null {
  switch (input.state) {
    case "cancelled":
      return null;
    case "live":
      return { plate: "En curso", main: null, sub: null };
    case "sealing":
      return { plate: "Terminado", main: null, sub: null };
    case "finished": {
      const method = input.method ? formatMethodCategory(input.method) : null;
      const round = input.endRound != null ? `Asalto ${input.endRound}` : null;
      return {
        plate: input.winnerName ? `Gana ${displayLastName(input.winnerName) || input.winnerName}` : "Empate",
        main: input.endTime ?? null,
        sub: [method, round].filter(Boolean).join(" · ") || null,
      };
    }
    case "upcoming": {
      if (!input.start) {
        return { plate: null, main: input.eventDate ? formatDate(input.eventDate) : null, sub: "Previa" };
      }
      const { days, hours, minutes } = cuentaAtras(input.start.getTime(), now);
      return {
        plate: null,
        main: days > 0 ? `${days}d ${hours}h` : `${hours}h ${minutes}m`,
        sub: "Faltan",
      };
    }
  }
}

/** The pair's OTHER fights already fought: not this one, not the ones still to come. */
export function otherMeetings(list: DirectMatchupFight[], fightId: number): DirectMatchupFight[] {
  return list.filter((m) => m.fightId !== fightId && (m.winnerId != null || m.method != null));
}
