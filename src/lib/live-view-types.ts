// The shared contract of /en-vivo (tanda 6b, wave 0: plan-t6b «Contrato
// compartido» + amendment 2). No piece changes it without stopping and saying so.
//
// Types only, plus one dependency-free constant. Every import here is
// `import type`, so this module drags nothing into a client bundle, and nothing
// new is imported in lib/live-event.ts (the layout's JS budget). The builder
// (buildLiveView) and the extras live in lib/live-view*.ts, which no client
// imports.

import type { CardPick, FavoriteTally } from "@/lib/event-card";
import type { BoutOutcome } from "@/lib/fight-result";
import type { BoutLiveState } from "@/lib/live-event";
import type { JudgesDecision } from "@/lib/live-judges";
import type { LivePause } from "@/lib/live-stats";
import type { WinnerBody } from "@/lib/queries/event-form";
import type { MainFightRaw } from "@/lib/event-figures";
import type { FichaActaRound } from "@/lib/film-ficha";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import type { EventForecasts } from "@/lib/forecasts";
import type { FightPreview } from "@/lib/previews";
import type { CardRoundRow } from "@/lib/queries/card-round-stats";
import type { EventBout, EventDetail, EventWeighIn, LastEventResults, NextEventHero } from "@/lib/types";

/** The seven states the page draws (plan-t6 D2-D7, D9). */
export type LivePageState =
  | "sin"
  | "previa"
  | "combate"
  | "sellando"
  | "resultado"
  | "entre"
  | "terminado";

/** One fight of the night, as /en-vivo shows it. */
export type LiveRow = {
  bout: EventBout;
  state: BoutLiveState;
  /**
   * ESPN says the fight is on: it is in `liveSignals(...).inProgressIds`.
   * A `live` state deduced from the running order is NOT confirmed: only a
   * confirmed row makes the page «combate»; an unconfirmed one counts as
   * next/«entre», and «sellando»/«resultado» beat it (amendment 2).
   */
  confirmed: boolean;
  outcome: BoutOutcome | null;
  pick: CardPick;
  /** 1-based place in the running order: «Combate {position} de {total}». */
  position: number;
  total: number;
  /** ESPN's display clock while it is on («3:12»), else null. */
  clock: string | null;
  /** When it ended (the first `post` sample), else null. */
  endedAt: Date | null;
  /**
   * [b-descanso] ESPN's status name while it is on («STATUS_END_OF_ROUND»…),
   * with `clock`: lib/live-clock.ts says «Descanso» from the two. Optional
   * (7-dic, added to the contract): a row built by hand has none.
   */
  status?: string | null;
  /**
   * [b-jueces] Sealing because ESPN closed the LAST scheduled round and has
   * no Final yet (liveSignals' lastRoundWait): its round, and `judges` when it
   * went the distance («Decisión de los jueces»). `endedAt` is then that
   * «End R{round}». Optional (7-dic): null or absent otherwise.
   */
  lastRound?: { round: number; judges: boolean } | null;
  /**
   * [e-ko-mitad] review 7-dic: ESPN has held a round ended with time left
   * (stoppageHeld): lib/live-clock.ts says «Fin del R2 · esperando a ESPN».
   * Optional: absent, a clock with time left is a clock.
   */
  stopped?: true;
  /**
   * [n-20] The fight is on but stopped (a low blow, an eye poke…): not over, not a break. Optional, as
   * the rest; absent too when the writer has been silent too long to say so (lib/live-view.ts).
   */
  pause?: LivePause;
  /** [n-20] ESPN's clock has stood still (clockHeld) and ESPN has not marked a pause: nobody knows why. */
  clockHeld?: { round: number | null; clock: string };
  /** [n-20] A decision's cards, when ESPN has them and they agree with the result stored (lib/live-judges.ts). */
  judges?: JudgesDecision;
};

export type LiveHeadline = {
  lead: string;
  strong: string | null;
  /** The corner `strong` speaks of, when it is one fighter's surname or figure: it takes that colour (pel-3). */
  strongCorner?: "red" | "blue";
  /** [t6-4] After the strong part («en golpes»); absent in every headline but the result's story. */
  tail?: string;
  small: string | null;
};

/** Everything the page needs to draw itself, computed on the server. */
export type LiveView = {
  state: LivePageState;
  /** The fight the page is about (on, sealing, just decided, next), else null. */
  focus: LiveRow | null;
  rows: LiveRow[];
  /** Fights with a result. */
  resolved: number;
  total: number;
  /** favoriteTally() as is (it matches the home page), null with nothing to count. */
  tally: FavoriteTally | null;
  headline: LiveHeadline;
  /** The text of the page's own live region (one of the two: amendment 10). */
  srMessage: string;
  /** 20 s during the night, 90 s before it starts, none otherwise. */
  refreshSeconds: 20 | 90 | null;
  /**
   * D9b: in «resultado», the fight that comes next (the strip «A continuación»
   * over the duel), else null. Optional: a view built by hand (tests) has none.
   */
  upNext?: LiveRow | null;
};

/** What the page shows besides the card. Not part of LiveSnapshot (it does not grow). */
export type LiveExtras = {
  bodies: { red: WinnerBody | null; blue: WinnerBody | null } | null;
  nextHero: NextEventHero | null;
  lastEvent: LastEventResults | null;
  /** h-13: the body photos of lastEvent's main event winner, for «Así acabó la última» (as the home's «Resultados»). */
  lastWinnerBody: WinnerBody | null;
  /** [d-20] «La sala»: what the idle page draws besides the head (lib/live-sala.ts); null off «sin». */
  sala?: SalaExtras | null;
};

/**
 * [d-20] The reads of «La sala», by phase (lib/live-sala.ts salaPhase): `last`
 * only in «revive» (the last night's main event and its forecasts), `next`
 * only in «semana» (the next card, its weigh-in, its forecasts and previews).
 */
export type SalaExtras = {
  last: {
    mainRaw: MainFightRaw | null;
    samples: FightTimelineSample[];
    acta: FichaActaRound[];
    forecasts: EventForecasts | null;
    /**
     * [d-20] «Revive la última»: the official record per round of the WHOLE
     * last card (getCardRoundStats); null when the read failed (no player,
     * the recap stays). Optional: a `last` built by hand has none.
     */
    cardRounds?: CardRoundRow[] | null;
    /** [crece-6] The main event's body photos, for the two figures of its film. Optional, as cardRounds. */
    bodies?: LiveExtras["bodies"];
  } | null;
  next: {
    event: EventDetail;
    weighIns: EventWeighIn[];
    forecasts: EventForecasts | null;
    previews: Record<number, FightPreview>;
  } | null;
};

/**
 * D9b (the owner, 6-dic; replaces D9 of 1-dic, which kept it 15 min and was
 * too long twice on 5-dic): «resultado» keeps the winner on screen until the
 * next fight is CONFIRMED `in` by ESPN, and at most until
 *   max(end + RESULT_MAX_MS, winner + RESULT_MIN_AFTER_WINNER_MS),
 * where «end» is ESPN's end or, if earlier, the end of the last scheduled
 * round (a slow decision does not stretch it), and «winner» the first `post`
 * sample. The floor is there because a decision's Final can come 12,5 min
 * after the bell: 5 min from the bell alone would never show it. With a
 * winner and no `endedAt`, it lasts until the next confirmed fight.
 */
export const RESULT_MAX_MS = 5 * 60_000;
export const RESULT_MIN_AFTER_WINNER_MS = 3 * 60_000;
