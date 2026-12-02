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
import type { WinnerBody } from "@/lib/queries/event-form";
import type { EventBout, LastEventResults, NextEventHero } from "@/lib/types";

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
};

export type LiveHeadline = { lead: string; strong: string | null; small: string | null };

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
};

/** What the page shows besides the card. Not part of LiveSnapshot (it does not grow). */
export type LiveExtras = {
  bodies: { red: WinnerBody | null; blue: WinnerBody | null } | null;
  nextHero: NextEventHero | null;
  lastEvent: LastEventResults | null;
  /** h-13: the body photos of lastEvent's main event winner, for «Así acabó la última» (as the home's «Resultados»). */
  lastWinnerBody: WinnerBody | null;
};

/**
 * D9 (the owner, 1-dic): «resultado» keeps the winner on screen until the next
 * fight is CONFIRMED `in` by ESPN, and for 15 minutes from `endedAt` at most.
 * With a winner and no `endedAt`, it lasts until the next confirmed fight.
 * Longer than SEALING_MAX_MS (D8, lib/live-event.ts).
 */
export const RESULT_MAX_MS = 15 * 60_000;
