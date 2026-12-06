import { describe, expect, it } from "vitest";

import {
  computeBoutStates,
  etiquetaChipDirecto,
  etiquetaCtaDirecto,
  firstSegmentStart,
  isMainEventFinished,
  liveSignals,
  resolveLivePhase,
  type LiveBoutInput,
  type LiveEventTimes,
} from "@/lib/live-event";
import type { FightTimelineSample } from "@/lib/fight-timeline";
import type { LiveFightStats } from "@/lib/live-stats";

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
  function at(state: "in" | "post", statusName: string, period: number, sampledAt: string): FightTimelineSample {
    return { state, statusName, period, displayClock: "-", byFighter: { "10": values }, sampledAt };
  }
  const DEC_NOW = new Date("2026-12-05T16:18:00Z");
  const decision = [
    at("in", "STATUS_IN_PROGRESS", 3, "2026-12-05 16:04:40+00"),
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
      [stats(21254, "in", "STATUS_END_OF_ROUND", 3)],
      new Map([[21254, decision.slice(0, 3)]]),
      DEC_NOW,
      new Map([[21254, 3]]),
    );
    expect(signals.inProgressIds.has(21254)).toBe(true);
    expect(signals.lastRoundEndAt.size).toBe(0);
    expect(signals.postAt.size).toBe(0);
  });
});
