import { describe, expect, it } from "vitest";

import {
  bonusSummary,
  cardHeadline,
  cardPick,
  eventHeaderTitle,
  favoriteTally,
  formSquares,
  formSummary,
  mainBoutOf,
  mainResultHeadline,
  splitEventName,
  upcomingMainHeadline,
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
    expect(t).toEqual({
      ok: 1,
      n: 2,
      even: 1,
      noOdds: 1,
      noDecision: 0,
      pending: 0,
      cells: ["hit", "miss", "even", "none"],
    });
  });
  it("a fight WITH odds that ended in a draw or no contest is «sin ganador», never «sin cuota»", () => {
    const t = favoriteTally([
      bout({ fightId: 1, oddsRed: 2.58, oddsBlue: 1.59, winnerId: 6667, method: "KO/TKO" }),
      bout({ fightId: 2, oddsRed: 1.5, oddsBlue: 2.7, method: "M-DEC" }),
      bout({ fightId: 3, oddsRed: 1.5, oddsBlue: 2.7, method: "Overturned" }),
    ]);
    expect(t).toEqual({
      ok: 1,
      n: 1,
      even: 0,
      noOdds: 0,
      noDecision: 2,
      pending: 0,
      cells: ["hit", "nodecision", "nodecision"],
    });
  });
  it("the night of the event: a fight with odds still to be fought (no winner, no method) is «pending», never «sin ganador»", () => {
    // Saturday after 00:00 UTC: the date is already «yesterday» and the card is
    // still on. 2 results and 3 fights to go used to read «Tres sin ganador».
    const t = favoriteTally([
      bout({ fightId: 1, oddsRed: 2.58, oddsBlue: 1.59, winnerId: 6667, method: "KO/TKO" }),
      bout({ fightId: 2, oddsRed: 1.5, oddsBlue: 2.7, winnerId: 6667, method: "U-DEC" }),
      bout({ fightId: 3, oddsRed: 1.5, oddsBlue: 2.7 }),
      bout({ fightId: 4, oddsRed: 2.1, oddsBlue: 1.8 }),
      bout({ fightId: 5, oddsRed: 1.3, oddsBlue: 3.5 }),
    ]);
    expect(t).toEqual({
      ok: 1,
      n: 2,
      even: 0,
      noOdds: 0,
      noDecision: 0,
      pending: 3,
      cells: ["hit", "miss", "pending", "pending", "pending"],
    });
  });
  it("nothing to count → null (the box is not drawn)", () => {
    expect(favoriteTally([bout({ winnerId: 6611, method: "KO/TKO" })])).toBeNull();
  });
});

describe("eventHeaderTitle (the rótulo over the h1)", () => {
  it("a past event → «Resultados»; an upcoming one → «Próxima velada»", () => {
    expect(eventHeaderTitle({ upcoming: false, live: false, faceOff: false, series: "UFC 333" })).toBe("Resultados");
    expect(eventHeaderTitle({ upcoming: true, live: false, faceOff: false, series: "UFC 333" })).toBe("Próxima velada");
  });
  it("on the air → «En directo», also after 00:00 UTC when the date is already «yesterday» (never «Resultados»)", () => {
    expect(eventHeaderTitle({ upcoming: false, live: true, faceOff: false, series: "UFC 333" })).toBe("En directo");
    expect(eventHeaderTitle({ upcoming: true, live: true, faceOff: false, series: "UFC 333" })).toBe("En directo");
  });
  it("with the face-off the centre panel says «Próxima velada»: the rótulo names the series", () => {
    expect(eventHeaderTitle({ upcoming: true, live: false, faceOff: true, series: "UFC 333" })).toBe("UFC 333");
    expect(eventHeaderTitle({ upcoming: true, live: true, faceOff: true, series: null })).toBe("Cartelera");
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

describe("mainBoutOf (which bout is the main event: only when it is known)", () => {
  it("with bout_order, the lowest one, wherever it comes in the list", () => {
    const main = bout({ fightId: 9, boutOrder: 1 });
    expect(mainBoutOf([bout({ fightId: 8, boutOrder: 2 }), main, bout({ fightId: 7, boutOrder: null })])).toBe(main);
  });
  it("every bout_order NULL and ONE title fight that is not the first (UFC 48: Mir vs. Sylvia) → the title fight", () => {
    const title = bout({ fightId: 11222, boutOrder: null, isTitleFight: true });
    const bouts = [bout({ fightId: 11220, boutOrder: null }), bout({ fightId: 11221, boutOrder: null }), title];
    expect(mainBoutOf(bouts)).toBe(title);
  });
  it("every bout_order NULL and the title fight not the first → the headline never comes from the first by id", () => {
    const first = bout({
      fightId: 11220,
      boutOrder: null,
      red: fighter(1, "Ken Shamrock"),
      blue: fighter(2, "Kimo Leopoldo"),
      winnerId: 1,
      method: "KO/TKO",
      endRound: 1,
      endTime: "1:26",
    });
    const title = bout({
      fightId: 11222,
      boutOrder: null,
      isTitleFight: true,
      red: fighter(3, "Frank Mir"),
      blue: fighter(4, "Tim Sylvia"),
      winnerId: 3,
      method: "Submission",
      endRound: 1,
      endTime: "0:50",
    });
    const main = mainBoutOf([first, title]);
    const h = main ? mainResultHeadline(main) : null;
    expect(`${h?.pre}${h?.figure}${h?.post}`).toBe("Mir somete a Sylvia en el 1.º asalto");
  });
  it("every bout_order NULL and no title fight, or two (UFC 306) → unknown: no headline and no winner photo", () => {
    expect(mainBoutOf([bout({ fightId: 1, boutOrder: null, winnerId: 6611, method: "KO/TKO" }), bout({ fightId: 2, boutOrder: null })])).toBeNull();
    expect(
      mainBoutOf([
        bout({ fightId: 3821, boutOrder: null, isTitleFight: true }),
        bout({ fightId: 3822, boutOrder: null, isTitleFight: true }),
        bout({ fightId: 3823, boutOrder: null }),
      ]),
    ).toBeNull();
    expect(mainBoutOf([])).toBeNull();
  });
  // [b-pre2001] (revisión del 7-dic): la final de un torneo de una noche ya no
  // es cinturón, pero en el UFC 10, el Ultimate Ultimate '95 y el '96 era el
  // combate estelar, y sin bout_order era su ÚNICA marca de ufcstats. Sin esto
  // las tres veladas se quedaban sin titular y sin la foto del ganador.
  it("🔴 no bout_order, no belt and ONE tournament final (UFC 10) → the final, without becoming a title", () => {
    const final = bout({ fightId: 11549, boutOrder: null, isTournamentFinal: true });
    const main = mainBoutOf([bout({ fightId: 11540, boutOrder: null }), final, bout({ fightId: 11541, boutOrder: null })]);
    expect(main).toBe(final);
    expect(main?.isTitleFight).toBe(false);
  });
  it("one belt AND a tournament final (UFC 5) → the belt (the superfight), never the final", () => {
    const superfight = bout({ fightId: 11605, boutOrder: null, isTitleFight: true });
    const final = bout({ fightId: 11604, boutOrder: null, isTournamentFinal: true });
    expect(mainBoutOf([final, superfight])).toBe(superfight);
  });
  it("two tournament finals and no belt (UFC 13: heavy and light) → unknown", () => {
    expect(
      mainBoutOf([
        bout({ fightId: 11514, boutOrder: null, isTournamentFinal: true }),
        bout({ fightId: 11515, boutOrder: null, isTournamentFinal: true }),
      ]),
    ).toBeNull();
  });
});

describe("upcomingMainHeadline (the titular of an upcoming event, from its main event)", () => {
  const win = { result: "win" as const, date: "2026-01-01", opponent: "X", method: "KO/TKO" };
  const loss = { ...win, result: "loss" as const };
  const adesanya = fighter(1, "Israel Adesanya");
  const magomedov = fighter(2, "Shara Magomedov");
  const main = bout({ red: adesanya, blue: magomedov, oddsRed: 1.61, oddsBlue: 2.35 });
  it("«Adesanya llega con 4 derrotas seguidas; Magomedov, de una victoria», with the bookmakers in the lede", () => {
    const h = upcomingMainHeadline(main, {
      1: { fights: [loss, loss, loss, loss, win], total: 15, streak: 4 },
      2: { fights: [win, loss, win], total: 3, streak: 1 },
    });
    expect(h).toEqual({
      pre: "Adesanya llega con ",
      figure: "4",
      post: " derrotas seguidas; Magomedov, de una victoria",
      lede: "Las casas dan a Israel Adesanya un 59 %.",
      winnerCorner: null,
    });
  });
  it("the streak counts past the five squares (the SQL gives it whole); a debutant «debuta en la UFC»", () => {
    const h = upcomingMainHeadline(bout({ red: adesanya, blue: magomedov }), {
      1: { fights: [win, win, win, win, win], total: 6, streak: 6 },
      2: { fights: [], total: 0, streak: 0 },
    });
    expect(`${h?.pre}${h?.figure}${h?.post}`).toBe("Adesanya llega con 6 victorias seguidas; Magomedov debuta en la UFC");
    expect(h?.lede).toBe("Las casas aún no tienen cuota.");
  });
  it("the figure goes to the blue corner when only it has a run", () => {
    const h = upcomingMainHeadline(main, {
      1: { fights: [win], total: 1, streak: 1 },
      2: { fights: [win, win, win], total: 3, streak: 3 },
    });
    expect(h).toMatchObject({ pre: "Adesanya llega de una victoria; Magomedov, con ", figure: "3", post: " victorias seguidas" });
  });
  it("no form (the query failed) or a rival to be named → null", () => {
    expect(upcomingMainHeadline(main, null)).toBeNull();
    expect(upcomingMainHeadline(bout({ blue: fighter(0, "TBD", { id: null }) }), {})).toBeNull();
  });
});

describe("cardHeadline (the titular over an upcoming card, from the odds)", () => {
  it("«Abdullaev, el favorito más claro de la noche: 72 % ante Mairon Santos», with the gaps and the closest in the lede", () => {
    const h = cardHeadline([
      bout({ fightId: 1, oddsRed: 1.61, oddsBlue: 2.35 }),
      bout({ fightId: 2, red: fighter(3, "Nurullo Abdullaev"), blue: fighter(4, "Mairon Santos"), oddsRed: 1.33, oddsBlue: 3.45 }),
      bout({ fightId: 3, red: fighter(5, "Satybaldiev"), blue: fighter(6, "Gnizditskiy"), oddsRed: 1.8, oddsBlue: 2.05 }),
      bout({ fightId: 4 }),
    ]);
    expect(h).toEqual({
      pre: "Abdullaev, el favorito más claro de la noche: ",
      figure: "72",
      post: " % ante Mairon Santos",
      lede: "En 1 de los 4 combates las casas aún no tienen cuota. El más igualado: Satybaldiev contra Gnizditskiy (53 %).",
      winnerCorner: null,
    });
  });
  it("fewer than two favourites → null (there is no «más claro» to name)", () => {
    expect(cardHeadline([bout({ oddsRed: 1.5, oddsBlue: 2.7 }), bout()])).toBeNull();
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
  it("the streak from the SQL counts past the five squares: Stirling 6-0 in the UFC → «6 victorias seguidas»", () => {
    const five = Array.from({ length: 5 }, () => ({ ...fights[0] }));
    expect(formSummary({ fights: five, total: 6, streak: 6 }, "past")).toEqual({
      lead: "Llegaba con ",
      strong: "6 victorias seguidas",
      count: "los 5 últimos de sus 6 combates en la UFC",
    });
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
