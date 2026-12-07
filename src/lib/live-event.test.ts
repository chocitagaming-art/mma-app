import { describe, expect, it } from "vitest";

import {
  computeBoutStates,
  etiquetaChipDirecto,
  etiquetaCtaDirecto,
  firstSegmentStart,
  isMainEventFinished,
  lastKnownPass,
  LAST_ROUND_WAIT_MAX_MS,
  liveSignals,
  resolveLivePhase,
  roundBell,
  roundWentDistance,
  SEALING_MAX_MS,
  STOPPAGE_HELD_MS,
  stoppageHeld,
  type LiveBoutInput,
  type LiveEventTimes,
} from "@/lib/live-event";
import { parseEventTimestamp } from "@/lib/event-time";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import type { LiveFightStats } from "@/lib/live-stats";
import {
  ESPN_12872_R2,
  ESPN_15409_R3,
  ESPN_15990_R3,
  ESPN_18253_R3,
  ESPN_18255_R3,
  ESPN_21155_R3,
  ESPN_21249_R2,
  ESPN_21250_R3,
} from "@/lib/__fixtures__/espn-ultimo-asalto";

// Horarios reales de UFC 329 (12-jul-2026): early prelims 23:00Z (día 11),
// prelims 00:00Z, main card 01:00Z. Formato texto de Postgres (timestamptz).
const TIMES: LiveEventTimes = {
  eventDate: "2026-07-12",
  startTime: "2026-07-12 01:00:00+00",
  prelimsTime: "2026-07-12 00:00:00+00",
  earlyPrelimsTime: "2026-07-11 23:00:00+00",
};

function bout(
  fightId: number,
  boutOrder: number | null,
  cardSegment: string | null,
  finished = false,
): LiveBoutInput {
  return {
    fightId,
    boutOrder,
    cardSegment,
    method: finished ? "KO/TKO" : null,
    winnerId: finished ? 100 + fightId : null,
  };
}

describe("firstSegmentStart", () => {
  it("elige el tramo más temprano disponible", () => {
    expect(firstSegmentStart(TIMES)?.toISOString()).toBe(
      "2026-07-11T23:00:00.000Z",
    );
  });

  it("cae a prelims/main cuando faltan tramos", () => {
    expect(
      firstSegmentStart({ ...TIMES, earlyPrelimsTime: null })?.toISOString(),
    ).toBe("2026-07-12T00:00:00.000Z");
    expect(
      firstSegmentStart({
        ...TIMES,
        earlyPrelimsTime: null,
        prelimsTime: null,
      })?.toISOString(),
    ).toBe("2026-07-12T01:00:00.000Z");
  });

  it("null sin ningún horario", () => {
    expect(
      firstSegmentStart({
        eventDate: "2026-07-12",
        startTime: null,
        prelimsTime: null,
        earlyPrelimsTime: null,
      }),
    ).toBeNull();
  });
});

describe("resolveLivePhase", () => {
  it("'pre' dentro de las 24 h previas", () => {
    expect(resolveLivePhase(TIMES, new Date("2026-07-11T10:00:00Z"))).toBe(
      "pre",
    );
  });

  it("'none' a más de 24 h", () => {
    expect(resolveLivePhase(TIMES, new Date("2026-07-10T10:00:00Z"))).toBe(
      "none",
    );
  });

  it("'live' desde 30 min antes del primer tramo", () => {
    expect(resolveLivePhase(TIMES, new Date("2026-07-11T22:31:00Z"))).toBe(
      "live",
    );
    expect(resolveLivePhase(TIMES, new Date("2026-07-11T22:29:00Z"))).toBe(
      "pre",
    );
  });

  it("'live' durante la cartelera y hasta 8 h tras el main card", () => {
    expect(resolveLivePhase(TIMES, new Date("2026-07-12T03:00:00Z"))).toBe(
      "live",
    );
    expect(resolveLivePhase(TIMES, new Date("2026-07-12T08:59:00Z"))).toBe(
      "live",
    );
    expect(resolveLivePhase(TIMES, new Date("2026-07-12T09:01:00Z"))).toBe(
      "none",
    );
  });

  it("sin horarios: 'live' solo el día natural UTC del evento", () => {
    const noTimes: LiveEventTimes = {
      eventDate: "2026-07-12",
      startTime: null,
      prelimsTime: null,
      earlyPrelimsTime: null,
    };
    expect(resolveLivePhase(noTimes, new Date("2026-07-12T15:00:00Z"))).toBe(
      "live",
    );
    expect(resolveLivePhase(noTimes, new Date("2026-07-13T01:00:00Z"))).toBe(
      "none",
    );
  });

  it("'none' sin horarios ni fecha", () => {
    expect(
      resolveLivePhase(
        {
          eventDate: null,
          startTime: null,
          prelimsTime: null,
          earlyPrelimsTime: null,
        },
        new Date("2026-07-12T00:00:00Z"),
      ),
    ).toBe("none");
  });
});

describe("computeBoutStates", () => {
  // Cartel de 5: estelar bout_order 1 (main), 2 (main), 3 (prelims),
  // 4 (prelims), 5 (early_prelims). Cronología: 5 → 4 → 3 → 2 → 1.
  const CARD: LiveBoutInput[] = [
    bout(1, 1, "main"),
    bout(2, 2, "main"),
    bout(3, 3, "prelims"),
    bout(4, 4, "prelims"),
    bout(5, 5, "early_prelims"),
  ];

  it("fase 'pre': todo pending, nada live", () => {
    const states = computeBoutStates(
      CARD,
      "pre",
      TIMES,
      new Date("2026-07-11T10:00:00Z"),
    );
    expect([...states.values()].every((state) => state === "pending")).toBe(
      true,
    );
  });

  it("en vivo: la primera de la noche (mayor bout_order) está EN CURSO", () => {
    const states = computeBoutStates(
      CARD,
      "live",
      TIMES,
      new Date("2026-07-11T23:10:00Z"),
    );
    expect(states.get(5)).toBe("live");
    expect(states.get(4)).toBe("pending");
    expect(states.get(1)).toBe("pending");
  });

  it("con resultados escritos, avanza a la siguiente sin terminar", () => {
    const card = [
      bout(1, 1, "main"),
      bout(2, 2, "main"),
      bout(3, 3, "prelims"),
      bout(4, 4, "prelims", true),
      bout(5, 5, "early_prelims", true),
    ];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T00:20:00Z"),
    );
    expect(states.get(5)).toBe("finished");
    expect(states.get(4)).toBe("finished");
    expect(states.get(3)).toBe("live");
    expect(states.get(2)).toBe("pending");
  });

  it("empate/NC (method sin winner) cuenta como finished", () => {
    const draw: LiveBoutInput = {
      fightId: 9,
      boutOrder: 3,
      cardSegment: "prelims",
      method: "Decision",
      winnerId: null,
    };
    const states = computeBoutStates(
      [draw],
      "live",
      TIMES,
      new Date("2026-07-12T00:20:00Z"),
    );
    expect(states.get(9)).toBe("finished");
  });

  it("liveFinishedIds marca finished un empate/NC sin resultado en fights (hallazgo 6)", () => {
    // ESPN dio la pelea por terminada (fila viva 'post') pero el pipeline no
    // escribió method/winner (empate/NC): sin la señal seguía "En curso".
    const card = [
      bout(1, 1, "main"),
      bout(2, 2, "main"),
      bout(3, 3, "prelims"), // el empate: sin method/winner en fights
      bout(4, 4, "prelims", true),
      bout(5, 5, "early_prelims", true),
    ];
    const sinSenal = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T01:05:00Z"),
    );
    // Sin señal: la 3 (empate) queda como candidata EN CURSO, contradictorio.
    expect(sinSenal.get(3)).toBe("live");

    const conSenal = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T01:05:00Z"),
      new Set([3]),
    );
    // Con la señal: la 3 pasa a "finished" y el puntero avanza a la 2.
    expect(conSenal.get(3)).toBe("finished");
    expect(conSenal.get(2)).toBe("live");
  });

  it("liveInProgressIds manda sobre la deducción: pelea CAÍDA en mitad del evento (1062, 25-jul)", () => {
    // Caso real. ESPN retiró Dulatov-Turman (#3) de su cartelera DURANTE la
    // velada; no se reordenó, desapareció. Quedó con status NULL y sin winner,
    // así que la deducción por bout_order la eligió como "en curso" mientras
    // Erceg (#2) se estaba peleando de verdad, con sus stats en pantalla.
    const card = [
      bout(12863, 1, "main"), // Ankalaev, aún por pelear
      bout(12864, 2, "main"), // Erceg: EN CURSO de verdad (ESPN state='in', asalto 1)
      bout(12866, 3, "main"), // Dulatov: caída de la cartelera, nunca se disputó
      bout(12870, 4, "main", true), // Zaynukov, ya cerrada
    ];
    const now = new Date("2026-07-12T01:05:00Z");

    // Sin la señal se reproduce el bug que vio el dueño: la caída sale "live".
    const sinSenal = computeBoutStates(card, "live", TIMES, now);
    expect(sinSenal.get(12866)).toBe("live");
    expect(sinSenal.get(12864)).toBe("pending");

    // Con la señal se mira el DATO: la que ESPN da por empezada es la 12864.
    const conSenal = computeBoutStates(
      card,
      "live",
      TIMES,
      now,
      undefined,
      new Set([12864]),
    );
    expect(conSenal.get(12864)).toBe("live");
    expect(conSenal.get(12866)).toBe("pending");
    expect(conSenal.get(12863)).toBe("pending");
    expect(conSenal.get(12870)).toBe("finished");
  });

  it("sin señal de 'en curso' se sigue deduciendo por bout_order (respaldo intacto)", () => {
    // Entre combate y combate ESPN no marca ninguno 'in'. Un Set vacío NO debe
    // dejar la cartelera entera en "pending": la deducción es el respaldo para
    // el que se escribió.
    const card = [bout(1, 1, "main"), bout(2, 2, "main"), bout(3, 3, "prelims", true)];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T01:05:00Z"),
      undefined,
      new Set<number>(),
    );
    expect(states.get(2)).toBe("live");
  });

  it("una pelea ya terminada no se marca 'live' aunque llegue en liveInProgressIds", () => {
    // Snapshot rancio: ESPN dejó la fila en 'in' y el resultado entró por otra
    // vía. El resultado manda sobre el estado.
    const card = [bout(1, 1, "main"), bout(2, 2, "main", true)];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T01:05:00Z"),
      undefined,
      new Set([2]),
    );
    expect(states.get(2)).toBe("finished");
    expect(states.get(1)).toBe("live");
  });

  it("la siguiente es 'next' si su tramo aún no ha empezado", () => {
    // Prelims terminados a las 00:40; el main card no abre hasta la 01:00.
    const card = [
      bout(1, 1, "main"),
      bout(2, 2, "main"),
      bout(3, 3, "prelims", true),
      bout(4, 4, "prelims", true),
      bout(5, 5, "early_prelims", true),
    ];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T00:40:00Z"),
    );
    expect(states.get(2)).toBe("next");
    const after = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T01:05:00Z"),
    );
    expect(after.get(2)).toBe("live");
  });

  it("una pelea saltada (posterior ya terminada) no estanca el puntero", () => {
    // La 4 (prelims) se canceló a última hora sin marcarse en BD: la 3 ya
    // tiene resultado, así que la cronología demuestra que la 4 fue saltada.
    const card = [
      bout(1, 1, "main"),
      bout(2, 2, "main"),
      bout(3, 3, "prelims", true),
      bout(4, 4, "prelims"),
      bout(5, 5, "early_prelims", true),
    ];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T01:10:00Z"),
    );
    expect(states.get(4)).toBe("pending");
    expect(states.get(2)).toBe("live");
  });

  it("sin resultados todavía, el puntero es el de mayor bout_order", () => {
    const states = computeBoutStates(
      CARD,
      "live",
      TIMES,
      new Date("2026-07-11T23:30:00Z"),
    );
    expect(states.get(5)).toBe("live");
  });

  it("bout_order NULL nunca se marca live", () => {
    const card = [bout(1, null, "main"), bout(2, null, "main")];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T02:00:00Z"),
    );
    expect(states.get(1)).toBe("pending");
    expect(states.get(2)).toBe("pending");
  });

  it("todo terminado: nadie live", () => {
    const card = [bout(1, 1, "main", true), bout(2, 2, "main", true)];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      new Date("2026-07-12T04:00:00Z"),
    );
    expect([...states.values()].every((state) => state === "finished")).toBe(
      true,
    );
  });
});

describe("isMainEventFinished", () => {
  it("false mientras el estelar (bout_order 1) sigue sin resultado", () => {
    const card = [
      bout(1, 1, "main"), // estelar aún sin resultado
      bout(2, 2, "main", true),
      bout(5, 5, "early_prelims", true),
    ];
    expect(isMainEventFinished(card)).toBe(false);
  });

  it("true cuando el estelar (menor bout_order) ya tiene resultado", () => {
    const card = [
      bout(1, 1, "main", true),
      bout(2, 2, "main"),
      bout(5, 5, "early_prelims", true),
    ];
    expect(isMainEventFinished(card)).toBe(true);
  });

  it("prelims terminados pero el estelar en curso -> aún NO terminado", () => {
    const card = [
      bout(1, 1, "main"),
      bout(2, 2, "main"),
      bout(3, 3, "prelims", true),
      bout(4, 4, "prelims", true),
      bout(5, 5, "early_prelims", true),
    ];
    expect(isMainEventFinished(card)).toBe(false);
  });

  it("empate/NC en el estelar (method sin winner) cuenta como terminado", () => {
    const draw: LiveBoutInput = {
      fightId: 1,
      boutOrder: 1,
      cardSegment: "main",
      method: "Decision",
      winnerId: null,
    };
    expect(isMainEventFinished([draw])).toBe(true);
  });

  it("liveFinishedIds cierra el estelar sin resultado en fights (ESPN 'post')", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main", true)];
    expect(isMainEventFinished(card)).toBe(false);
    expect(isMainEventFinished(card, new Set([1]))).toBe(true);
  });

  it("sin bouts o con bout_order NULL -> false (no se afirma terminado)", () => {
    expect(isMainEventFinished([])).toBe(false);
    expect(isMainEventFinished([bout(1, null, "main", true)])).toBe(false);
  });

  it("el menor bout_order presente manda (las canceladas ya vienen excluidas)", () => {
    const card = [bout(2, 2, "main", true), bout(3, 3, "prelims")];
    expect(isMainEventFinished(card)).toBe(true);
  });
});

// ── Los rótulos del chip y del CTA (arreglo del 2-ago) ──────────────────────
// Se decidían con `payload.live`, así que TODO lo que no fuera directo se
// etiquetaba "hoy" — y eso incluye la fase `pre`, que son las 24 h previas.

describe("etiquetaChipDirecto", () => {
  it("en directo manda sobre cualquier día", () => {
    expect(etiquetaChipDirecto(true, 0)).toBe("En directo");
    expect(etiquetaChipDirecto(true, 1)).toBe("En directo");
    expect(etiquetaChipDirecto(true, null)).toBe("En directo");
  });

  it("hoy dice Hoy", () => {
    expect(etiquetaChipDirecto(false, 0)).toBe("Hoy");
  });

  it("EL BUG: mañana ya no dice Hoy", () => {
    expect(etiquetaChipDirecto(false, 1)).toBe("Mañana");
  });

  it("sin día conocido no afirma ninguno", () => {
    expect(etiquetaChipDirecto(false, null)).toBe("Pronto");
    expect(etiquetaChipDirecto(false, 3)).toBe("Pronto");
  });
});

describe("etiquetaCtaDirecto", () => {
  it("en directo no lleva coletilla de día", () => {
    expect(etiquetaCtaDirecto(true, 0)).toBe("Ver en directo");
  });

  it("hoy y mañana llevan la suya", () => {
    expect(etiquetaCtaDirecto(false, 0)).toBe("Ver en directo (hoy)");
    expect(etiquetaCtaDirecto(false, 1)).toBe("Ver en directo (mañana)");
  });

  it("sin día conocido, ninguna coletilla en vez de una mentira", () => {
    expect(etiquetaCtaDirecto(false, null)).toBe("Ver en directo");
    expect(etiquetaCtaDirecto(false, 5)).toBe("Ver en directo");
  });
});

// ── «Sellando» (tanda 6, F4 + corrección P0-7 de la crítica) ────────────────
// ESPN da el combate por acabado ('post', o STATUS_END_OF_FIGHT, que llega con
// state 'in') y todavía no hay ganador ni método en `fights`. La fila no puede
// decir «Finalizada» con el hueco del ganador vacío, ni «En curso».

describe("computeBoutStates · sellando", () => {
  const NOW = new Date("2026-07-12T01:05:00Z");
  const ended = (entries: [number, Date][]) => new Map(entries);

  it("post sin ganador ni método → sealing", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main"), bout(3, 3, "prelims", true)];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      undefined,
      undefined,
      ended([[2, new Date(NOW.getTime() - 60_000)]]),
    );
    expect(states.get(2)).toBe("sealing");
  });

  it("END_OF_FIGHT con state 'in' (también en liveInProgressIds) → sealing, nunca live", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main"), bout(3, 3, "prelims", true)];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      undefined,
      new Set([2]),
      ended([[2, new Date(NOW.getTime() - 30_000)]]),
    );
    expect(states.get(2)).toBe("sealing");
    // The «live» pointer moves on to the next one, never back onto the 2.
    expect(states.get(1)).toBe("live");
  });

  it("post + 11 min sin ganador → finished (tope de D8)", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main"), bout(3, 3, "prelims", true)];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      undefined,
      undefined,
      ended([[2, new Date(NOW.getTime() - 11 * 60_000)]]),
    );
    expect(states.get(2)).toBe("finished");
    expect(states.get(1)).toBe("live");
  });

  it("ganador sin método → finished aunque ESPN acabe de cerrar (la trampa de la noche)", () => {
    const card: LiveBoutInput[] = [
      bout(1, 1, "main"),
      { fightId: 2, boutOrder: 2, cardSegment: "main", method: null, winnerId: 77 },
    ];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      undefined,
      undefined,
      ended([[2, new Date(NOW.getTime() - 20_000)]]),
    );
    expect(states.get(2)).toBe("finished");
  });

  it("sellando sin señal 'in' sigue sellando y el siguiente pasa a live", () => {
    // Sin la corrección P0-7, el respaldo por bout_order elegía la sellando
    // como candidata y la volvía a poner «En curso».
    const card = [
      bout(1, 1, "main"),
      bout(2, 2, "main"),
      bout(3, 3, "prelims"),
      bout(4, 4, "prelims", true),
    ];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      undefined,
      new Set<number>(),
      ended([[3, new Date(NOW.getTime() - 60_000)]]),
    );
    expect(states.get(3)).toBe("sealing");
    expect(states.get(2)).toBe("live");
    expect(states.get(1)).toBe("pending");
  });

  it("sellando antes de que abra el tramo siguiente: el siguiente es next", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main"), bout(3, 3, "prelims")];
    const at = new Date("2026-07-12T00:50:00Z");
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      at,
      undefined,
      undefined,
      ended([[3, new Date(at.getTime() - 60_000)]]),
    );
    expect(states.get(3)).toBe("sealing");
    expect(states.get(2)).toBe("next");
  });

  it("sellando cuenta para minFinishedOrder: una anterior sin resultado queda saltada", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main"), bout(3, 3, "prelims"), bout(4, 4, "prelims")];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      undefined,
      undefined,
      ended([[3, new Date(NOW.getTime() - 60_000)]]),
    );
    expect(states.get(4)).toBe("pending");
    expect(states.get(2)).toBe("live");
  });

  it("fuera de la fase 'live' una sellando sigue sellando (no revive ni se da por cerrada)", () => {
    const card = [bout(1, 1, "main")];
    const states = computeBoutStates(
      card,
      "none",
      TIMES,
      NOW,
      undefined,
      undefined,
      ended([[1, new Date(NOW.getTime() - 60_000)]]),
    );
    expect(states.get(1)).toBe("sealing");
  });
});

describe("liveSignals", () => {
  const NOW = new Date("2026-07-12T01:05:00Z");
  const values = { kd: 0, tsl: 0, tsa: 0, ssl: 0, ssa: 0, hl: 0, ha: 0, bl: 0, ba: 0, ll: 0, la: 0, tdl: 0, tda: 0, sub: 0, ctrl: 0 };
  function stats(
    fightId: number,
    state: "in" | "post",
    statusName: string,
    period = 2,
    updatedAt: string | null = null,
  ): LiveFightStats {
    return {
      fightId,
      state,
      statusName,
      statusDetail: null,
      period,
      displayClock: "2:00",
      updatedAt,
      byFighter: { "10": values, "11": values },
    };
  }
  function sample(state: "in" | "post", statusName: string, sampledAt: string): FightTimelineSample {
    return { state, statusName, period: 3, displayClock: "-", byFighter: { "10": values }, sampledAt };
  }

  it("post y END_OF_FIGHT acaban el combate; la hora es la de la PRIMERA muestra de fin", () => {
    const signals = liveSignals(
      [stats(1, "post", "STATUS_FINAL"), stats(2, "in", "STATUS_END_OF_FIGHT")],
      new Map([
        [
          1,
          [
            sample("in", "STATUS_IN_PROGRESS", "2026-07-12 00:58:00.1+00"),
            sample("in", "STATUS_END_OF_FIGHT", "2026-07-12 01:00:00.123456+00"),
            sample("post", "STATUS_FINAL", "2026-07-12 01:01:00+00"),
          ],
        ],
      ]),
      NOW,
    );
    expect(signals.endedAt.get(1)?.toISOString()).toBe("2026-07-12T01:00:00.123Z");
    // Sin muestras ni updatedAt: se toma `now` (sellando, nunca cerrado de golpe).
    expect(signals.endedAt.get(2)?.toISOString()).toBe(NOW.toISOString());
  });

  it("'post' sin muestra de fin: cerrada al momento, nunca sellando (updated_at no es estable)", () => {
    // mma-ingesta reescribe updated_at = NOW() en cada pasada (~2 min) mientras
    // is_final siga en falso: tomarlo como hora de fin dejaba «Sellando» toda la noche.
    const signals = liveSignals(
      [stats(8, "post", "STATUS_FINAL", 3, "2026-07-12 01:04:00+00")],
      new Map(),
      NOW,
    );
    expect(signals.endedAt.has(8)).toBe(false);
    expect(signals.closedIds.has(8)).toBe(true);
    const card = [bout(8, 1, "main")];
    const states = computeBoutStates(
      card,
      "live",
      TIMES,
      NOW,
      signals.closedIds,
      signals.inProgressIds,
      signals.endedAt,
    );
    expect(states.get(8)).toBe("finished");
    expect(isMainEventFinished(card, signals.closedIds)).toBe(true);
  });

  it("END_OF_FIGHT no cuenta como en curso aunque traiga state 'in' y asalto >= 1", () => {
    const signals = liveSignals(
      [stats(2, "in", "STATUS_END_OF_FIGHT"), stats(3, "in", "STATUS_IN_PROGRESS")],
      new Map(),
      NOW,
    );
    expect([...signals.inProgressIds]).toEqual([3]);
  });

  it("paseíllo (asalto 0) y canceladas no son ni en curso ni fin", () => {
    const signals = liveSignals(
      [stats(4, "in", "STATUS_FIGHTERS_WALKING", 0), stats(5, "post", "STATUS_CANCELED")],
      new Map(),
      NOW,
    );
    expect(signals.inProgressIds.size).toBe(0);
    expect(signals.endedAt.size).toBe(0);
  });

  it("closedIds: solo los que llevan 10 min o más cerrados (lo que cierra el estelar)", () => {
    const signals = liveSignals(
      [
        stats(6, "post", "STATUS_FINAL", 3, "2026-07-12 01:04:00+00"),
        stats(7, "post", "STATUS_FINAL", 3, "2026-07-12 01:04:00+00"),
      ],
      new Map([
        [6, [sample("post", "STATUS_FINAL", "2026-07-12 00:50:00+00")]],
        [7, [sample("post", "STATUS_FINAL", "2026-07-12 01:00:00+00")]],
      ]),
      NOW,
    );
    expect([...signals.closedIds]).toEqual([6]);
  });

  it("el estelar sellando no cierra la velada: over sigue en false hasta el tope", () => {
    const card = [bout(1, 1, "main"), bout(2, 2, "main", true)];
    const rows = [stats(1, "post", "STATUS_FINAL", 3, "2026-07-12 01:04:30+00")];
    const series = new Map([[1, [sample("post", "STATUS_FINAL", "2026-07-12 01:03:00+00")]]]);
    expect(isMainEventFinished(card, liveSignals(rows, series, NOW).closedIds)).toBe(false);
    const later = liveSignals(rows, series, new Date(NOW.getTime() + 10 * 60_000));
    expect(isMainEventFinished(card, later.closedIds)).toBe(true);
  });

  // D9b (the owner, 6-dic): the result's clock starts at the end of the LAST
  // SCHEDULED round when ESPN marks it before its Final, and the floor counts
  // from the first 'post' (the winner). Andrusca vs. Osmanli (21254, 5-dic):
  // «End R3» 16:05:13Z, Final 16:17:43Z, first 'post' 16:17:46Z.
  function at(state: "in" | "post", statusName: string, period: number, sampledAt: string, displayClock = "-"): FightTimelineSample {
    return { state, statusName, period, displayClock, byFighter: { "10": values }, sampledAt };
  }
  const DEC_NOW = new Date("2026-12-05T16:18:00Z");
  const decision = [
    // ESPN's clock still ran (the real 21254: 0:15 at 16:04:49Z); «-» with IN_PROGRESS is the bell (roundBell)
    at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:04:40+00", "0:15"),
    at("in", "STATUS_END_OF_ROUND", 3, "2026-12-05 16:05:13+00"),
    at("in", "STATUS_END_OF_ROUND", 3, "2026-12-05 16:11:00+00"),
    at("in", "STATUS_END_OF_FIGHT", 3, "2026-12-05 16:17:43+00"),
    at("post", "STATUS_FINAL", 3, "2026-12-05 16:17:46+00"),
  ];

  it("D9b: decisión lenta → lastRoundEndAt = el primer «End R3» (a 3 asaltos) y postAt = la primera 'post'", () => {
    const signals = liveSignals(
      [stats(21254, "post", "STATUS_FINAL", 3)],
      new Map([[21254, decision]]),
      DEC_NOW,
      new Map([[21254, 3]]),
    );
    expect(signals.endedAt.get(21254)?.toISOString()).toBe("2026-12-05T16:17:43.000Z");
    expect(signals.lastRoundEndAt.get(21254)?.toISOString()).toBe("2026-12-05T16:05:13.000Z");
    expect(signals.postAt.get(21254)?.toISOString()).toBe("2026-12-05T16:17:46.000Z");
  });

  it("D9b: el fin de un asalto que NO es el último programado no cuenta (KO en el R2 de 3)", () => {
    const ko = [
      at("in", "STATUS_END_OF_ROUND", 1, "2026-12-05 19:00:00+00"),
      at("in", "STATUS_IN_PROGRESS", 2, "2026-12-05 19:06:38+00"),
      at("post", "STATUS_FINAL", 2, "2026-12-05 19:10:07+00"),
    ];
    const signals = liveSignals([stats(9, "post", "STATUS_FINAL", 2)], new Map([[9, ko]]), DEC_NOW, new Map([[9, 3]]));
    expect(signals.lastRoundEndAt.has(9)).toBe(false);
    expect(signals.postAt.get(9)?.toISOString()).toBe("2026-12-05T19:10:07.000Z");
  });

  it("D9b: guardado a 3 pero hubo R4 → era a 5: el «End R3» no cuenta, el «End R5» sí", () => {
    const five = [
      at("in", "STATUS_END_OF_ROUND", 3, "2026-12-05 21:00:00+00"),
      at("in", "STATUS_IN_PROGRESS", 4, "2026-12-05 21:02:00+00"),
      at("in", "STATUS_END_OF_ROUND", 5, "2026-12-05 21:12:00+00"),
      at("post", "STATUS_FINAL", 5, "2026-12-05 21:20:00+00"),
    ];
    const signals = liveSignals([stats(21246, "post", "STATUS_FINAL", 5)], new Map([[21246, five]]), DEC_NOW, new Map([[21246, 3]]));
    expect(signals.lastRoundEndAt.get(21246)?.toISOString()).toBe("2026-12-05T21:12:00.000Z");
  });

  it("D9b: sin asaltos programados conocidos no se adivina el último: solo el fin de ESPN", () => {
    const signals = liveSignals([stats(21254, "post", "STATUS_FINAL", 3)], new Map([[21254, decision]]), DEC_NOW);
    expect(signals.lastRoundEndAt.size).toBe(0);
    expect(signals.postAt.get(21254)?.toISOString()).toBe("2026-12-05T16:17:46.000Z");
  });

  it("D9b: un combate aún en curso (sin fin de ESPN) no tiene ni lastRoundEndAt ni postAt", () => {
    const signals = liveSignals(
      [stats(21254, "in", "STATUS_IN_PROGRESS", 3)],
      new Map([[21254, decision.slice(0, 1)]]),
      DEC_NOW,
      new Map([[21254, 3]]),
    );
    expect(signals.inProgressIds.has(21254)).toBe(true);
    expect(signals.lastRoundEndAt.size).toBe(0);
    expect(signals.postAt.size).toBe(0);
  });

  // [b-jueces] (the owner, 7-dic): at the end of the LAST scheduled round, with
  // ESPN still 'in' and no Final, the fight is over: the judges are deciding.
  // Andrusca vs. Osmanli (21254, 5-dic): «End R3» 16:05:13Z, Final 16:17:43Z;
  // the page said «EN CURSO» with the clock «—» for 12,5 min.
  function row(fightId: number, statusName: string, period: number, displayClock: string | null): LiveFightStats {
    return { ...stats(fightId, "in", statusName, period), displayClock };
  }
  const waiting = decision.slice(0, 3); // up to the second «End R3» sample, 16:11Z

  it("b-jueces: «End R3» de 3 con el reloj «-» → no está en curso: decisión de los jueces desde el primer «End R3»", () => {
    const now = new Date("2026-12-05T16:12:13Z");
    const signals = liveSignals(
      [row(21254, "STATUS_END_OF_ROUND", 3, "-")],
      new Map([[21254, waiting]]),
      now,
      new Map([[21254, 3]]),
    );
    expect(signals.inProgressIds.has(21254)).toBe(false);
    expect(signals.endedAt.get(21254)?.toISOString()).toBe("2026-12-05T16:05:13.000Z");
    expect(signals.lastRoundWait.get(21254)).toEqual({
      at: new Date("2026-12-05T16:05:13Z"),
      round: 3,
      judges: true,
    });
    expect(signals.closedIds.has(21254)).toBe(false);
  });

  it("b-jueces: decisión lenta (12,5 min, 21254) sigue esperando: el tope es LAST_ROUND_WAIT_MAX_MS (20 min), no los 10 de D8", () => {
    const rounds = new Map([[21254, 3]]);
    const rows = [row(21254, "STATUS_END_OF_ROUND", 3, "-")];
    const series = new Map([[21254, waiting]]);
    const end = Date.parse("2026-12-05T16:05:13Z");
    const card = [bout(21254, 3, "prelims"), bout(1, 1, "main"), bout(2, 2, "main")];
    const states = (ms: number) => {
      const now = new Date(end + ms);
      const s = liveSignals(rows, series, now, rounds);
      return {
        closed: s.closedIds.has(21254),
        state: computeBoutStates(card, "live", TIMES, now, s.closedIds, s.inProgressIds, s.endedAt, s.lastRoundWait).get(21254),
      };
    };
    expect(LAST_ROUND_WAIT_MAX_MS).toBe(20 * 60_000);
    expect(states(12.5 * 60_000)).toEqual({ closed: false, state: "sealing" });
    expect(states(SEALING_MAX_MS)).toEqual({ closed: false, state: "sealing" });
    expect(states(LAST_ROUND_WAIT_MAX_MS - 1)).toEqual({ closed: false, state: "sealing" });
    // ESPN stuck at «End R5» for 8 h (18250, 15-nov): at the cap it is D8's «Sin ganador aún».
    expect(states(LAST_ROUND_WAIT_MAX_MS)).toEqual({ closed: true, state: "finished" });
  });

  it("b-jueces: KO con ESPN parado en «End R2» (reloj 4:15, 21249) NO es decisión: sigue en curso", () => {
    const signals = liveSignals(
      [row(21249, "STATUS_END_OF_ROUND", 2, "4:15")],
      new Map([[21249, [at("in", "STATUS_END_OF_ROUND", 2, "2026-12-05 19:06:38+00")]]]),
      new Date("2026-12-05T19:08:00Z"),
      new Map([[21249, 3]]),
    );
    expect(signals.inProgressIds.has(21249)).toBe(true);
    expect(signals.lastRoundWait.size).toBe(0);
    expect(signals.endedAt.size).toBe(0);
  });

  it("b-jueces: el descanso entre asaltos («End R2» de 3, reloj «-») sigue en curso", () => {
    const signals = liveSignals(
      [row(7, "STATUS_END_OF_ROUND", 2, "-")],
      new Map([[7, [at("in", "STATUS_END_OF_ROUND", 2, "2026-12-05 19:00:00+00")]]]),
      new Date("2026-12-05T19:00:30Z"),
      new Map([[7, 3]]),
    );
    expect(signals.inProgressIds.has(7)).toBe(true);
    expect(signals.lastRoundWait.size).toBe(0);
  });

  it("b-jueces: «End R3» de 3 con el reloj «0:01» también es a los jueces (4 decisiones medidas así)", () => {
    const signals = liveSignals(
      [row(18259, "STATUS_END_OF_ROUND", 3, "0:01")],
      new Map([[18259, [at("in", "STATUS_END_OF_ROUND", 3, "2026-11-14 23:58:11+00")]]]),
      new Date("2026-11-14T23:59:00Z"),
      new Map([[18259, 3]]),
    );
    expect(signals.lastRoundWait.get(18259)?.judges).toBe(true);
  });

  // Review 7-dic: ONE «End R3 · 2:06» is not enough. ESPN also tags a round still
  // being fought «End of round» (15409: 2:29 → 0:22 for 3 min). The rest of
  // 18255 (2 min frozen) is in «liveSignals con las series reales de ESPN».
  it("b-jueces: una sola muestra «End R3» de 3 con tiempo por jugar (18255: 2:06) sigue en curso, como antes", () => {
    const signals = liveSignals(
      [row(18255, "STATUS_END_OF_ROUND", 3, "2:06")],
      new Map([[18255, [at("in", "STATUS_END_OF_ROUND", 3, "2026-11-15 01:55:31+00", "2:06")]]]),
      new Date("2026-11-15T01:56:00Z"),
      new Map([[18255, 3]]),
    );
    expect(signals.inProgressIds.has(18255)).toBe(true);
    expect(signals.lastRoundWait.size).toBe(0);
  });

  it("b-jueces: guardado a 3 pero era a 5 (21246): el «End R3» espera; si ESPN manda el R4, vuelve a estar en curso", () => {
    const rounds = new Map([[21246, 3]]);
    const r3 = [at("in", "STATUS_END_OF_ROUND", 3, "2026-12-05 20:48:13+00")];
    const atEnd = liveSignals([row(21246, "STATUS_END_OF_ROUND", 3, "-")], new Map([[21246, r3]]), new Date("2026-12-05T20:49:00Z"), rounds);
    expect(atEnd.lastRoundWait.has(21246)).toBe(true);
    const r4 = [...r3, at("in", "STATUS_IN_PROGRESS_2", 4, "2026-12-05 20:49:46+00")];
    const back = liveSignals([row(21246, "STATUS_IN_PROGRESS_2", 4, "4:23")], new Map([[21246, r4]]), new Date("2026-12-05T20:50:00Z"), rounds);
    expect(back.inProgressIds.has(21246)).toBe(true);
    expect(back.lastRoundWait.size).toBe(0);
    expect(back.endedAt.size).toBe(0);
    // ...and once a 4th round was seen it was a 5-round fight: «End R4» is a break, not the judges.
    const r4end = [...r4, at("in", "STATUS_END_OF_ROUND", 4, "2026-12-05 20:54:00+00")];
    const brk = liveSignals([row(21246, "STATUS_END_OF_ROUND", 4, "-")], new Map([[21246, r4end]]), new Date("2026-12-05T20:54:30Z"), rounds);
    expect(brk.inProgressIds.has(21246)).toBe(true);
    expect(brk.lastRoundWait.size).toBe(0);
  });

  it("b-jueces: sin asaltos programados no se adivina (la ficha /fights): «End R3» sigue en curso, como antes", () => {
    const signals = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "-")], new Map([[21254, waiting]]), DEC_NOW);
    expect(signals.inProgressIds.has(21254)).toBe(true);
    expect(signals.lastRoundWait.size).toBe(0);
  });

  it("b-jueces: sin muestra del «End R3» la espera cuenta desde `now`", () => {
    const now = new Date("2026-12-05T16:06:00Z");
    const signals = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "-")], new Map(), now, new Map([[21254, 3]]));
    expect(signals.lastRoundWait.get(21254)?.at).toEqual(now);
    expect(signals.endedAt.get(21254)).toEqual(now);
  });

  // Codex c1 (7-dic): the ingest's dedup skips a bell that only changes
  // status_name (IN_PROGRESS «0:01» → END_OF_ROUND «0:01», same stats). With
  // `now` as the start, the 20 min cap never came: «sealing» all night.
  it("b-jueces: sin muestra de la campana, el tope de 20 min cuenta desde la última muestra 'in' del último asalto", () => {
    const rounds = new Map([[21254, 3]]);
    const series = new Map([
      [
        21254,
        [
          at("in", "STATUS_IN_PROGRESS", 2, "2026-12-05 15:40:00+00", "0:30"),
          at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "0:01"),
        ],
      ],
    ]);
    const live = [row(21254, "STATUS_END_OF_ROUND", 3, "0:01")];
    const later = liveSignals(live, series, new Date("2026-12-05T16:21:00Z"), rounds);
    expect(later.lastRoundWait.get(21254)?.at.toISOString()).toBe("2026-12-05T16:00:00.000Z");
    expect(later.closedIds.has(21254)).toBe(true);
    const sooner = liveSignals(live, series, new Date("2026-12-05T16:10:00Z"), rounds);
    expect(sooner.lastRoundWait.get(21254)?.at.toISOString()).toBe("2026-12-05T16:00:00.000Z");
    expect(sooner.closedIds.has(21254)).toBe(false);
  });

  // Codex c1 review (7-dic): the same deduped bell, and then END_OF_FIGHT 'in'.
  // The wait has to carry on from the same time, not restart from `now`.
  it("b-jueces: sin muestra de la campana y luego END_OF_FIGHT 'in', la espera de los jueces sigue desde la última muestra del R3 (cerrado, no vuelve a sellar)", () => {
    const rounds = new Map([[21254, 3]]);
    const base = [
      at("in", "STATUS_IN_PROGRESS", 2, "2026-12-05 15:40:00+00", "0:30"),
      at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "0:01"),
    ];
    const bell = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "0:01")], new Map([[21254, base]]), new Date("2026-12-05T16:21:00Z"), rounds);
    expect(bell.closedIds.has(21254)).toBe(true);

    const live = [row(21254, "STATUS_END_OF_FIGHT", 3, "0:01")];
    const now = new Date("2026-12-05T16:22:00Z");
    const deduped = liveSignals(live, new Map([[21254, base]]), now, rounds);
    expect(deduped.lastRoundWait.get(21254)).toEqual({ at: new Date("2026-12-05T16:00:00Z"), round: 3, judges: true });
    expect(deduped.endedAt.get(21254)?.toISOString()).toBe("2026-12-05T16:00:00.000Z");
    expect(deduped.closedIds.has(21254)).toBe(true);

    const sampled = [...base, at("in", "STATUS_END_OF_FIGHT", 3, "2026-12-05 16:22:00+00", "0:01")];
    const withEnd = liveSignals(live, new Map([[21254, sampled]]), now, rounds);
    expect(withEnd.lastRoundWait.get(21254)?.at.toISOString()).toBe("2026-12-05T16:00:00.000Z");
    expect(withEnd.endedAt.get(21254)?.toISOString()).toBe("2026-12-05T16:00:00.000Z");
    expect(withEnd.closedIds.has(21254)).toBe(true);
  });

  it("b-jueces: END_OF_FIGHT 'in' tras una muestra del R3 con tiempo por correr (KO) no es espera de jueces", () => {
    const series = [
      at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "2:06"),
      at("in", "STATUS_END_OF_FIGHT", 3, "2026-12-05 16:01:00+00", "2:06"),
    ];
    const signals = liveSignals(
      [row(21254, "STATUS_END_OF_FIGHT", 3, "2:06")],
      new Map([[21254, series]]),
      new Date("2026-12-05T16:02:00Z"),
      new Map([[21254, 3]]),
    );
    expect(signals.lastRoundWait.has(21254)).toBe(false);
    expect(signals.endedAt.get(21254)?.toISOString()).toBe("2026-12-05T16:01:00.000Z");
  });

  it("b-jueces: sin muestra 'in' del último asalto (solo de uno anterior) se sigue contando desde `now`", () => {
    const now = new Date("2026-12-05T16:21:00Z");
    const series = new Map([[21254, [at("in", "STATUS_IN_PROGRESS", 2, "2026-12-05 15:40:00+00", "0:30")]]]);
    const signals = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "-")], series, now, new Map([[21254, 3]]));
    expect(signals.lastRoundWait.get(21254)?.at).toEqual(now);
    expect(signals.closedIds.has(21254)).toBe(false);
  });

  // Codex review of c1 (W1 + W2, 7-dic): one rule for the four ways the last
  // round can end in the samples. A sample stands for a missing bell only if
  // its clock is run out (≤ 0:01, m:ss): that is the only case the ingest's
  // dedup (state, period, clock, stats; not status_name) can drop the bell.
  describe("b-jueces · la regla de la campana perdida (KO, campana, dedup, hueco)", () => {
    const rounds = new Map([[21254, 3]]);
    const r2 = at("in", "STATUS_IN_PROGRESS", 2, "2026-12-05 15:40:00+00", "0:30");

    it("KO con tiempo por correr: ni en «End R3» recién llegado ni en END_OF_FIGHT es espera de jueces (sella 10 min)", () => {
      const series = [r2, at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "2:06")];
      const now = new Date("2026-12-05T16:01:00Z");
      const end = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "2:06")], new Map([[21254, series]]), now, rounds);
      expect(end.lastRoundWait.has(21254)).toBe(false);
      expect(end.inProgressIds.has(21254)).toBe(true);
      const fight = liveSignals([row(21254, "STATUS_END_OF_FIGHT", 3, "2:06")], new Map([[21254, series]]), now, rounds);
      expect(fight.lastRoundWait.has(21254)).toBe(false);
      expect(fight.endedAt.get(21254)).toEqual(now);
    });

    it("campana muestreada: la espera cuenta desde la muestra de la campana, también tras END_OF_FIGHT", () => {
      const series = [
        r2,
        at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 15:59:00+00", "0:30"),
        at("in", "STATUS_END_OF_ROUND", 3, "2026-12-05 16:01:00+00", "-"),
      ];
      const now = new Date("2026-12-05T16:10:00Z");
      const bell = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "-")], new Map([[21254, series]]), now, rounds);
      expect(bell.lastRoundWait.get(21254)).toEqual({ at: new Date("2026-12-05T16:01:00Z"), round: 3, judges: true });
      const fight = liveSignals([row(21254, "STATUS_END_OF_FIGHT", 3, "-")], new Map([[21254, series]]), now, rounds);
      expect(fight.lastRoundWait.get(21254)).toEqual({ at: new Date("2026-12-05T16:01:00Z"), round: 3, judges: true });
    });

    it("campana perdida por el dedup (IN_PROGRESS «0:01» → «End R3 · 0:01»): cuenta desde esa muestra, también tras END_OF_FIGHT", () => {
      const series = [r2, at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "0:01")];
      const now = new Date("2026-12-05T16:10:00Z");
      const bell = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "0:01")], new Map([[21254, series]]), now, rounds);
      expect(bell.lastRoundWait.get(21254)).toEqual({ at: new Date("2026-12-05T16:00:00Z"), round: 3, judges: true });
      const fight = liveSignals([row(21254, "STATUS_END_OF_FIGHT", 3, "0:01")], new Map([[21254, series]]), now, rounds);
      expect(fight.lastRoundWait.get(21254)).toEqual({ at: new Date("2026-12-05T16:00:00Z"), round: 3, judges: true });
    });

    it("W2 · hueco de muestreo (última muestra «4:45» a las 16:00, «End R3 · -» a las 16:23): cuenta desde `now`, no se da por terminado al instante", () => {
      const series = [r2, at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "4:45")];
      const now = new Date("2026-12-05T16:23:00Z");
      const signals = liveSignals([row(21254, "STATUS_END_OF_ROUND", 3, "-")], new Map([[21254, series]]), now, rounds);
      expect(signals.lastRoundWait.get(21254)).toEqual({ at: now, round: 3, judges: true });
      expect(signals.closedIds.has(21254)).toBe(false);
    });

    it("W1 · KO a falta de 1 s es indistinguible de la campana («0:01»): espera de jueces, igual que con «End R3 · 0:01» muestreado", () => {
      const prior = at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:00:00+00", "0:01");
      const now = new Date("2026-12-05T16:11:00Z");
      const live = [row(21254, "STATUS_END_OF_FIGHT", 3, "0:01")];
      const deduped = liveSignals(live, new Map([[21254, [r2, prior]]]), now, rounds);
      const sampled = liveSignals(
        live,
        new Map([[21254, [r2, prior, at("in", "STATUS_END_OF_ROUND", 3, "2026-12-05 16:00:30+00", "0:01")]]]),
        now,
        rounds,
      );
      expect(deduped.lastRoundWait.get(21254)?.judges).toBe(true);
      expect(sampled.lastRoundWait.get(21254)?.judges).toBe(true);
      expect(deduped.closedIds.has(21254)).toBe(false);
      expect(sampled.closedIds.has(21254)).toBe(false);
    });
  });

  it("b-jueces: llega el Final → fin de ESPN normal (endedAt = el Final) y la espera desaparece", () => {
    const signals = liveSignals(
      [stats(21254, "post", "STATUS_FINAL", 3)],
      new Map([[21254, decision]]),
      DEC_NOW,
      new Map([[21254, 3]]),
    );
    expect(signals.lastRoundWait.size).toBe(0);
    expect(signals.endedAt.get(21254)?.toISOString()).toBe("2026-12-05T16:17:43.000Z");
  });
});

describe("roundWentDistance", () => {
  it("solo un fin de asalto con el reloj agotado: «-», vacío o ≤ 0:01", () => {
    expect(roundWentDistance("STATUS_END_OF_ROUND", "-")).toBe(true);
    expect(roundWentDistance("STATUS_END_OF_ROUND", null)).toBe(true);
    expect(roundWentDistance("STATUS_END_OF_ROUND", "0:01")).toBe(true);
    expect(roundWentDistance("STATUS_END_OF_ROUND", "0:00")).toBe(true);
    expect(roundWentDistance("STATUS_END_OF_ROUND", "0:02")).toBe(false);
    expect(roundWentDistance("STATUS_END_OF_ROUND", "4:15")).toBe(false);
    expect(roundWentDistance("STATUS_IN_PROGRESS_2", "-")).toBe(false);
    expect(roundWentDistance(null, "-")).toBe(false);
  });
});

describe("roundBell", () => {
  it("la campana: «End of round» agotado, o IN_PROGRESS con «-» (21253, 15990: ESPN no siempre manda «End»)", () => {
    expect(roundBell("STATUS_END_OF_ROUND", "-")).toBe(true);
    expect(roundBell("STATUS_END_OF_ROUND", "0:01")).toBe(true);
    expect(roundBell("STATUS_IN_PROGRESS", "-")).toBe(true);
    expect(roundBell("STATUS_IN_PROGRESS_2", " - ")).toBe(true);
    expect(roundBell("STATUS_IN_PROGRESS_2", "0:01")).toBe(false);
    expect(roundBell("STATUS_IN_PROGRESS_2", null)).toBe(false);
    expect(roundBell("STATUS_END_OF_ROUND", "2:29")).toBe(false);
    expect(roundBell("STATUS_END_OF_FIGHT", "-")).toBe(false);
  });
});

// [b-jueces] review (7-dic): ESPN's real last rounds, pass by pass. Each pass
// sees the samples up to that one, its row is that sample, `now` its time.
describe("liveSignals con las series reales de ESPN (b-jueces)", () => {
  type Pass = { t: string; on: boolean; wait: string | null; endedAt: string | null; closed: boolean };
  function passes(id: number, series: readonly FightTimelineSample[], rounds = 3, after = 0): Pass[] {
    const out: Pass[] = [];
    series.forEach((sample, i) => {
      const now = new Date(Date.parse(sample.sampledAt.replace(" ", "T").replace("+00", "Z")) + after);
      const row: LiveFightStats = {
        fightId: id,
        state: sample.state,
        statusName: sample.statusName,
        statusDetail: null,
        period: sample.period,
        displayClock: sample.displayClock,
        updatedAt: null,
        byFighter: {},
      };
      const s = liveSignals([row], new Map([[id, series.slice(0, i + 1)]]), now, new Map([[id, rounds]]));
      const wait = s.lastRoundWait.get(id);
      out.push({
        t: now.toISOString().slice(11, 19),
        on: s.inProgressIds.has(id),
        wait: wait ? `R${wait.round} ${wait.judges ? "jueces" : "sin jueces"} desde ${wait.at.toISOString().slice(11, 19)}` : null,
        endedAt: s.endedAt.get(id)?.toISOString().slice(11, 19) ?? null,
        closed: s.closedIds.has(id),
      });
    });
    return out;
  }
  const at = (list: Pass[], t: string) => list.find((p) => p.t === t);

  it("15409: «End R3» con el reloj corriendo (2:29 → 0:22, 3 min) SIGUE en curso; los jueces, desde el «-» (17:05:25)", () => {
    const list = passes(15409, ESPN_15409_R3);
    for (const t of ["17:02:35", "17:02:59", "17:03:23", "17:03:47", "17:04:12", "17:04:37", "17:05:01"]) {
      expect(at(list, t), t).toMatchObject({ on: true, wait: null, endedAt: null });
    }
    for (const t of ["17:05:25", "17:05:50", "17:06:14", "17:06:38"]) {
      expect(at(list, t), t).toMatchObject({ on: false, wait: "R3 jueces desde 17:05:25", endedAt: "17:05:25" });
    }
  });

  it("21155: «End R3 · 0:38» y vuelta a IN_PROGRESS 0:07 → nunca sale de «en curso» hasta el «-» (22:34:01), y no vuelve", () => {
    const list = passes(21155, ESPN_21155_R3);
    const ins = list.filter((p) => p.t < "22:35:00");
    const firstOff = ins.findIndex((p) => !p.on);
    expect(ins[firstOff].t).toBe("22:34:01");
    expect(ins.slice(firstOff).every((p) => !p.on && p.wait === "R3 jueces desde 22:34:01")).toBe(true);
    expect(ins.slice(0, firstOff).every((p) => p.on && p.wait == null)).toBe(true);
  });

  it("21250: «End R3 · -» → END_OF_FIGHT 'in': sigue «Decisión de los jueces» desde el «End R3» (no se reinicia)", () => {
    const list = passes(21250, ESPN_21250_R3);
    expect(at(list, "18:43:33")).toMatchObject({ on: false, wait: "R3 jueces desde 18:43:33", endedAt: "18:43:33" });
    expect(at(list, "18:44:53")).toMatchObject({ on: false, wait: "R3 jueces desde 18:43:33", endedAt: "18:43:33" });
  });

  it("18253: END_OF_FIGHT 3 min después del «End R3»: la espera cuenta desde el «End R3» y su tope es el de los jueces (20 min)", () => {
    const list = passes(18253, ESPN_18253_R3);
    expect(at(list, "03:36:31")).toMatchObject({ wait: "R3 jueces desde 03:33:17", endedAt: "03:33:17", closed: false });
    const end = ESPN_18253_R3.slice(0, ESPN_18253_R3.findIndex((s) => s.statusName === "STATUS_END_OF_FIGHT") + 1);
    const late = passes(18253, end, 3, LAST_ROUND_WAIT_MAX_MS);
    expect(late[late.length - 1].closed).toBe(true);
    expect(SEALING_MAX_MS).toBeLessThan(LAST_ROUND_WAIT_MAX_MS);
  });

  it("15990: el R3 acaba con IN_PROGRESS «-» y sin «End R3»: también es la decisión de los jueces (19:04:30)", () => {
    const list = passes(15990, ESPN_15990_R3);
    expect(at(list, "19:03:54")).toMatchObject({ on: true, wait: null });
    expect(at(list, "19:04:30")).toMatchObject({ on: false, wait: "R3 jueces desde 19:04:30", endedAt: "19:04:30" });
  });

  it("18255: KO en el R3 con el reloj parado en «End R3 · 2:06»: una muestra sola sigue en curso; sostenido ≥ 90 s, acabado sin jueces", () => {
    const list = passes(18255, ESPN_18255_R3);
    expect(at(list, "01:55:31")).toMatchObject({ on: true, wait: null });
    expect(at(list, "01:57:32")).toMatchObject({ on: false, wait: "R3 sin jueces desde 01:55:31", endedAt: "01:55:31" });
  });

  it("el mismo reloj en dos muestras de una decisión (15409: 1:58 durante 24 s) NO es un KO", () => {
    expect(at(passes(15409, ESPN_15409_R3), "17:03:23")).toMatchObject({ on: true, wait: null });
  });

  it("KO en el R3 y END_OF_FIGHT sin campana: como antes, el fin de ESPN (endedAt = END_OF_FIGHT), sin espera de jueces", () => {
    const ko = [
      ...ESPN_18255_R3.slice(0, 6),
      { ...ESPN_18255_R3[5], statusName: "STATUS_END_OF_FIGHT", sampledAt: "2026-11-15 01:56:10+00" },
    ];
    const list = passes(18255, ko);
    expect(list[list.length - 1]).toMatchObject({ on: false, wait: null, endedAt: "01:56:10" });
  });
});

// [e-ko-mitad] review (7-dic): «End of round» with time left is a stoppage only
// once ESPN has held it STOPPAGE_HELD_MS. ESPN also tags a round still being
// fought so (15409, 21155 in the last round; 12872 in the R2).
describe("stoppageHeld: el fin de asalto con tiempo es una parada solo si ESPN lo sostiene", () => {
  const time = (s: FightTimelineSample) => parseEventTimestamp(s.sampledAt)!;
  // Each pass as the page sees it at its latest: just before ESPN's next sample.
  function seen(series: readonly FightTimelineSample[]) {
    return series.slice(0, -1).map((s, i) => {
      const before = new Date(time(series[i + 1]).getTime() - 1000);
      return { t: s.sampledAt.slice(11, 19), held: stoppageHeld(series.slice(0, i + 1), before) };
    });
  }

  it("15409, 21155 y 12872: ESPN marca «End» con el reloj corriendo y nunca es una parada", () => {
    for (const series of [ESPN_15409_R3, ESPN_21155_R3, ESPN_12872_R2]) {
      expect(seen(series).filter((p) => p.held)).toEqual([]);
    }
  });

  it("21249 (KO en el R2): una sola muestra «End R2 · 4:15»; parada cuando lleva STOPPAGE_HELD_MS, hasta su END_OF_FIGHT", () => {
    const end = ESPN_21249_R2.slice(0, 1);
    const ko = time(end[0]).getTime();
    expect(stoppageHeld(end, new Date(ko + 30_000))).toBe(false);
    expect(stoppageHeld(end, new Date(ko + STOPPAGE_HELD_MS - 1000))).toBe(false);
    expect(stoppageHeld(end, new Date(ko + STOPPAGE_HELD_MS))).toBe(true);
    expect(stoppageHeld(ESPN_21249_R2.slice(0, 2), new Date(ko + 240_000))).toBe(false);
  });

  it("18255 (KO en el R3): cuenta desde la primera muestra del reloj parado", () => {
    const end = ESPN_18255_R3.slice(0, 7);
    expect(stoppageHeld(end, new Date("2026-11-15T01:57:32Z"))).toBe(true);
    expect(stoppageHeld(ESPN_18255_R3.slice(0, 6), new Date("2026-11-15T01:56:00Z"))).toBe(false);
  });

  it("la campana («End R1 · -» o 0:01) no es una parada, por mucho que dure", () => {
    const bell = ESPN_12872_R2.slice(0, 12);
    expect(stoppageHeld(bell, new Date("2026-07-25T14:00:00Z"))).toBe(false);
    const one = [{ ...ESPN_21249_R2[0], displayClock: "0:01" }];
    expect(stoppageHeld(one, new Date("2026-12-05T19:20:00Z"))).toBe(false);
    expect(stoppageHeld([], new Date())).toBe(false);
  });
});

// [b-jueces] review 7-dic: a stoppage in the LAST round is measured as
// stoppageHeld does, up to NOW and not to the last sample: the ingest stores a
// sample only when something changes, so a KO may leave a single «End R3 ·
// 2:06» (21249 did so in its R2: END_OF_FIGHT came 3,5 min later).
describe("b-jueces · parada en el último asalto medida hasta ahora (como stoppageHeld)", () => {
  const time = (s: FightTimelineSample) => parseEventTimestamp(s.sampledAt)!.getTime();
  function rowOf(id: number, s: FightTimelineSample): LiveFightStats {
    return {
      fightId: id,
      state: s.state,
      statusName: s.statusName,
      statusDetail: null,
      period: s.period,
      displayClock: s.displayClock,
      updatedAt: null,
      byFighter: {},
    };
  }
  function signalsAt(id: number, series: readonly FightTimelineSample[], now: number, rounds = 3) {
    const tail = series[series.length - 1];
    return liveSignals([rowOf(id, tail)], new Map([[id, series]]), new Date(now), new Map([[id, rounds]]));
  }
  function stateAt(id: number, series: readonly FightTimelineSample[], now: number) {
    const s = signalsAt(id, series, now);
    const card = [bout(id, 3, "prelims"), bout(1, 1, "main"), bout(2, 2, "main")];
    return computeBoutStates(card, "live", TIMES, new Date(now), s.closedIds, s.inProgressIds, s.endedAt, s.lastRoundWait).get(id);
  }

  // 18255 up to its first «End R3 · 2:06» (01:55:31) and nothing more after it.
  const ko = ESPN_18255_R3.slice(0, 6);
  const koAt = time(ko[ko.length - 1]);

  it("(1) KO en el R3 con UNA sola muestra «End R3 · 2:06»: en curso antes de STOPPAGE_HELD_MS; sellando sin jueces desde la muestra al llegar, sin más muestras", () => {
    expect(signalsAt(18255, ko, koAt + 30_000).inProgressIds.has(18255)).toBe(true);
    expect(signalsAt(18255, ko, koAt + STOPPAGE_HELD_MS - 1000).inProgressIds.has(18255)).toBe(true);
    const held = signalsAt(18255, ko, koAt + STOPPAGE_HELD_MS);
    expect(held.inProgressIds.has(18255)).toBe(false);
    expect(held.lastRoundWait.get(18255)).toEqual({ at: new Date(koAt), round: 3, judges: false });
    expect(held.endedAt.get(18255)).toEqual(new Date(koAt));
    expect(stateAt(18255, ko, koAt + STOPPAGE_HELD_MS)).toBe("sealing");
    expect(stateAt(18255, ko, koAt + 3.5 * 60_000)).toBe("sealing");
    // ESPN stuck there: the judges' cap, from the «End» sample.
    expect(signalsAt(18255, ko, koAt + LAST_ROUND_WAIT_MAX_MS).closedIds.has(18255)).toBe(true);
    // The same 90 s as the clock's «Fin del R3 · esperando a ESPN» (stoppageHeld): the page agrees with itself.
    for (const ms of [0, 30_000, STOPPAGE_HELD_MS - 1, STOPPAGE_HELD_MS, 5 * 60_000]) {
      expect(signalsAt(18255, ko, koAt + ms).lastRoundWait.has(18255), String(ms)).toBe(stoppageHeld(ko, new Date(koAt + ms)));
    }
  });

  it("(1) y su END_OF_FIGHT 3,5 min después (como 21249): la espera sigue desde el «End R3», no salta", () => {
    const end = [...ko, { ...ko[ko.length - 1], statusName: "STATUS_END_OF_FIGHT", sampledAt: "2026-11-15 01:59:01+00" }];
    const s = signalsAt(18255, end, time(end[end.length - 1]) + 10_000);
    expect(s.lastRoundWait.get(18255)).toEqual({ at: new Date(koAt), round: 3, judges: false });
    expect(s.endedAt.get(18255)).toEqual(new Date(koAt));
  });

  it("(1) y su END_OF_FIGHT 60 s después: el «End» se mide hasta el END_OF_FIGHT, no hasta ahora; endedAt no salta atrás", () => {
    const fightEndAt = koAt + 60_000;
    const iso = new Date(fightEndAt).toISOString().replace("T", " ").replace(".000Z", "+00");
    const end = [...ko, { ...ko[ko.length - 1], statusName: "STATUS_END_OF_FIGHT", sampledAt: iso }];
    // Before and long after STOPPAGE_HELD_MS from the «End»: ESPN's end, the END_OF_FIGHT sample, 10 min cap.
    for (const ms of [70_000, 200_000, SEALING_MAX_MS - 1000]) {
      const s = signalsAt(18255, end, koAt + ms);
      expect(s.lastRoundWait.has(18255), String(ms)).toBe(false);
      expect(s.endedAt.get(18255), String(ms)).toEqual(new Date(fightEndAt));
      expect(s.closedIds.has(18255), String(ms)).toBe(false);
    }
    expect(signalsAt(18255, end, fightEndAt + SEALING_MAX_MS).closedIds.has(18255)).toBe(true);
  });

  it("(2) un «End R3 · 1:58» falso de 20 s que vuelve a IN_PROGRESS nunca sella", () => {
    const t0 = Date.parse("2026-12-05T16:00:00Z");
    const iso = (ms: number) => new Date(t0 + ms).toISOString().replace("T", " ").replace(".000Z", "+00");
    const sample = (status: string, clock: string, ms: number): FightTimelineSample => ({
      state: "in",
      statusName: status,
      period: 3,
      displayClock: clock,
      byFighter: {},
      sampledAt: iso(ms),
    });
    const fake = [sample("STATUS_IN_PROGRESS_2", "2:20", 0), sample("STATUS_END_OF_ROUND", "1:58", 24_000)];
    const back = [...fake, sample("STATUS_IN_PROGRESS_2", "1:38", 44_000)];
    expect(signalsAt(1, fake, t0 + 43_000).inProgressIds.has(1)).toBe(true);
    for (const ms of [45_000, 2 * 60_000, STOPPAGE_HELD_MS + 60_000, 10 * 60_000]) {
      const s = signalsAt(1, back, t0 + ms);
      expect(s.inProgressIds.has(1), String(ms)).toBe(true);
      expect(s.lastRoundWait.size, String(ms)).toBe(0);
    }
    // ESPN's real false «End R3» (15409, 21155), each pass just before ESPN's next sample: never a stoppage.
    for (const series of [ESPN_15409_R3, ESPN_21155_R3]) {
      series.slice(0, -1).forEach((s, i) => {
        const wait = signalsAt(9, series.slice(0, i + 1), time(series[i + 1]) - 1000).lastRoundWait.get(9);
        expect(wait?.judges ?? true, s.sampledAt).toBe(true);
      });
    }
  });

  it("(3) campana real del último asalto: los jueces desde la campana, con una sola muestra y nada más", () => {
    const bell = ESPN_21250_R3.slice(0, 8); // ... «End R3 · -» at 18:43:33
    const bellAt = time(bell[bell.length - 1]);
    const s = signalsAt(21250, bell, bellAt + 15 * 60_000);
    expect(s.lastRoundWait.get(21250)).toEqual({ at: new Date(bellAt), round: 3, judges: true });
    expect(s.closedIds.has(21250)).toBe(false);
    expect(signalsAt(21250, bell, bellAt + LAST_ROUND_WAIT_MAX_MS).closedIds.has(21250)).toBe(true);
  });

  it("(4) campana perdida por el dedup (codex-c1): los jueces desde la última muestra «0:01», como hoy", () => {
    const last = { ...ESPN_21250_R3[6], displayClock: "0:01" }; // IN_PROGRESS R3 «0:01» at 18:42:54
    const series = [...ESPN_21250_R3.slice(0, 6), last];
    const s = liveSignals(
      [{ ...rowOf(21250, last), statusName: "STATUS_END_OF_ROUND" }],
      new Map([[21250, series]]),
      new Date(time(last) + 10 * 60_000),
      new Map([[21250, 3]]),
    );
    expect(s.lastRoundWait.get(21250)).toEqual({ at: new Date(time(last)), round: 3, judges: true });
  });

  it("(5) KO en un asalto intermedio (21249, «End R2 · 4:15» solo): sigue en curso; el reloj dice «esperando a ESPN» (stoppageHeld)", () => {
    const end = ESPN_21249_R2.slice(0, 1);
    const now = time(end[0]) + 200_000;
    const s = signalsAt(21249, end, now);
    expect(s.inProgressIds.has(21249)).toBe(true);
    expect(s.lastRoundWait.size).toBe(0);
    expect(stoppageHeld(end, new Date(now))).toBe(true);
  });
});

// [e-ko-mitad] Codex review (R3): «held» was measured up to NOW. With the
// ingest down right during a false «End» (12872: «End R2 · 4:34» with the
// clock running on), the page would announce a stoppage 90 s later from
// nothing. live_fight_stats.updated_at is rewritten on EVERY writer pass
// (mma-ingesta repositories/live_stats.py, `updated_at = NOW()` while not
// is_final), so «held» is measured up to min(now, last pass).
describe("e-ko-mitad · una ingesta caída no fabrica una parada (sostenido hasta la última pasada)", () => {
  const time = (s: FightTimelineSample) => parseEventTimestamp(s.sampledAt)!.getTime();
  const pgAt = (ms: number) => new Date(ms).toISOString().replace("T", " ").replace(".000Z", "+00");

  it("12872: «End R2 · 4:34» falso y la ingesta cae tras su 2.ª muestra → nunca es parada; viva, sí sostiene", () => {
    const fake = ESPN_12872_R2.slice(0, 2); // 13:49:15 and 13:49:40, both «4:34»
    const lastPass = fake[1].sampledAt;
    const from = time(fake[0]);
    for (const ms of [STOPPAGE_HELD_MS, 105_000, 10 * 60_000]) {
      expect(stoppageHeld(fake, new Date(from + ms), lastPass), String(ms)).toBe(false);
    }
    // The writer alive (its last pass just now): the same 90 s rule as before.
    expect(stoppageHeld(fake, new Date(from + 105_000), pgAt(from + 100_000))).toBe(true);
    // No mark (an old row, a mock): up to now, as before.
    expect(stoppageHeld(fake, new Date(from + 105_000), null)).toBe(true);
    // A last pass after `now` (clock skew): up to now.
    expect(stoppageHeld(fake, new Date(from + 60_000), pgAt(from + 200_000))).toBe(false);
  });

  // Codex review (R3, 2nd pass): the fight page reads the row through getLiveFightStats, which drops an
  // 'in' row older than 30 min. Without the row, the last pass we know is the last sample's.
  it("lastKnownPass: la fila viva si la hay; sin ella, la última muestra; sin nada, null", () => {
    const fake = ESPN_12872_R2.slice(0, 2);
    expect(lastKnownPass("2026-12-05 13:50:00+00", fake)).toBe("2026-12-05 13:50:00+00");
    expect(lastKnownPass(null, fake)).toBe(fake[1].sampledAt);
    expect(lastKnownPass(undefined, fake)).toBe(fake[1].sampledAt);
    expect(lastKnownPass(null, [])).toBeNull();
    // 31 min later, without the row: never a stoppage.
    expect(stoppageHeld(fake, new Date(time(fake[0]) + 31 * 60_000), lastKnownPass(null, fake))).toBe(false);
  });

  it("último asalto (15409, «End R3 · 1:58» falso): con la ingesta caída sigue en curso y no sella", () => {
    const fake = ESPN_15409_R3.slice(0, 8); // ... «End R3 · 1:58» at 17:02:59 and 17:03:23
    const tail = fake[fake.length - 1];
    const row = (updatedAt: string | null): LiveFightStats => ({
      fightId: 15409,
      state: "in",
      statusName: tail.statusName,
      statusDetail: null,
      period: tail.period,
      displayClock: tail.displayClock,
      updatedAt,
      byFighter: {},
    });
    const now = new Date(time(fake[6]) + 3 * 60_000);
    const down = liveSignals([row(tail.sampledAt)], new Map([[15409, fake]]), now, new Map([[15409, 3]]));
    expect(down.inProgressIds.has(15409)).toBe(true);
    expect(down.lastRoundWait.size).toBe(0);
    expect(down.endedAt.size).toBe(0);
    // The writer alive and ESPN still there: a stoppage, as before.
    const alive = liveSignals([row(pgAt(now.getTime()))], new Map([[15409, fake]]), now, new Map([[15409, 3]]));
    expect(alive.lastRoundWait.get(15409)).toEqual({ at: new Date(time(fake[6])), round: 3, judges: false });
  });

  it("END_OF_FIGHT sin su muestra: el «End» se mide hasta la última pasada, no hasta ahora", () => {
    const ko = ESPN_18255_R3.slice(0, 6); // a single «End R3 · 2:06»
    const koAt = time(ko[ko.length - 1]);
    const row: LiveFightStats = {
      fightId: 18255,
      state: "in",
      statusName: "STATUS_END_OF_FIGHT",
      statusDetail: null,
      period: 3,
      displayClock: "2:06",
      updatedAt: pgAt(koAt + 30_000),
      byFighter: {},
    };
    const now = new Date(koAt + 200_000);
    const s = liveSignals([row], new Map([[18255, ko]]), now, new Map([[18255, 3]]));
    expect(s.lastRoundWait.size).toBe(0);
    expect(s.endedAt.get(18255)).toEqual(now);
  });
});
