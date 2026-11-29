import { describe, expect, it } from "vitest";

import {
  bonusSummary,
  cardPick,
  favoriteTally,
  formSquares,
  formSummary,
  mainResultHeadline,
  splitEventName,
} from "@/lib/event-card";
import type { EventBout, EventBoutFighter } from "@/lib/types";

// s22, tanda 4, part «evento» (final/v2/evento-pasado.html and
// evento-proximo.html): what the event page WRITES from the data. Pure, so
// each rule has its case here; the page only draws it.

function fighter(id: number, name: string, extra: Partial<EventBoutFighter> = {}): EventBoutFighter {
  return {
    id,
    name,
    nickname: null,
    headshotUrl: null,
    nationality: null,
    wins: 10,
    losses: 2,
    draws: 0,
    rank: null,
    heightCm: null,
    reachCm: null,
    stance: null,
    birthDate: null,
    ...extra,
  };
}

function bout(extra: Partial<EventBout> = {}): EventBout {
  return {
    fightId: 1,
    weightClass: "Light Heavyweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: 5,
    winnerId: null,
    boutOrder: 1,
    cardSegment: "main",
    status: null,
    isTitleFight: false,
    oddsRed: null,
    oddsBlue: null,
    red: fighter(6611, "Jiri Prochazka"),
    blue: fighter(6667, "Navajo Stirling"),
    ...extra,
  };
}

describe("splitEventName", () => {
  it("«UFC Fight Night: Prochazka vs. Stirling» → the series apart, the fight as the title", () => {
    expect(splitEventName("UFC Fight Night: Prochazka vs. Stirling")).toEqual({
      series: "UFC Fight Night",
      title: "Prochazka vs. Stirling",
    });
  });
  it("«Polymarket UFC 334: Gane vs. Hokit» keeps the sponsor in the series", () => {
    expect(splitEventName("Polymarket UFC 334: Gane vs. Hokit").series).toBe("Polymarket UFC 334");
  });
  it("a name with no colon is all title", () => {
    expect(splitEventName("UFC 17")).toEqual({ series: null, title: "UFC 17" });
  });
});

describe("cardPick («Favorito de las casas», rotulo-casas)", () => {
  it("no odds → none", () => {
    expect(cardPick(bout())).toEqual({ kind: "none" });
  });
  it("past fight won by the favourite → a hit, with the favourite's % (Stirling 1,59 / 2,58)", () => {
    const pick = cardPick(bout({ oddsRed: 2.58, oddsBlue: 1.59, winnerId: 6667, method: "KO/TKO" }));
    expect(pick).toEqual({ kind: "fav", corner: "blue", name: "Navajo Stirling", pct: 62, odds: 1.59, hit: true });
  });
  it("past fight won by the underdog → a miss («Sorpresa»)", () => {
    const pick = cardPick(bout({ oddsRed: 1.5, oddsBlue: 2.7, winnerId: 6667, method: "U-DEC" }));
    expect(pick.kind === "fav" && pick.hit).toBe(false);
  });
  it("upcoming fight → no verdict (hit null)", () => {
    const pick = cardPick(bout({ oddsRed: 1.5, oddsBlue: 2.7 }));
    expect(pick.kind === "fav" && pick.hit).toBeNull();
  });
  it("1,92 / 1,91 rounds to 50 % / 50 % → «even»: nobody is the favourite and no «Sorpresa»", () => {
    expect(cardPick(bout({ oddsRed: 1.92, oddsBlue: 1.91, winnerId: 6611, method: "SUB" }))).toEqual({ kind: "even" });
  });
});

describe("favoriteTally (the «Favorito de las casas» box of a past event)", () => {
  it("counts only fights with a result and a favourite; even lines and no odds apart", () => {
    const t = favoriteTally([
      bout({ fightId: 1, oddsRed: 2.58, oddsBlue: 1.59, winnerId: 6667, method: "KO/TKO" }),
      bout({ fightId: 2, oddsRed: 1.5, oddsBlue: 2.7, winnerId: 6667, method: "U-DEC" }),
      bout({ fightId: 3, oddsRed: 1.92, oddsBlue: 1.91, winnerId: 6611, method: "SUB" }),
      bout({ fightId: 4, winnerId: 6611, method: "KO/TKO" }),
    ]);
    expect(t).toEqual({ ok: 1, n: 2, even: 1, noOdds: 1, cells: ["hit", "miss", "even", "none"] });
  });
  it("nothing to count → null (the box is not drawn)", () => {
    expect(favoriteTally([bout({ winnerId: 6611, method: "KO/TKO" })])).toBeNull();
  });
});

describe("mainResultHeadline (the titular of a past event, from its main event)", () => {
  it("KO with 2 seconds left in the round: «Stirling tumba a Prochazka a 2 segundos del final del 2.º asalto»", () => {
    const h = mainResultHeadline(
      bout({ oddsRed: 2.58, oddsBlue: 1.59, winnerId: 6667, method: "KO/TKO", endRound: 2, endTime: "4:58" }),
    );
    expect(h).toEqual({
      pre: "Stirling tumba a Prochazka a ",
      figure: "2",
      post: " segundos del final del 2.º asalto",
      lede: "KO/TKO a los 4:58 del asalto 2. Era el favorito de las casas, con un 62 %.",
      winnerCorner: "blue",
    });
  });
  it("a submission mid-round: «Albazi somete a Costa en el 3.º asalto», the underdog said in the lede", () => {
    const h = mainResultHeadline(
      bout({
        red: fighter(7135, "Amir Albazi"),
        blue: fighter(6706, "Alessandro Costa"),
        oddsRed: 2.7,
        oddsBlue: 1.5,
        winnerId: 7135,
        method: "Submission",
        endRound: 3,
        endTime: "4:34",
      }),
    );
    expect(`${h?.pre}${h?.figure}${h?.post}`).toBe("Albazi somete a Costa en el 3.º asalto");
    expect(h?.lede).toBe("Sumisión a los 4:34 del asalto 3. Las casas iban con Costa, al 64 %.");
  });
  it("a decision: «Vallejos gana a Sterling a los puntos», with the rounds in the lede", () => {
    const h = mainResultHeadline(
      bout({
        red: fighter(6838, "Aljamain Sterling"),
        blue: fighter(6181, "Kevin Vallejos"),
        winnerId: 6181,
        method: "U-DEC",
        endRound: 3,
        endTime: "5:00",
      }),
    );
    expect(`${h?.pre}${h?.figure}${h?.post}`).toBe("Vallejos gana a Sterling a los puntos");
    expect(h?.lede).toBe("Decisión unánime tras 3 asaltos.");
  });
  it("a draw and a no contest name no winner", () => {
    const draw = mainResultHeadline(bout({ method: "M-DEC", endRound: 3, endTime: "5:00" }));
    expect(`${draw?.pre}${draw?.figure}${draw?.post}`).toBe("Prochazka y Stirling empatan");
    const nc = mainResultHeadline(bout({ method: "Overturned", endRound: 1, endTime: "2:00" }));
    expect(`${nc?.pre}${nc?.figure}${nc?.post}`).toBe("Prochazka y Stirling, sin resultado");
  });
  it("no result yet → null (no headline is invented)", () => {
    expect(mainResultHeadline(bout())).toBeNull();
  });
});

describe("bonusSummary (fight_bonuses: never invented)", () => {
  it("no flagged bout → null, the line is not drawn", () => {
    expect(bonusSummary([bout()])).toBeNull();
  });
  it("FOTN per fight and POTN per fighter, by last name and in card order", () => {
    const s = bonusSummary([
      bout({ isFotn: true }),
      bout({ red: fighter(7135, "Amir Albazi", { isPotn: true }), blue: fighter(6706, "Alessandro Costa") }),
    ]);
    expect(s).toEqual({ fotn: ["Prochazka vs. Stirling"], potn: ["Albazi"] });
  });
});

describe("formSummary and formSquares (the streak in the unfolded row)", () => {
  const fights = [
    { result: "win" as const, date: "2026-08-01", opponent: "Jan Błachowicz", method: "KO/TKO" },
    { result: "win" as const, date: "2026-06-20", opponent: "Ion Cutelaba", method: "KO/TKO" },
    { result: "loss" as const, date: "2025-09-27", opponent: "Rodolfo Bellato", method: "U-DEC" },
  ];
  it("past: «Llegaba con 2 victorias seguidas · sus 3 combates en la UFC»", () => {
    expect(formSummary({ fights, total: 3 }, "past")).toEqual({
      lead: "Llegaba con ",
      strong: "2 victorias seguidas",
      count: "sus 3 combates en la UFC",
    });
  });
  it("upcoming: «Llega de una derrota · su único combate en la UFC»; 5 shown of 9 → «los 5 últimos de sus 9»", () => {
    const s = formSummary({ fights: [{ ...fights[2] }], total: 1 }, "upcoming");
    expect(s).toEqual({ lead: "Llega de una ", strong: "derrota", count: "su único combate en la UFC" });
    const nine = formSummary({ fights: [...fights, ...fights.slice(0, 2)], total: 9 }, "upcoming");
    expect(nine?.count).toBe("los 5 últimos de sus 9 combates en la UFC");
  });
  it("no UFC fight → null (the debut text is the page's)", () => {
    expect(formSummary({ fights: [], total: 0 }, "past")).toBeNull();
  });
  it("squares keep the order they come in (newest first: drawn on the LEFT) with month and a full label", () => {
    const sq = formSquares(fights);
    expect(sq.map((s) => s.result)).toEqual(["win", "win", "loss"]);
    expect(sq[0]).toEqual({
      result: "win",
      short: "ago 26",
      label: "Victoria contra Jan Błachowicz, 1 ago 2026 · KO/TKO",
    });
    expect(sq[2].label).toBe("Derrota contra Rodolfo Bellato, 27 sept 2025 · Decisión unánime");
  });
});
