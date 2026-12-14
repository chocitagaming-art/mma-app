import { describe, expect, it } from "vitest";

import { favoriteTally } from "@/lib/event-card";
import { mapFightTimelineSample, type FightTimelineSample } from "@/lib/fight-timeline";
import { resolveLivePhase, type LivePhase } from "@/lib/live-event";
import type { LiveSnapshot } from "@/lib/live-snapshot";
import type { LiveFightStats, LiveStatValues } from "@/lib/live-stats";
import { buildLiveView, liveSegmentAt, screenOff } from "@/lib/live-view";
import { RESULT_MAX_MS } from "@/lib/live-view-types";
import type { LiveEventCandidate } from "@/lib/queries/live";
import type { EventBout, EventBoutFighter, EventDetail } from "@/lib/types";

// buildLiveView (tanda 6b, B3) with small inline data: a four-fight card on
// Saturday 21-nov-2026, prelims at 15:00Z (16:00 in Madrid) and the main card
// at 18:00Z (19:00). Running order (position): 101 opens the night, then 102,
// then 103 opens the main card, and 104 is the main event.

const MIN = 60_000;
const PRELIMS = Date.UTC(2026, 10, 21, 15, 0);
const MAIN = Date.UTC(2026, 10, 21, 18, 0);

function pg(ms: number): string {
  return new Date(ms).toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "+00");
}

function fighter(id: number, name: string): EventBoutFighter {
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
  };
}

type Result = { winnerId: number | null; method: string | null; endRound?: number; endTime?: string };

function bout(
  fightId: number,
  boutOrder: number,
  cardSegment: "main" | "prelims",
  red: EventBoutFighter,
  blue: EventBoutFighter,
  odds: [number, number] | null,
): EventBout {
  return {
    fightId,
    weightClass: "Bantamweight",
    method: null,
    endRound: null,
    endTime: null,
    scheduledRounds: boutOrder === 1 ? 5 : 3,
    winnerId: null,
    boutOrder,
    cardSegment,
    status: null,
    isTitleFight: false,
    oddsRed: odds?.[0] ?? null,
    oddsBlue: odds?.[1] ?? null,
    red,
    blue,
  };
}

const YOUSAF = fighter(1, "Shoaib Yousaf");
const MITCHELL = fighter(2, "John Mitchell");
const TOPURIA = fighter(3, "Aleksandre Topuria");
const LUNA = fighter(4, "Santiago Luna");
const CANNONIER = fighter(5, "Jared Cannonier");
const ALISKEROV = fighter(6, "Ikram Aliskerov");
const PROCHAZKA = fighter(7, "Jiri Prochazka");
const STIRLING = fighter(8, "Ryan Stirling");

// Odds chosen for the margin-free %: Topuria 71, Aliskerov 84, Stirling 63.
function card(): EventBout[] {
  return [
    bout(101, 4, "prelims", YOUSAF, MITCHELL, null),
    bout(102, 3, "prelims", TOPURIA, LUNA, [1.33, 3.25]),
    bout(103, 2, "main", CANNONIER, ALISKEROV, [6.0, 1.13]),
    bout(104, 1, "main", PROCHAZKA, STIRLING, [2.6, 1.55]),
  ];
}

function withResult(bouts: EventBout[], fightId: number, result: Result): EventBout[] {
  return bouts.map((b) =>
    b.fightId === fightId
      ? {
          ...b,
          winnerId: result.winnerId,
          method: result.method,
          endRound: result.endRound ?? null,
          endTime: result.endTime ?? null,
        }
      : b,
  );
}

const CANDIDATE: LiveEventCandidate = {
  id: 1100,
  name: "UFC Fight Night: Prochazka vs. Stirling",
  location: "Doha, Qatar",
  broadcast: null,
  mainEventFinished: false,
  eventDate: "2026-11-21",
  startTime: pg(MAIN),
  prelimsTime: pg(PRELIMS),
  earlyPrelimsTime: null,
};

function eventOf(bouts: EventBout[]): EventDetail {
  return {
    id: CANDIDATE.id,
    name: CANDIDATE.name,
    eventDate: CANDIDATE.eventDate,
    location: CANDIDATE.location,
    status: "upcoming",
    startTime: CANDIDATE.startTime,
    imageUrl: null,
    faceoffVideoId: null,
    faceoffVideoTitle: null,
    liveVideoId: null,
    liveVideoTitle: null,
    weighinVideoId: null,
    weighinVideoTitle: null,
    pressVideoId: null,
    pressVideoTitle: null,
    countdownVideoId: null,
    countdownVideoTitle: null,
    broadcast: null,
    ticketUrl: null,
    tagline: null,
    headliner: null,
    source: null,
    sourceId: null,
    earlyPrelimsTime: null,
    prelimsTime: CANDIDATE.prelimsTime,
    bouts,
    cancelledBouts: [],
  };
}

function values(ssl: number, ctrl: number): LiveStatValues {
  return {
    kd: 0, tsl: ssl, tsa: ssl * 2, ssl, ssa: ssl * 2, hl: 0, ha: 0, bl: 0, ba: 0,
    ll: 0, la: 0, tdl: 0, tda: 0, sub: 0, ctrl,
  };
}

type LiveOpts = {
  period?: number;
  clock?: string;
  statusName?: string;
  red?: [number, number];
  blue?: [number, number];
};

// A live_fight_stats row. `red`/`blue` = [sig. strikes, control seconds].
function liveRow(b: EventBout, state: "in" | "post", o: LiveOpts = {}): LiveFightStats {
  const byFighter: Record<string, LiveStatValues> = {};
  if (o.red) byFighter[String(b.red.id)] = values(...o.red);
  if (o.blue) byFighter[String(b.blue.id)] = values(...o.blue);
  return {
    fightId: b.fightId,
    state,
    statusName: o.statusName ?? (state === "post" ? "STATUS_FINAL" : "STATUS_IN_PROGRESS"),
    statusDetail: null,
    period: o.period ?? 3,
    displayClock: o.clock ?? "0:00",
    updatedAt: null,
    byFighter,
  };
}

// The first 'post' sample: liveSignals reads WHEN the fight ended from it.
function postSample(fightId: number, atMs: number): [number, FightTimelineSample[]] {
  return [
    fightId,
    [{ state: "post", statusName: "STATUS_FINAL", period: 3, displayClock: "0:00", byFighter: {}, sampledAt: pg(atMs) }],
  ];
}

type SnapOpts = {
  now: number;
  bouts?: EventBout[];
  live?: LiveFightStats[];
  samples?: [number, FightTimelineSample[]][];
  phase?: LivePhase;
  candidate?: LiveEventCandidate | null;
};

function snap(o: SnapOpts): LiveSnapshot {
  const now = new Date(o.now);
  const candidate = o.candidate === undefined ? CANDIDATE : o.candidate;
  const bouts = o.bouts ?? card();
  return {
    fixture: null,
    now,
    candidate,
    phase: o.phase ?? (candidate ? resolveLivePhase(candidate, now) : "none"),
    event: candidate ? eventOf(bouts) : null,
    weighIns: [],
    liveStats: new Map((o.live ?? []).map((row) => [row.fightId, row])),
    sampleSeries: new Map(o.samples ?? []),
  };
}

const byId = (bouts: EventBout[], id: number) => bouts.find((b) => b.fightId === id) as EventBout;

// 101 won by Yousaf by KO in the 1st round, ended at 15:12Z.
function afterOpener(): EventBout[] {
  return withResult(card(), 101, { winnerId: 1, method: "KO/TKO", endRound: 1, endTime: "2:10" });
}

describe("buildLiveView · the seven states", () => {
  it("sin: no candidate → «sin», no rows, no refresh", () => {
    const view = buildLiveView(snap({ now: PRELIMS, candidate: null }));
    expect(view.state).toBe("sin");
    expect(view.srMessage).toBe("Ahora no hay velada en directo.");
    expect(view.refreshSeconds).toBeNull();
    expect(view.focus).toBeNull();
    expect(view.rows).toEqual([]);
    expect(view.headline).toEqual({ lead: "Ahora no hay", strong: "velada en directo", small: null });
  });

  it("sin: a candidate outside its window and not finished → «sin»", () => {
    const view = buildLiveView(snap({ now: PRELIMS - 3 * 24 * 60 * MIN }));
    expect(view.state).toBe("sin");
    expect(view.refreshSeconds).toBeNull();
  });

  it("previa: the same day, before the window → «La velada empieza hoy a las 16:00.» and 90 s", () => {
    const view = buildLiveView(snap({ now: Date.UTC(2026, 10, 21, 10, 0) }));
    expect(view.state).toBe("previa");
    expect(view.srMessage).toBe("La velada empieza hoy a las 16:00.");
    expect(view.refreshSeconds).toBe(90);
    // The fight that opens the night.
    expect(view.focus?.bout.fightId).toBe(101);
    expect(view.focus?.position).toBe(1);
    // The clearest favourite of the card, from the odds.
    expect(view.headline).toEqual({
      lead: "Las casas ven más claro a",
      strong: "Aliskerov",
      // pel-3: his name goes in his corner's colour, not always in red.
      strongCorner: "blue",
      small: "84 % ante Cannonier.",
    });
  });

  it("previa: the evening before → «mañana»", () => {
    const view = buildLiveView(snap({ now: Date.UTC(2026, 10, 20, 19, 0) }));
    expect(view.state).toBe("previa");
    expect(view.srMessage).toBe("La velada empieza mañana a las 16:00.");
  });

  it("previa: the window is open but ESPN has no fight on yet → still «previa», refreshing every 20 s", () => {
    // 15:05Z: the prelims slot has started, so the opener is deduced «live».
    const view = buildLiveView(snap({ now: PRELIMS + 5 * MIN }));
    expect(view.state).toBe("previa");
    expect(view.refreshSeconds).toBe(20);
    const opener = view.rows.find((r) => r.bout.fightId === 101);
    expect(opener?.confirmed).toBe(false);
    // A deduced «live» is shown as the next fight, never «En curso».
    expect(opener?.state).toBe("next");
    // 16:00 in Madrid has passed: no start time in the past tense of the future.
    expect(view.srMessage).toBe("La velada está a punto de empezar.");
  });

  it("combate: ESPN confirms 102 → «En curso: …», 20 s, the clock and the focus", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: PRELIMS + 40 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 2, clock: "3:12", red: [31, 40], blue: [24, 130] })],
        samples: [postSample(101, PRELIMS + 12 * MIN)],
      }),
    );
    expect(view.state).toBe("combate");
    expect(view.srMessage).toBe("En curso: Aleksandre Topuria contra Santiago Luna.");
    expect(view.refreshSeconds).toBe(20);
    expect(view.focus?.bout.fightId).toBe(102);
    expect(view.focus?.state).toBe("live");
    expect(view.focus?.confirmed).toBe(true);
    expect(view.focus?.clock).toBe("3:12");
    expect(view.focus?.position).toBe(2);
    expect(view.focus?.total).toBe(4);
    // Written from the numbers: Topuria leads on strikes, Luna on control.
    expect(view.headline).toEqual({
      lead: "Topuria va por delante en golpes significativos:",
      strong: "31 a 24",
      small: "Luna suma 2:10 de control.",
    });
  });

  it("sellando: ESPN closed 102 a minute ago and there is no winner → «sellando», 20 s", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: PRELIMS + 40 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post", { period: 3, red: [31, 40], blue: [24, 130] })],
        samples: [postSample(101, PRELIMS + 12 * MIN), postSample(102, PRELIMS + 39 * MIN)],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.srMessage).toBe(
      "Combate terminado. Esperando al ganador: ESPN puede tardar varios minutos en darlo.",
    );
    expect(view.refreshSeconds).toBe(20);
    expect(view.focus?.bout.fightId).toBe(102);
    expect(view.focus?.state).toBe("sealing");
    expect(view.focus?.endedAt?.getTime()).toBe(PRELIMS + 39 * MIN);
    // The mock-up's «Al final del 3.er asalto», from the real round.
    expect(view.headline.lead).toBe("Al final del 3.er asalto, Topuria va por delante en golpes significativos:");
    expect(view.headline.strong).toBe("31 a 24");
  });

  it("sellando with even strikes → the prefix keeps the sentence in lower case", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: PRELIMS + 40 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post", { period: 2, red: [20, 0], blue: [20, 0] })],
        samples: [postSample(101, PRELIMS + 12 * MIN), postSample(102, PRELIMS + 39 * MIN)],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.headline.lead).toBe("Al final del 2.º asalto, igualados en golpes significativos:");
    expect(view.headline.strong).toBe("20 a 20");
  });

  it("resultado: Luna's win, 3 min after ESPN's end → the exact message and 20 s", () => {
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: PRELIMS + 42 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(101, PRELIMS + 12 * MIN), postSample(102, PRELIMS + 39 * MIN)],
      }),
    );
    expect(view.state).toBe("resultado");
    expect(view.srMessage).toBe(
      "Resultado provisional: Santiago Luna gana a Aleksandre Topuria por decisión, asalto 3, 5:00. Perdió el favorito de las casas.",
    );
    expect(view.refreshSeconds).toBe(20);
    expect(view.focus?.bout.fightId).toBe(102);
    expect(view.focus?.outcome).toBe("blue");
    expect(view.focus?.pick).toMatchObject({ kind: "fav", corner: "red", pct: 71, hit: false });
    expect(view.headline).toEqual({
      lead: "Luna gana a Topuria",
      strong: "a los puntos",
      small: "Decisión tras 3 asaltos. Las casas iban con Topuria, al 71 %.",
    });
  });

  it("entre: 16 min after the result, the main card still to come → «Siguiente: …, a las 19:00.»", () => {
    const end = MAIN - 36 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: end + 16 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(101, PRELIMS + 12 * MIN), postSample(102, end)],
      }),
    );
    expect(view.state).toBe("entre");
    expect(view.srMessage).toBe(
      "Entre combates. Siguiente: Jared Cannonier contra Ikram Aliskerov, a las 19:00.",
    );
    expect(view.refreshSeconds).toBe(20);
    expect(view.focus?.bout.fightId).toBe(103);
    expect(view.focus?.state).toBe("next");
    // The last result and the favourite who fell.
    expect(view.headline).toEqual({
      lead: "Luna gana a Topuria y cae el favorito: las casas daban a Topuria un",
      strong: "71 %",
      small: null,
    });
  });

  // [n-18] The same sentence for a women's fight: the favourite is a woman.
  it("entre, tras un combate de mujeres: «cae la favorita» y «cumple como favorita»", () => {
    const end = MAIN - 36 * MIN;
    const after = (winnerId: number) => {
      const bouts = withResult(afterOpener(), 102, { winnerId, method: "Decision", endRound: 3, endTime: "5:00" }).map((b) =>
        b.fightId === 102 ? { ...b, weightClass: "Women's Flyweight" } : b,
      );
      return buildLiveView(
        snap({
          now: end + 16 * MIN,
          bouts,
          live: [liveRow(byId(bouts, 102), "post")],
          samples: [postSample(101, PRELIMS + 12 * MIN), postSample(102, end)],
        }),
      ).headline.lead;
    };
    expect(after(4)).toBe("Luna gana a Topuria y cae la favorita: las casas daban a Topuria un");
    expect(after(3)).toBe("Topuria gana a Luna y cumple como favorita de las casas, con un");
  });

  it("terminado: the main event decided → «Velada terminada: 4 de 4 …», no refresh", () => {
    let bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    bouts = withResult(bouts, 103, { winnerId: 6, method: "Submission", endRound: 1, endTime: "3:30" });
    bouts = withResult(bouts, 104, { winnerId: 8, method: "KO/TKO", endRound: 2, endTime: "4:58" });
    const view = buildLiveView(snap({ now: MAIN + 90 * MIN, bouts }));
    expect(view.state).toBe("terminado");
    expect(view.srMessage).toBe("Velada terminada: 4 de 4 combates resueltos.");
    expect(view.refreshSeconds).toBeNull();
    expect(view.resolved).toBe(4);
    expect(view.total).toBe(4);
    expect(view.focus?.bout.fightId).toBe(104);
    // Round, time and method from the data, never a fixed «por decisión».
    expect(view.headline).toEqual({
      lead: "Stirling tumba a Prochazka a",
      strong: "2 segundos del final del 2.º asalto",
      small: "KO/TKO a los 4:58 del asalto 2. Era el favorito de las casas, con un 63 %.",
    });
    expect(`${view.headline.lead} ${view.headline.strong} ${view.headline.small}`).not.toMatch(/decisi/i);
  });

  it("terminado: a main event by decision says the rounds it went", () => {
    let bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    bouts = withResult(bouts, 103, { winnerId: 6, method: "Submission", endRound: 1, endTime: "3:30" });
    bouts = withResult(bouts, 104, { winnerId: 7, method: "Decision - Split", endRound: 5, endTime: "5:00" });
    const view = buildLiveView(snap({ now: MAIN + 2 * 60 * MIN, bouts }));
    expect(view.state).toBe("terminado");
    expect(view.headline.lead).toBe("Prochazka gana a Stirling");
    expect(view.headline.strong).toBe("a los puntos");
    expect(view.headline.small).toMatch(/^Decisión dividida tras 5 asaltos\./);
  });

  it("terminado: also once the live window has closed (phase «none»)", () => {
    let bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    bouts = withResult(bouts, 103, { winnerId: 6, method: "Submission", endRound: 1, endTime: "3:30" });
    bouts = withResult(bouts, 104, { winnerId: 8, method: "KO/TKO", endRound: 2, endTime: "4:58" });
    const view = buildLiveView(snap({ now: MAIN + 9 * 60 * MIN, bouts, phase: "none" }));
    expect(view.state).toBe("terminado");
    expect(view.refreshSeconds).toBeNull();
  });
});

// [b-jueces] (the owner, 7-dic): ESPN at «End R3» of a 3-round fight, still
// 'in' and with no Final: the judges decide. Not «EN CURSO» with the clock «—».
describe("buildLiveView · b-jueces and b-descanso", () => {
  function endOfRound(fightId: number, period: number, atMs: number): [number, FightTimelineSample[]] {
    return [
      fightId,
      [
        { state: "in", statusName: "STATUS_IN_PROGRESS_2", period, displayClock: "0:15", byFighter: {}, sampledAt: pg(atMs - 25_000) },
        { state: "in", statusName: "STATUS_END_OF_ROUND", period, displayClock: "-", byFighter: {}, sampledAt: pg(atMs) },
      ],
    ];
  }
  const END_R3 = PRELIMS + 33 * MIN;

  it("«End R3» (de 3) con el reloj «-» → «sellando» con lastRound {3, jueces}, y su aviso", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: END_R3 + 7 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 3, clock: "-", statusName: "STATUS_END_OF_ROUND", red: [37, 0], blue: [39, 0] })],
        samples: [postSample(101, PRELIMS + 12 * MIN), endOfRound(102, 3, END_R3)],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.focus?.bout.fightId).toBe(102);
    expect(view.focus?.state).toBe("sealing");
    expect(view.focus?.confirmed).toBe(false);
    expect(view.focus?.endedAt?.getTime()).toBe(END_R3);
    expect(view.focus?.lastRound).toEqual({ round: 3, judges: true });
    expect(view.srMessage).toBe("Fin del 3.er asalto. Decisión de los jueces: ESPN aún no publica el ganador.");
    expect(view.headline.lead).toBe("Al final del 3.er asalto, Luna va por delante en golpes significativos:");
  });

  it("decisión lenta: a los 12,5 min (21254) sigue en «sellando», no pasa a «entre» por el tope de 10 min", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: END_R3 + 12.5 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 3, clock: "-", statusName: "STATUS_END_OF_ROUND" })],
        samples: [postSample(101, PRELIMS + 12 * MIN), endOfRound(102, 3, END_R3)],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.focus?.lastRound?.judges).toBe(true);
  });

  // Review 7-dic: the samples now carry the KO's frozen clock (before they said «-», the judges'), and
  // ONE such sample is no stoppage: ESPN tags a round still being fought «End of round» too (15409).
  function frozenKo(times: number[]): [number, FightTimelineSample[]] {
    return [
      102,
      times.map((t) => ({ state: "in" as const, statusName: "STATUS_END_OF_ROUND", period: 3, displayClock: "2:06", byFighter: {}, sampledAt: pg(t) })),
    ];
  }

  it("KO en el último asalto que ESPN deja en «End R3 · 2:06» más de 45 s (18255): «sellando» sin jueces", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: END_R3 + 2 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 3, clock: "2:06", statusName: "STATUS_END_OF_ROUND" })],
        samples: [postSample(101, PRELIMS + 12 * MIN), frozenKo([END_R3, END_R3 + 2 * MIN])],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.focus?.lastRound).toEqual({ round: 3, judges: false });
    expect(view.focus?.endedAt?.getTime()).toBe(END_R3);
    expect(view.srMessage).toBe("Fin del 3.er asalto. Esperando al ganador: ESPN puede tardar varios minutos en darlo.");
  });

  it("una sola muestra «End R3 · 2:06» (o 24 s con el mismo reloj, 15409) sigue «combate»", () => {
    const bouts = afterOpener();
    for (const times of [[END_R3], [END_R3, END_R3 + 24_000]]) {
      const view = buildLiveView(
        snap({
          now: END_R3 + 30_000,
          bouts,
          live: [liveRow(byId(bouts, 102), "in", { period: 3, clock: "2:06", statusName: "STATUS_END_OF_ROUND" })],
          samples: [postSample(101, PRELIMS + 12 * MIN), frozenKo(times)],
        }),
      );
      expect(view.state).toBe("combate");
      expect(view.focus?.lastRound ?? null).toBeNull();
    }
  });

  it("KO con ESPN parado en «End R2 · 4:15» (no es el último asalto): sigue «combate», sin jueces", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: END_R3,
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 2, clock: "4:15", statusName: "STATUS_END_OF_ROUND" })],
        samples: [postSample(101, PRELIMS + 12 * MIN), endOfRound(102, 2, END_R3 - MIN)],
      }),
    );
    expect(view.state).toBe("combate");
    expect(view.focus?.lastRound ?? null).toBeNull();
    expect(view.focus?.status).toBe("STATUS_END_OF_ROUND");
  });

  it("descanso («End R1», reloj «-»): «combate», y la fila lleva el estado de ESPN para decir «Descanso»", () => {
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: END_R3,
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 1, clock: "-", statusName: "STATUS_END_OF_ROUND" })],
        samples: [postSample(101, PRELIMS + 12 * MIN), endOfRound(102, 1, END_R3 - 20_000)],
      }),
    );
    expect(view.state).toBe("combate");
    expect(view.focus?.clock).toBe("-");
    expect(view.focus?.status).toBe("STATUS_END_OF_ROUND");
    // Not on: no status (only the confirmed row carries ESPN's clock and status).
    expect(view.rows.find((r) => r.bout.fightId === 103)?.status ?? null).toBeNull();
  });

  it("llega el Final con ganador → «resultado», y la espera ya no está", () => {
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "S-DEC", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: END_R3 + 13 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post", { period: 3 })],
        samples: [
          postSample(101, PRELIMS + 12 * MIN),
          [102, [...endOfRound(102, 3, END_R3)[1], ...postSample(102, END_R3 + 12.5 * MIN)[1]]],
        ],
      }),
    );
    expect(view.state).toBe("resultado");
    expect(view.focus?.lastRound ?? null).toBeNull();
  });
});

describe("buildLiveView · priorities (amendment 2, D8, D9)", () => {
  it("estelar sellando → «sellando» and 20 s: the page keeps refreshing", () => {
    let bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    bouts = withResult(bouts, 103, { winnerId: 6, method: "Submission", endRound: 1, endTime: "3:30" });
    const view = buildLiveView(
      snap({
        now: MAIN + 80 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 104), "post", { period: 5 })],
        samples: [postSample(104, MAIN + 79 * MIN)],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.refreshSeconds).toBe(20);
    expect(view.focus?.bout.fightId).toBe(104);
  });

  it("the 3rd fight sealing while the next one is already in its slot (deduced live) → «sellando»", () => {
    // 102 ends at 17:58Z; at 18:01Z the main card slot has started, so
    // computeBoutStates deduces 103 «live» with no ESPN 'in'.
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: MAIN + MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, MAIN - 2 * MIN)],
      }),
    );
    expect(view.state).toBe("sellando");
    expect(view.focus?.bout.fightId).toBe(102);
    const next = view.rows.find((r) => r.bout.fightId === 103);
    expect(next?.confirmed).toBe(false);
    expect(next?.state).toBe("next");
  });

  it("idem with the winner in: a deduced live next fight does not beat «resultado»", () => {
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: MAIN + MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, MAIN - 2 * MIN)],
      }),
    );
    expect(view.state).toBe("resultado");
    expect(view.focus?.bout.fightId).toBe(102);
  });

  // D9b (the owner, 6-dic): ~5 min of result, from ESPN's end or, if earlier,
  // from the end of the last scheduled round; never less than 3 min after
  // the winner (the first 'post'); and the next fight confirmed ends it.
  const at102 = (bouts: EventBout[], samples: FightTimelineSample[], nowMs: number) =>
    buildLiveView(
      snap({ now: nowMs, bouts, live: [liveRow(byId(bouts, 102), "post")], samples: [[102, samples]] }),
    );
  const smp = (state: "in" | "post", statusName: string, period: number, atMs: number): FightTimelineSample => ({
    state,
    statusName,
    period,
    displayClock: "-",
    byFighter: {},
    sampledAt: pg(atMs),
  });
  const SEC = 1_000;

  it("D9b · KO: «resultado» at 4:59 from ESPN's end, «entre» at 5:00", () => {
    const end = MAIN - 40 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "KO/TKO", endRound: 2, endTime: "0:44" });
    const ko = [smp("in", "STATUS_IN_PROGRESS", 2, end - 30 * SEC), smp("post", "STATUS_FINAL", 2, end)];
    expect(at102(bouts, ko, end + 4 * MIN + 59 * SEC).state).toBe("resultado");
    expect(at102(bouts, ko, end + 5 * MIN).state).toBe("entre");
    expect(RESULT_MAX_MS).toBe(5 * MIN);
  });

  it("D9b · slow decision (Andrusca–Osmanli, 12,5 min to the Final): 3 min after the winner, not 0", () => {
    // «End R3» at E; ESPN's Final 12:30 later; the first 'post' 3 s after it.
    const e = MAIN - 60 * MIN;
    const final = e + 12 * MIN + 30 * SEC;
    const post = final + 3 * SEC;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const series = [
      smp("in", "STATUS_IN_PROGRESS", 3, e - 30 * SEC),
      smp("in", "STATUS_END_OF_ROUND", 3, e),
      smp("in", "STATUS_END_OF_FIGHT", 3, final),
      smp("post", "STATUS_FINAL", 3, post),
    ];
    // 5 min from the end of R3 ran out long before the winner: the floor shows it.
    expect(at102(bouts, series, post + 10 * SEC).state).toBe("resultado");
    expect(at102(bouts, series, post + 2 * MIN + 59 * SEC).state).toBe("resultado");
    expect(at102(bouts, series, post + 3 * MIN).state).toBe("entre");
  });

  it("D9b · a decision with its Final 1 min after «End R3»: 5 min from «End R3», the Final does not stretch it", () => {
    const e = MAIN - 60 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const series = [smp("in", "STATUS_END_OF_ROUND", 3, e), smp("post", "STATUS_FINAL", 3, e + MIN)];
    expect(at102(bouts, series, e + 4 * MIN + 59 * SEC).state).toBe("resultado");
    // D9 counted 15 min from the Final; D9b's 5 from the Final would still be on at e + 5:30.
    expect(at102(bouts, series, e + 5 * MIN).state).toBe("entre");
  });

  it("D9b · the end of an EARLIER round is not the last scheduled one (102 is at 3: «End R2» does not count)", () => {
    const e = MAIN - 60 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "KO/TKO", endRound: 3, endTime: "0:30" });
    const series = [smp("in", "STATUS_END_OF_ROUND", 2, e), smp("post", "STATUS_FINAL", 3, e + 6 * MIN)];
    expect(at102(bouts, series, e + 10 * MIN).state).toBe("resultado");
    expect(at102(bouts, series, e + 11 * MIN).state).toBe("entre");
  });

  it("D9b · no scheduled rounds stored: a prelim counts as 3 (live-head's rule), so «End R3» counts", () => {
    const e = MAIN - 60 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" }).map((b) =>
      b.fightId === 102 ? { ...b, scheduledRounds: null } : b,
    );
    const series = [smp("in", "STATUS_END_OF_ROUND", 3, e), smp("post", "STATUS_FINAL", 3, e + MIN)];
    expect(at102(bouts, series, e + 5 * MIN).state).toBe("entre");
  });

  it("D9b · «A continuación»: in «resultado» upNext is the next fight (with its favourite); null otherwise", () => {
    const end = MAIN - 40 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "KO/TKO", endRound: 2, endTime: "0:44" });
    const ko = [smp("post", "STATUS_FINAL", 2, end)];
    const result = at102(bouts, ko, end + MIN);
    expect(result.state).toBe("resultado");
    expect(result.upNext?.bout.fightId).toBe(103);
    expect(result.upNext?.position).toBe(3);
    expect(result.upNext?.pick).toMatchObject({ kind: "fav", corner: "blue", pct: 84 });
    expect(at102(bouts, ko, end + 6 * MIN).upNext ?? null).toBeNull();
    const sealing = at102(afterOpener(), ko, end + MIN);
    expect(sealing.state).toBe("sellando");
    expect(sealing.upNext ?? null).toBeNull();
  });

  it("D9: the next fight CONFIRMED by ESPN ends «resultado» before its 5 min", () => {
    const end = MAIN - 4 * MIN;
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: end + 4 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post"), liveRow(byId(bouts, 103), "in", { period: 1, clock: "4:40" })],
        samples: [postSample(102, end)],
      }),
    );
    expect(view.state).toBe("combate");
    expect(view.focus?.bout.fightId).toBe(103);
  });

  it("D9: a 'post' row with no end sample and a winner → «resultado» until the next confirmed fight", () => {
    // No sample: liveSignals closes 102 at once and gives it no endedAt.
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const quiet = buildLiveView(
      snap({ now: MAIN - 5 * MIN, bouts, live: [liveRow(byId(bouts, 102), "post")] }),
    );
    expect(quiet.state).toBe("resultado");
    expect(quiet.focus?.endedAt).toBeNull();
    const later = buildLiveView(
      snap({ now: MAIN + 60 * MIN, bouts, live: [liveRow(byId(bouts, 102), "post")] }),
    );
    expect(later.state).toBe("resultado");
    const next = buildLiveView(
      snap({
        now: MAIN + 60 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post"), liveRow(byId(bouts, 103), "in", { period: 1 })],
      }),
    );
    expect(next.state).toBe("combate");
  });

  it("D8: sealing past its 10 min with no winner → not «resultado» (nothing to show): «entre»", () => {
    const end = MAIN - 30 * MIN;
    const bouts = afterOpener();
    const view = buildLiveView(
      snap({
        now: end + 11 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, end)],
      }),
    );
    expect(view.state).toBe("entre");
    expect(view.rows.find((r) => r.bout.fightId === 102)?.state).toBe("finished");
    expect(view.focus?.bout.fightId).toBe(103);
    // «Finalizada» with no winner is not a result: only 101 counts.
    expect(view.resolved).toBe(1);
  });

  it("a fight earlier in the order seals AFTER a later one ended → «sellando» on that one", () => {
    // UFC swapped the order: 102 (position 2) ended 50 min ago with Luna's
    // win, and 101 (position 1) closed a minute ago, with no winner yet.
    const now = PRELIMS + 100 * MIN;
    const bouts = withResult(card(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now,
        bouts,
        live: [liveRow(byId(bouts, 101), "post", { period: 3 }), liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, now - 50 * MIN), postSample(101, now - MIN)],
      }),
    );
    expect(view.rows.find((r) => r.bout.fightId === 101)?.state).toBe("sealing");
    expect(view.state).toBe("sellando");
    expect(view.focus?.bout.fightId).toBe(101);
  });

  it("idem with the winner in → «resultado» on the fight that ended last, not on the order", () => {
    const now = PRELIMS + 100 * MIN;
    let bouts = withResult(card(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    bouts = withResult(bouts, 101, { winnerId: 1, method: "KO/TKO", endRound: 1, endTime: "2:10" });
    const view = buildLiveView(
      snap({
        now,
        bouts,
        live: [liveRow(byId(bouts, 101), "post"), liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, now - 50 * MIN), postSample(101, now - 2 * MIN)],
      }),
    );
    expect(view.state).toBe("resultado");
    expect(view.focus?.bout.fightId).toBe(101);
  });

  it("a draw with its method is a result too, and the message says so", () => {
    const bouts = withResult(afterOpener(), 102, { winnerId: null, method: "M-DEC", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: PRELIMS + 42 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, PRELIMS + 39 * MIN)],
      }),
    );
    expect(view.state).toBe("resultado");
    expect(view.focus?.outcome).toBe("draw");
    expect(view.srMessage).toBe(
      "Resultado provisional: Aleksandre Topuria y Santiago Luna empatan por decisión mayoritaria, asalto 3, 5:00.",
    );
  });
});

// [n-20] The two things the live loop adds to the row: the judges' cards and the pause.
describe("buildLiveView · the judges' cards", () => {
  const judges = { "3": [29, 28, 28], "4": [28, 29, 29] } as LiveFightStats["judges"];
  const decided = (winnerId: number, j: LiveFightStats["judges"]) => {
    const bouts = withResult(afterOpener(), 102, { winnerId, method: "Decision", endRound: 3, endTime: "5:00" });
    return buildLiveView(
      snap({
        now: PRELIMS + 41 * MIN,
        bouts,
        live: [{ ...liveRow(byId(bouts, 102), "post"), ...(j ? { judges: j } : {}) }],
        samples: [postSample(102, PRELIMS + 40 * MIN)],
      }),
    );
  };

  it("the kind of decision is said the same night, in the headline and to the screen reader", () => {
    const view = decided(4, judges);
    expect(view.state).toBe("resultado");
    expect(view.focus?.judges).toEqual({ method: "S-DEC", cards: [[29, 28], [28, 29], [28, 29]], votes: 2 });
    expect(view.headline.small).toContain("Decisión dividida tras 3 asaltos.");
    expect(view.srMessage).toBe(
      "Resultado provisional: Santiago Luna gana a Aleksandre Topuria por decisión dividida, asalto 3, 5:00. Perdió el favorito de las casas.",
    );
  });

  it("no cards, or cards that contradict the winner → «Decisión», as before", () => {
    for (const view of [decided(4, undefined), decided(3, judges)]) {
      expect(view.focus?.judges ?? null).toBeNull();
      expect(view.srMessage).toContain("por decisión, asalto 3");
    }
  });
});

describe("buildLiveView · a fight stopped by a foul", () => {
  // 401937587, 13-dic, 01:27:21Z: «End R2 · 3:31» held for five minutes.
  const stopped = (pause: LiveFightStats["pause"], rounds = 3, silentMs = 0) => {
    const bouts = afterOpener().map((b) => (b.fightId === 102 ? { ...b, scheduledRounds: rounds } : b));
    const at = PRELIMS + 40 * MIN;
    return buildLiveView(
      snap({
        now: at + 5 * MIN,
        bouts,
        live: [{
          ...liveRow(byId(bouts, 102), "in", { period: 2, clock: "3:31", statusName: "STATUS_END_OF_ROUND" }),
          updatedAt: pg(at + 5 * MIN - silentMs),
          ...(pause ? { pause } : {}),
        }],
        samples: [[102, [{ state: "in", statusName: "STATUS_END_OF_ROUND", period: 2, displayClock: "3:31", byFighter: {}, sampledAt: pg(at) }]]],
      }),
    );
  };
  const PAUSE = { reason: "low_blow", round: 2, clock: "3:31" };

  it("stays «combate», with ESPN's clock and no «Fin del R2» nor break", () => {
    const view = stopped(PAUSE);
    expect(view.state).toBe("combate");
    expect(view.focus?.pause).toEqual(PAUSE);
    expect(view.focus).toMatchObject({ clock: "3:31", status: null });
    expect(view.focus?.stopped).toBeUndefined();
    expect(view.srMessage).toBe(
      "Combate parado por golpe bajo: Aleksandre Topuria contra Santiago Luna. No ha terminado.",
    );
    // the control: with no pause, ESPN's «End R2» with time left, held
    expect(stopped(undefined).focus?.stopped).toBe(true);
  });

  it("nor «Esperando al ganador» when it is the last round", () => {
    expect(stopped(PAUSE, 2).state).toBe("combate");
    expect(stopped(undefined, 2).state).toBe("sellando");
  });

  it("with no reason, or one we do not know: «Combate parado», nothing made up", () => {
    for (const reason of [null, "glove"]) {
      expect(stopped({ ...PAUSE, reason }).srMessage).toBe(
        "Combate parado: Aleksandre Topuria contra Santiago Luna. No ha terminado.",
      );
    }
  });

  it("the writer down for 2 min: nobody knows if it goes on → no notice, and no end nor break made up either", () => {
    for (const rounds of [3, 2]) {
      const alive = stopped(PAUSE, rounds, 119_000);
      expect(alive.focus?.pause).toEqual(PAUSE);
      for (const silent of [121_000, 4 * MIN]) {
        const view = stopped(PAUSE, rounds, silent);
        expect(view.state).toBe("combate");
        expect(view.focus?.pause).toBeUndefined();
        expect(view.focus?.clockHeld).toBeUndefined();
        expect(view.focus?.stopped).toBeUndefined();
        expect(view.focus).toMatchObject({ clock: "3:31", status: null });
        expect(view.srMessage).toBe("En curso: Aleksandre Topuria contra Santiago Luna.");
      }
    }
  });
});

// [n-20] The second sign: ESPN marks the pause late. 22271 (401937587, 13-dic), its real samples:
// R2 3:31 «in progress» from 01:21:54Z to 01:26:48Z, with no pause (the one before, at 4:15, was lifted).
describe("buildLiveView · 22271: ESPN's clock stands still and it has not said why", () => {
  // the night of 13-dic moved to this file's card: 01:21:54Z is PRELIMS + 40 min
  const HELD = PRELIMS + 40 * MIN;
  const at = (clock: string) => HELD + Date.parse(`2026-12-13T${clock}Z`) - Date.parse("2026-12-13T01:21:54Z");
  type Over = { row?: LiveOpts; tail?: Partial<FightTimelineSample>; pause?: LiveFightStats["pause"]; pass?: string | null; state?: "in" | "post" };
  const seen = (clock: string, { row = {}, tail = {}, pause, pass = clock, state = "in" }: Over = {}) => {
    const bouts = afterOpener();
    const smp = (over: Partial<FightTimelineSample>, ms: number): FightTimelineSample => ({
      state: "in", statusName: "STATUS_IN_PROGRESS_2", period: 2, displayClock: "3:31", byFighter: {}, sampledAt: pg(ms), ...over,
    });
    return buildLiveView(
      snap({
        now: at(clock),
        bouts,
        live: [{
          ...liveRow(byId(bouts, 102), state, { period: 2, clock: "3:31", statusName: "STATUS_IN_PROGRESS_2", ...row }),
          updatedAt: pass && pg(at(pass)),
          ...(pause ? { pause } : {}),
        }],
        samples: [
          [102, [
            smp({ displayClock: "4:15" }, HELD - 40_000),
            smp(tail, HELD),
            // a figure ESPN corrected with the clock still: the same standstill
            smp(tail, HELD + 31_000),
          ]],
        ],
      }),
    ).focus;
  };
  const NEUTRAL = { round: 2, clock: "3:31" };

  it("01:23:16 (82 s): nothing yet; 01:23:30 (96 s): the neutral notice", () => {
    expect(seen("01:23:16")?.clockHeld).toBeUndefined();
    expect(seen("01:23:23")?.clockHeld).toBeUndefined();
    expect(seen("01:23:24")?.clockHeld).toEqual(NEUTRAL);
    const focus = seen("01:23:30");
    expect(focus).toMatchObject({ state: "live", clock: "3:31", clockHeld: NEUTRAL });
    expect(focus?.pause).toBeUndefined();
    expect(focus?.stopped).toBeUndefined();
  });

  it("01:27:21: ESPN's mark arrives → the notice with its reason, not this one", () => {
    const pause = { reason: "low_blow", round: 2, clock: "3:31" };
    const focus = seen("01:27:21", { row: { statusName: "STATUS_END_OF_ROUND" }, pause });
    expect(focus?.pause).toEqual(pause);
    expect(focus?.clockHeld).toBeUndefined();
    // and with the status still «in progress»
    expect(seen("01:27:21", { pause })?.clockHeld).toBeUndefined();
  });

  it("01:29:16: the final → nothing", () => {
    expect(seen("01:29:16", { state: "post", row: { clock: "1:28" } })?.clockHeld).toBeUndefined();
  });

  it("the clock goes down or the round changes → gone, even before the new sample", () => {
    expect(seen("01:25:19", { row: { clock: "3:12" } })?.clockHeld).toBeUndefined();
    expect(seen("01:25:19", { row: { period: 3 } })?.clockHeld).toBeUndefined();
  });

  it("the round run out, or a break, is no standstill", () => {
    for (const clock of ["0:01", "0:00", "-"]) {
      expect(seen("01:25:19", { row: { clock }, tail: { displayClock: clock } })?.clockHeld, clock).toBeUndefined();
    }
    const end = { statusName: "STATUS_END_OF_ROUND" };
    expect(seen("01:25:19", { row: end, tail: end })?.clockHeld).toBeUndefined();
  });

  it("the writer down: five minutes since its last pass say nothing of ESPN", () => {
    // it fell right after the sample, and once the clock had stood for 96 s
    expect(seen("01:26:54", { pass: "01:22:04" })?.clockHeld).toBeUndefined();
    expect(seen("01:28:30", { pass: "01:23:30" })?.clockHeld).toBeUndefined();
  });

  it("the screen reader hears it too, and never that the fight is stopped", () => {
    const bouts = afterOpener();
    const said = buildLiveView(
      snap({
        now: at("01:23:30"),
        bouts,
        live: [liveRow(byId(bouts, 102), "in", { period: 2, clock: "3:31" })],
        samples: [[102, [{ state: "in", statusName: "STATUS_IN_PROGRESS", period: 2, displayClock: "3:31", byFighter: {}, sampledAt: pg(HELD) }]]],
      }),
    );
    expect(said.state).toBe("combate");
    expect(said.srMessage).toBe(
      "En curso: Aleksandre Topuria contra Santiago Luna. El reloj está parado y ESPN aún no dice por qué.",
    );
  });
});

describe("buildLiveView · rows, counts and the 50 %", () => {
  // [n-20] (the owner, 13-dic, option 1A): the order of the night, 1 → N, from
  // before it starts until it ends; only then the official order.
  const order = (view: ReturnType<typeof buildLiveView>) => view.rows.map((r) => r.position);

  it("n-20: 1 → N in the order of the night, whatever is on, next or finished", () => {
    expect(order(buildLiveView(snap({ now: PRELIMS - 60 * MIN })))).toEqual([1, 2, 3, 4]);

    const bouts = afterOpener();
    const live = buildLiveView(
      snap({ now: PRELIMS + 40 * MIN, bouts, live: [liveRow(byId(bouts, 102), "in", { period: 1 })] }),
    );
    expect(live.state).toBe("combate");
    expect(live.rows.map((r) => r.bout.fightId)).toEqual([101, 102, 103, 104]);
    expect(order(live)).toEqual([1, 2, 3, 4]);

    const done = withResult(bouts, 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const after = buildLiveView(snap({ now: MAIN - 10 * MIN, bouts: done }));
    expect(after.rows.find((r) => r.bout.fightId === 103)?.state).toBe("next");
    expect(order(after)).toEqual([1, 2, 3, 4]);
  });

  it("n-20: with early prelims, each slot is one run, in the order of the night", () => {
    const early: EventBout = { ...bout(105, 6, "prelims", fighter(9, "Ana Uno"), fighter(10, "Eva Dos"), null), cardSegment: "early_prelims" };
    const early2: EventBout = { ...bout(106, 5, "prelims", fighter(11, "Ida Tres"), fighter(12, "Uma Cuatro"), null), cardSegment: "early_prelims" };
    const view = buildLiveView(
      snap({ now: PRELIMS + 5 * MIN, bouts: [...card(), early2, early], live: [liveRow(early, "in", { period: 1 })] }),
    );
    expect(view.rows.map((r) => `${r.bout.cardSegment}:${r.bout.fightId}`)).toEqual([
      "early_prelims:105",
      "early_prelims:106",
      "prelims:101",
      "prelims:102",
      "main:103",
      "main:104",
    ]);
  });

  it("a withdrawn prelim left «pending» keeps its place; over, the official order", () => {
    // 101 was pulled mid-night and never marked cancelled (event 1062).
    let bouts = withResult(card(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const onMain = buildLiveView(
      snap({
        now: MAIN + 10 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post"), liveRow(byId(bouts, 103), "in", { period: 1 })],
      }),
    );
    expect(onMain.state).toBe("combate");
    expect(onMain.rows.find((r) => r.bout.fightId === 101)?.state).toBe("pending");
    expect(order(onMain)).toEqual([1, 2, 3, 4]);

    bouts = withResult(bouts, 103, { winnerId: 6, method: "Submission", endRound: 1, endTime: "3:30" });
    bouts = withResult(bouts, 104, { winnerId: 8, method: "KO/TKO", endRound: 2, endTime: "4:58" });
    const over = buildLiveView(snap({ now: MAIN + 90 * MIN, bouts }));
    expect(over.state).toBe("terminado");
    expect(over.rows.map((r) => r.bout.fightId)).toEqual([104, 103, 102, 101]);
    expect(over.srMessage).toBe("Velada terminada: 3 de 4 combates resueltos.");
  });

  it("terminado: a D8 fight closed with no winner nor method is not counted as resolved", () => {
    let bouts = withResult(afterOpener(), 103, { winnerId: 6, method: "Submission", endRound: 1, endTime: "3:30" });
    bouts = withResult(bouts, 104, { winnerId: 8, method: "KO/TKO", endRound: 2, endTime: "4:58" });
    const view = buildLiveView(
      snap({
        now: MAIN + 90 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, MAIN - 30 * MIN)],
      }),
    );
    expect(view.state).toBe("terminado");
    expect(view.rows.find((r) => r.bout.fightId === 102)).toMatchObject({ state: "finished", outcome: null });
    expect(view.resolved).toBe(3);
    expect(view.srMessage).toBe("Velada terminada: 3 de 4 combates resueltos.");
  });

  it("each row carries its outcome, pick and end; «N de M» counts the finished ones", () => {
    const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" });
    const view = buildLiveView(
      snap({
        now: PRELIMS + 42 * MIN,
        bouts,
        live: [liveRow(byId(bouts, 102), "post")],
        samples: [postSample(102, PRELIMS + 39 * MIN)],
      }),
    );
    expect(view.resolved).toBe(2);
    expect(view.total).toBe(4);
    const opener = view.rows.find((r) => r.bout.fightId === 101);
    expect(opener).toMatchObject({ state: "finished", outcome: "red", pick: { kind: "none" }, clock: null });
    const main = view.rows.find((r) => r.bout.fightId === 104);
    expect(main).toMatchObject({ state: "pending", outcome: null, confirmed: false, endedAt: null });
  });

  it("50/50: the tally is favoriteTally as is, and the headline names no favourite", () => {
    const even = card().map((b) => (b.fightId === 102 ? { ...b, oddsRed: 1.91, oddsBlue: 1.91 } : b));
    const bouts = withResult(
      withResult(even, 101, { winnerId: 1, method: "KO/TKO", endRound: 1, endTime: "2:10" }),
      102,
      { winnerId: 4, method: "Decision", endRound: 3, endTime: "5:00" },
    );
    const end = MAIN - 36 * MIN;
    const s = snap({
      now: end + 16 * MIN,
      bouts,
      live: [liveRow(byId(bouts, 102), "post")],
      samples: [postSample(102, end)],
    });
    const view = buildLiveView(s);
    expect(view.state).toBe("entre");
    expect(view.tally).toEqual(favoriteTally(bouts));
    const text = `${view.headline.lead} ${view.headline.strong ?? ""} ${view.headline.small ?? ""}`;
    expect(text).not.toMatch(/favorit|las casas daban/i);
    const result = buildLiveView({ ...s, now: new Date(end + 2 * MIN) }, new Date(end + 2 * MIN));
    expect(result.state).toBe("resultado");
    expect(result.srMessage).not.toMatch(/favorit/i);
  });

  it("the tally is null with nothing to count yet", () => {
    const view = buildLiveView(snap({ now: Date.UTC(2026, 10, 21, 10, 0) }));
    expect(view.tally).toBeNull();
    expect(view.resolved).toBe(0);
  });
});

describe("screenOff: the off screen never reads the page state (P0-3)", () => {
  const video = { videoId: "abcdefghijk", title: "UFC Doha | Preliminares", channel: null, state: "video" as const };

  it("between two prelims, with the free stream → null (the same player stays)", () => {
    expect(screenOff(video, false, "prelims")).toBeNull();
  });

  it("the main card slot with no free video → «estelar»", () => {
    expect(screenOff(null, false, "main")).toBe("estelar");
    expect(screenOff("off", false, "main")).toBe("estelar");
  });

  it("before the first slot with no video → «previa»; prelims with no video → «sin-senal»", () => {
    expect(screenOff(null, false, null)).toBe("previa");
    expect(screenOff(null, false, "prelims")).toBe("sin-senal");
  });

  it("a hand-written id with no title paints no player (EventLiveEmbed) → the off screen", () => {
    const untitled = { videoId: "abcdefghijk", title: null, channel: null, state: "video" as const };
    expect(screenOff(untitled, false, "prelims")).toBe("sin-senal");
    expect(screenOff(untitled, false, "main")).toBe("estelar");
  });

  it("the event over → «terminado» (EventLiveEmbed paints nothing with eventOver)", () => {
    expect(screenOff(video, true, "main")).toBe("terminado");
  });

  it("liveSegmentAt: the slot on the air from the event times", () => {
    expect(liveSegmentAt(CANDIDATE, new Date(PRELIMS - MIN))).toBeNull();
    expect(liveSegmentAt(CANDIDATE, new Date(PRELIMS + MIN))).toBe("prelims");
    expect(liveSegmentAt(CANDIDATE, new Date(MAIN + MIN))).toBe("main");
  });
});

// [e-ko-mitad] review (7-dic): a round ESPN ended with time left is a stoppage
// (the row's `stopped`) only once ESPN has held it 90 s (stoppageHeld): ESPN
// also tags a round still being fought «End of round» (15409, 12872).
describe("buildLiveView · e-ko-mitad: la fila sabe si ESPN sostiene el fin de asalto con tiempo", () => {
  const KO = PRELIMS + 25 * MIN;
  function koView(now: number, updatedAt: string | null = null) {
    const bouts = afterOpener();
    return buildLiveView(
      snap({
        now,
        bouts,
        live: [{ ...liveRow(byId(bouts, 102), "in", { period: 2, clock: "4:15", statusName: "STATUS_END_OF_ROUND" }), updatedAt }],
        samples: [
          postSample(101, PRELIMS + 12 * MIN),
          [102, [{ state: "in", statusName: "STATUS_END_OF_ROUND", period: 2, displayClock: "4:15", byFighter: {}, sampledAt: pg(KO) }]],
        ],
      }),
    );
  }

  it("21249: «End R2 · 4:15» recién llegado → en curso y sin `stopped` (puede seguir el asalto)", () => {
    const view = koView(KO + 30_000);
    expect(view.state).toBe("combate");
    expect(view.focus?.stopped ?? false).toBe(false);
  });

  it("21249: el mismo «End R2 · 4:15» 90 s después → `stopped` (Fin del R2 · esperando a ESPN)", () => {
    const view = koView(KO + 90_000);
    expect(view.state).toBe("combate");
    expect(view.focus?.stopped).toBe(true);
  });

  // Codex review (R3): the ingest down right after the «End» (its last pass, the row's updated_at)
  // is no stoppage, however long the page waits; with the writer alive, the same 90 s.
  it("la ingesta cae tras el «End R2 · 4:15» → sin `stopped` aunque pasen 5 min; viva, `stopped`", () => {
    expect(koView(KO + 5 * MIN, pg(KO + 10_000)).focus?.stopped ?? false).toBe(false);
    expect(koView(KO + 5 * MIN, pg(KO + 5 * MIN - 5_000)).focus?.stopped).toBe(true);
  });
});

// [t6-4] Mejora 4: when the result falls, the headline adds the sentence with
// the strikes per round (lib/live-round-winner.ts resultStory), from ESPN's
// samples. Without every round in the samples, today's headline.
describe("buildLiveView · [t6-4] la frase de los golpes en el titular del resultado", () => {
  const at = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(/\.\d+Z$/, "+00");
  const smp = (period: number, clock: string, red: number, blue: number, ms: number, state = "in") => {
    const x = mapFightTimelineSample({
      state,
      status_name: state === "post" ? "STATUS_FINAL" : `STATUS_IN_PROGRESS`,
      period,
      display_clock: clock,
      stats: { 3: { ssl: red }, 4: { ssl: blue } },
      sampled_at: at(ms),
    });
    if (!x) throw new Error("bad sample");
    return x;
  };
  const end = PRELIMS + 39 * MIN;
  const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision - Unanimous", endRound: 3, endTime: "5:00" });
  // Luna (blue) lands more in every round: 30 a 10 in all.
  const night = [
    smp(1, "0:00", 4, 9, end - 16 * MIN),
    smp(2, "0:00", 7, 20, end - 10 * MIN),
    smp(3, "0:00", 10, 30, end - 4 * MIN),
    smp(3, "0:00", 10, 30, end, "post"),
  ];

  it("resultado: «Luna gana a Topuria a los puntos tras dominar los tres asaltos: 30 a 10 en golpes»", () => {
    const view = buildLiveView(
      snap({ now: end + 2 * MIN, bouts, live: [liveRow(byId(bouts, 102), "post")], samples: [postSample(101, PRELIMS + 12 * MIN), [102, night]] }),
    );
    expect(view.state).toBe("resultado");
    expect(view.headline).toEqual({
      lead: "Luna gana a Topuria a los puntos tras dominar los tres asaltos:",
      strong: "30 a 10",
      tail: "en golpes",
      small: "Decisión unánime tras 3 asaltos. Las casas iban con Topuria, al 71 %.",
    });
  });

  // Review 8-dic (Codex, finding 1): the R3's last sample 3 minutes before the
  // bell and then the official result: the R3 has no close, so no sentence
  // with its half figures («tras dominar los tres asaltos: 21 a 16»).
  it("el R3 sin cierre (su última muestra a 3:00 del final, sin campana ni 'post'): el titular de siempre", () => {
    const open = [smp(1, "0:00", 4, 9, end - 16 * MIN), smp(2, "0:00", 7, 20, end - 10 * MIN), smp(3, "3:00", 8, 24, end - 3 * MIN)];
    const view = buildLiveView(
      snap({ now: end + 2 * MIN, bouts, live: [liveRow(byId(bouts, 102), "post")], samples: [postSample(101, PRELIMS + 12 * MIN), [102, open]] }),
    );
    expect(view.state).toBe("resultado");
    expect(view.headline).toEqual({
      lead: "Luna gana a Topuria",
      strong: "a los puntos",
      small: "Decisión unánime tras 3 asaltos. Las casas iban con Topuria, al 71 %.",
    });
  });

  it("sin las muestras de todos los asaltos: el titular de siempre", () => {
    const view = buildLiveView(
      snap({ now: end + 2 * MIN, bouts, live: [liveRow(byId(bouts, 102), "post")], samples: [postSample(102, end)] }),
    );
    expect(view.headline).toEqual({
      lead: "Luna gana a Topuria",
      strong: "a los puntos",
      small: "Decisión unánime tras 3 asaltos. Las casas iban con Topuria, al 71 %.",
    });
  });
});

// Review 8-dic: the ingestion keeps, each pass, only the corners ESPN served.
// With one corner never sampled, its strikes would read 0 in every round and
// the headline would make up a «dominar los tres asaltos: 30 a 0».
describe("buildLiveView · [t6-4] con muestras de un solo rincón no hay frase", () => {
  const at = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(/\.\d+Z$/, "+00");
  const onlyBlue = (period: number, blue: number, ms: number, state = "in") => {
    const x = mapFightTimelineSample({
      state,
      status_name: state === "post" ? "STATUS_FINAL" : "STATUS_IN_PROGRESS",
      period,
      display_clock: "0:00",
      stats: { 4: { ssl: blue } },
      sampled_at: at(ms),
    });
    if (!x) throw new Error("bad sample");
    return x;
  };
  const end = PRELIMS + 39 * MIN;
  const bouts = withResult(afterOpener(), 102, { winnerId: 4, method: "Decision - Unanimous", endRound: 3, endTime: "5:00" });
  const night = [onlyBlue(1, 9, end - 16 * MIN), onlyBlue(2, 20, end - 10 * MIN), onlyBlue(3, 30, end - 4 * MIN), onlyBlue(3, 30, end, "post")];

  it("resultado: el titular de siempre, sin «tras dominar los tres asaltos: 30 a 0»", () => {
    const view = buildLiveView(
      snap({ now: end + 2 * MIN, bouts, live: [liveRow(byId(bouts, 102), "post")], samples: [postSample(101, PRELIMS + 12 * MIN), [102, night]] }),
    );
    expect(view.headline).toEqual({
      lead: "Luna gana a Topuria",
      strong: "a los puntos",
      small: "Decisión unánime tras 3 asaltos. Las casas iban con Topuria, al 71 %.",
    });
  });
});
