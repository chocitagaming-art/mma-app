import { runningClockSeconds } from "@/lib/fight-timeline";
import { roundBell } from "@/lib/live-event";
import type { LivePause } from "@/lib/live-stats";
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
// - [e-ko-mitad] 7-dic: «End of round» with time LEFT on the clock (a KO: 21249
//   sat at «End R2 · 4:15» for minutes) is no clock and no break: «Fin del R2 ·
//   esperando a ESPN». The bell (clock run out) is still «Descanso».
//   Review 7-dic: only once ESPN has HELD it (`held`, lib/live-event
//   stoppageHeld): ESPN also tags a round still being fought «End of round»
//   with its clock running (15409: R3 2:29 → 0:22; 12872: R2). Not held, it is
//   the clock, as before.

export type LiveClock = {
  round: number | null;
  /** The time left («3:01»), when ESPN's clock runs; null in the break or with no clock. */
  left: string | null;
  /** Between two rounds (roundBell: «End R1» at the bell, or IN_PROGRESS «-»), not after the last one. */
  rest: boolean;
  /** [e-ko-mitad] ESPN ended the round with time left and held it (a stoppage it has not closed yet). */
  ended?: true;
};

export const REST_WORD = "Descanso";
/** [e-ko-mitad] What follows «Fin del R2» while ESPN holds a round ended with time left. */
export const ENDED_WAIT = "esperando a ESPN";

/** «Fin del R2»; «Fin del asalto» with no round. */
export function endedWords(round: number | null): string {
  return round != null ? `Fin del R${round}` : "Fin del asalto";
}

export function liveClock(
  period: number | null,
  displayClock: string | null,
  statusName: string | null,
  /** The fight's last scheduled round; at its bell there is no break. Unknown: any bell is one. */
  lastRound?: number | null,
  /** [e-ko-mitad] ESPN has held this «End» clock (stoppageHeld); without it, a clock with time left is a clock. */
  held = false,
): LiveClock {
  const round = period != null && Number.isFinite(period) ? period : null;
  if (roundBell(statusName, displayClock)) {
    const over = lastRound != null && round != null && round >= lastRound;
    return { round, left: null, rest: !over };
  }
  if (held && statusName === "STATUS_END_OF_ROUND" && runningClockSeconds(displayClock) != null) {
    return { round, left: null, rest: false, ended: true };
  }
  return { round, left: runningClockSeconds(displayClock) != null ? displayClock!.trim() : null, rest: false };
}

/** «Asalto 2 · quedan 3:01», «Asalto 1 · Descanso», «Fin del R2 · esperando a ESPN», «Asalto 1»; null with nothing to say. */
export function liveClockLine(clock: LiveClock): string | null {
  if (clock.ended) return `${endedWords(clock.round)} · ${ENDED_WAIT}`;
  const what = clock.rest ? REST_WORD : clock.left ? `quedan ${clock.left}` : null;
  if (clock.round == null) return what ? what.charAt(0).toUpperCase() + what.slice(1) : null;
  return what ? `Asalto ${clock.round} · ${what}` : `Asalto ${clock.round}`;
}

// ── The fight stopped (a foul) [n-20] ───────────────────────────────────────

const PAUSE_REASONS = new Map([
  ["low_blow", "golpe bajo"],
  ["eye_poke", "piquete de ojos"],
]);

/** «golpe bajo», «piquete de ojos»; null with any other reason: it is not said, never made up. */
export function pauseReason(slug: string | null): string | null {
  return (slug && PAUSE_REASONS.get(slug)) || null;
}

/** The row of the card: «Golpe bajo · quedan 3:31»; without a reason, «Asalto 2 · quedan 3:31». */
export function pauseLine(pause: LivePause): string | null {
  const reason = pauseReason(pause.reason);
  if (!reason) return liveClockLine({ round: pause.round, left: pause.clock, rest: false });
  const why = reason.charAt(0).toUpperCase() + reason.slice(1);
  return pause.clock ? `${why} · quedan ${pause.clock}` : why;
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
