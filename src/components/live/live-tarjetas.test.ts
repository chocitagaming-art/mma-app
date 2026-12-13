import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LiveBoutRow } from "@/components/live/live-bout-row";
import { LiveLineRow } from "@/components/live/live-line-row";
import { cardPick } from "@/lib/event-card";
import { boutOutcome } from "@/lib/fight-result";
import { judgesOf } from "@/lib/live-judges";
import type { LiveRow } from "@/lib/live-view-types";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// [n-20] The card while the night is on: a finished fight in one line (1A), the
// judges' scoreboard in the full row (8B) and a fight stopped by a foul (11B).

const fighter = (id: number, name: string): EventBoutFighter => ({
  id, name, nickname: null, headshotUrl: null, nationality: null, wins: 10, losses: 2, draws: 0,
  rank: null, heightCm: null, reachCm: null, stance: null, birthDate: null,
});

function bout(extra: Partial<EventBout> = {}): EventBout {
  return {
    fightId: 7101, weightClass: "Featherweight", method: null, endRound: null, endTime: null, scheduledRounds: 3,
    winnerId: null, boutOrder: 11, cardSegment: "early_prelims", status: null, isTitleFight: false,
    oddsRed: 1.6, oddsBlue: 2.4, red: fighter(1, "Malcolm Wellmaker"), blue: fighter(2, "John Yannis"), ...extra,
  };
}

type Cards = { red: [number, number, number]; blue: [number, number, number] };
const SPLIT: Cards = { red: [29, 28, 28], blue: [28, 29, 29] };

function row(b: EventBout, extra: Partial<LiveRow> = {}, cards?: Cards): LiveRow {
  const outcome = boutOutcome({ winnerId: b.winnerId, method: b.method, redId: b.red.id, blueId: b.blue.id });
  const judges = cards ? judgesOf(b, outcome, { "1": cards.red, "2": cards.blue }) : null;
  return {
    bout: b, state: "finished", confirmed: false, outcome, pick: cardPick(b), position: 3, total: 13, clock: null, endedAt: null,
    ...(judges ? { judges } : {}), ...extra,
  };
}

const decision = bout({ winnerId: 2, method: "Decision", endRound: 3, endTime: "5:00" });
const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const line = (r: LiveRow) => renderToStaticMarkup(createElement(LiveLineRow, { row: r }));
const full = (r: LiveRow, round: number | null = null) => renderToStaticMarkup(createElement(LiveBoutRow, { row: r, round }));

describe("LiveLineRow: a finished fight in one line", () => {
  it("number, who beat whom, the kind of decision and the cards, the winner's figure first", () => {
    const m = line(row(decision, {}, SPLIT));
    expect(text(m)).toBe("Combate 3 Yannis gana a Wellmaker Decisión dividida 28-29, 29-28, 29-28 Sorpresa");
    expect(m).toContain("<b>Yannis</b> gana a Wellmaker");
  });

  it("without cards: the method as the base has it, and the round and the time", () => {
    expect(text(line(row(decision)))).toBe("Combate 3 Yannis gana a Wellmaker Decisión R3 · 5:00 Sorpresa");
    const sub = bout({ winnerId: 1, method: "SUB - Kimura", endRound: 2, endTime: "2:20" });
    expect(text(line(row(sub)))).toBe("Combate 3 Wellmaker gana a Yannis Sumisión (kimura) R2 · 2:20 Favorito");
  });

  it("a draw and a no contest name both, and nobody beats anybody", () => {
    const draw = bout({ method: "Decision", endRound: 3, endTime: "5:00" });
    expect(text(line(row(draw, {}, { red: [28, 28, 29], blue: [28, 28, 28] })))).toBe(
      "Combate 3 Wellmaker – Yannis Empate 28-28, 28-28, 29-28",
    );
    const nc = bout({ method: "NC", endRound: 2, endTime: "1:29" });
    expect(text(line(row(nc)))).toBe("Combate 3 Wellmaker – Yannis Sin resultado R2 · 1:29");
  });

  it("closed with no winner yet (D8): it says so, and no favourite's mark", () => {
    const m = line(row(bout()));
    expect(text(m)).toBe("Combate 3 Wellmaker – Yannis Sin ganador aún");
    expect(m).toContain('data-outcome="pending"');
  });

  it("a KO whose winner is still missing is not a draw", () => {
    const ko = bout({ method: "KO/TKO", endRound: 1, endTime: "2:10" });
    expect(text(line(row(ko)))).toBe("Combate 3 Wellmaker – Yannis Sin ganador aún R1 · 2:10");
  });

  it("the whole line is one link to the fight, as the full row, and the drop finds it", () => {
    const m = line(row(decision));
    expect(m).toMatch(/^<li data-fight="7101"><a\b[^>]*class="fr fr--fin frl"/);
    expect(m).toMatch(/<a\b[^>]*data-testid="bout-row"/);
    expect(m).toContain('href="/fights/7101"');
    expect(m).toContain('data-outcome="blue"');
    expect(m.match(/<a\b/g)).toHaveLength(1);
  });
});

describe("LiveBoutRow (the night over): the judges' scoreboard", () => {
  it("«Decisión dividida R3 · 5:00» over one line per corner, one column per judge", () => {
    const m = full(row(decision, {}, SPLIT));
    expect(text(m)).toContain("Decisión dividida R3 · 5:00 Wellmaker 29 28 28 Yannis 28 29 29 Pluma");
    expect(m).toMatch(/<table class="jb jb--row" aria-label="Tarjetas de los tres jueces">/);
    // each judge's winner stands out
    expect(m.match(/<td class="on">/g)).toHaveLength(3);
    expect(m).not.toContain('class="fr__t"');
    expect(text(m)).toContain("Provisional");
  });

  it("without cards, the row as it was", () => {
    const m = full(row(decision));
    expect(m).toContain('<span class="fr__m">Decisión<small>Pluma</small></span><span class="fr__t">R3 · 5:00</span>');
    expect(m).not.toContain("<table");
  });
});

describe("LiveBoutRow: a fight stopped by a foul", () => {
  const stopped = (reason: string | null) =>
    row(bout(), { state: "live", confirmed: true, clock: "3:31", pause: { reason, round: 2, clock: "3:31" } });

  it("«Parado» and why, with the time left; without a reason, the round", () => {
    const m = full(stopped("low_blow"), 2);
    expect(text(m)).toMatch(/^Parado Golpe bajo · quedan 3:31 /);
    expect(m).toContain('<span class="plate plate--tally"><i class="pz" aria-hidden="true"></i>Parado</span>');
    expect(m).not.toContain("En curso");
    expect(text(full(stopped(null), 2))).toMatch(/^Parado Asalto 2 · quedan 3:31 /);
  });
});
