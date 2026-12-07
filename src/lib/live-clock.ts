import { runningClockSeconds } from "@/lib/fight-timeline";
import { roundBell } from "@/lib/live-event";
import type { LiveRow } from "@/lib/live-view-types";

// ESPN's clock of a fight ON, in words: ONE function for the scoreboard
// (live-head), the film (filmClockOn) and the card's rows (live-bout-row).
// - [reloj] 6-dic (directo-3-reloj.html option 1): a running clock is the
//   time LEFT, as the TV: «quedan».
// - [b-quedan-filas] 7-dic: the rows say it too («Asalto 2 · quedan 3:01»).
// - [b-descanso] 7-dic: between rounds ESPN sends «End of round» and the clock
//   «-»: «Descanso», never «—» or «-».
// - Review 7-dic: also IN_PROGRESS with «-» (roundBell: 21253 spent its whole
//   R1 break so). Never after the LAST round (`lastRound`, when known): there
//   the judges decide, and the clock is just «Asalto 3» (the film's «R3 —»).

export type LiveClock = {
  round: number | null;
  /** The time left («3:01»), when ESPN's clock runs; null in the break or with no clock. */
  left: string | null;
  /** Between two rounds (roundBell: «End R1» at the bell, or IN_PROGRESS «-»), not after the last one. */
  rest: boolean;
};

export const REST_WORD = "Descanso";

export function liveClock(
  period: number | null,
  displayClock: string | null,
  statusName: string | null,
  /** The fight's last scheduled round; at its bell there is no break. Unknown: any bell is one. */
  lastRound?: number | null,
): LiveClock {
  const round = period != null && Number.isFinite(period) ? period : null;
  if (roundBell(statusName, displayClock)) {
    const over = lastRound != null && round != null && round >= lastRound;
    return { round, left: null, rest: !over };
  }
  return { round, left: runningClockSeconds(displayClock) != null ? displayClock!.trim() : null, rest: false };
}

/** «Asalto 2 · quedan 3:01», «Asalto 1 · Descanso», «Asalto 1»; null with nothing to say. */
export function liveClockLine(clock: LiveClock): string | null {
  const what = clock.rest ? REST_WORD : clock.left ? `quedan ${clock.left}` : null;
  if (clock.round == null) return what ? what.charAt(0).toUpperCase() + what.slice(1) : null;
  return what ? `Asalto ${clock.round} · ${what}` : `Asalto ${clock.round}`;
}

// ── The wait for the winner («sellando») ────────────────────────────────────
// [b-jueces] (the owner, 7-dic): the same words in the head, the duel, the
// card's rows and the page's notice, so none of them says it differently.

export const WAIT_TITLE = "Esperando al ganador";
export const JUDGES_TITLE = "Decisión de los jueces";

/** «Decisión de los jueces» at the bell of the last round; «Esperando al ganador» otherwise. */
export function sealingTitle(row: Pick<LiveRow, "lastRound">): string {
  return row.lastRound?.judges ? JUDGES_TITLE : WAIT_TITLE;
}

/** What ESPN closed: «el R3» at the end of the last round, else «el combate» (its Final). */
export function sealingClosed(row: Pick<LiveRow, "lastRound">): string {
  return row.lastRound ? `el R${row.lastRound.round}` : "el combate";
}
