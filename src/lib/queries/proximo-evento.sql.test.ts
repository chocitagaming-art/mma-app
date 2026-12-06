import { beforeEach, describe, expect, it, vi } from "vitest";

// EL CRITERIO DE ACEPTACIÓN DEL ARREGLO DEL 26-AGO-2026, Y NADA MÁS.
//
// Ese día el "Road To UFC: Maheshate vs. Flowers" (id 1094, viernes 28, DOS
// combates, sin sede, sin póster y sin cuotas) desplazó al "UFC Fight Night:
// Nurmagomedov vs. Song" (id 1065, sábado 29, trece combates) de la portada, de
// /eventos, de /en-vivo, de /ufc-hoy, de /estado y de /directo. Los dos son
// `promotion_id = 1`: la promotora NO los distingue, todas esas consultas
// ordenaban por fecha y el viernes va antes que el sábado.
//
// ⚠️ ESTE FICHERO SE PONE ROJO CON EL CÓDIGO ANTERIOR AL CAMBIO, y esa es toda
// su razón de ser. Quítale el `AND ${eventoPrincipalSql("e")}` a cualquiera de
// las tres consultas y el mock de abajo le devuelve la lista SIN filtrar —el
// 1094 primero, que es lo que devolvía la base de verdad— y el test cae con el
// número del evento equivocado a la vista.
//
// LA TÉCNICA es la de `src/lib/estado/consulta.sql.test.ts`: el mock de `sql()`
// contesta según el TEXTO de la consulta que le llega, no según el orden. Aquí
// además ese texto ES lo que se juzga: la base solo esconde el Road To UFC si
// se lo PIDEN, igual que Postgres.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));

// `unstable_cache` necesita el contexto de petición de Next, que aquí no existe
// (environment: "node", sin servidor), y las tres funciones se envuelven en él
// al importar el módulo. Se sustituye por un paso directo, igual que en
// `event-videos.sql.test.ts`. Sin esto, `getNextEventHero` lanzaría y
// `getUpcomingEvents` —que tiene try/catch— devolvería [] fingiendo que no hay
// cartelera, o sea: el test fallaría mintiendo sobre la causa.
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { conCarteleraSql } from "@/lib/event-tier";
import {
  getLastEventResults,
  getNextEventHero,
  getUpcomingEvents,
} from "@/lib/queries/events";
import { getLiveEventCandidate } from "@/lib/queries/live";

const sqlMock = vi.mocked(sql);

/** El intruso del viernes 28. `tier = 'road_to_ufc'` (migración 028). */
const ROAD_TO_UFC = {
  id: 1094,
  name: "Road To UFC: Maheshate vs. Flowers",
  event_date: "2026-08-28",
  start_time: "2026-08-28T10:30:00.000Z",
  prelims_time: null,
  early_prelims_time: null,
  location: null,
  image_url: null,
  broadcast: null,
  ticket_url: null,
  tagline: null,
  headliner: null,
  live_video_id: null,
  live_video_title: null,
  main_event_finished: false,
  fight_count: "2",
  tier: "road_to_ufc",
};

/** La velada de verdad: sábado 29, trece combates. `tier = 'fight_night'`. */
const FIGHT_NIGHT = {
  id: 1065,
  name: "UFC Fight Night: Nurmagomedov vs. Song",
  event_date: "2026-08-29",
  start_time: "2026-08-29T21:00:00.000Z",
  prelims_time: "2026-08-29T18:00:00.000Z",
  early_prelims_time: null,
  location: "Las Vegas, Nevada, EE. UU.",
  image_url: "/s3/files/ufc-fight-night.jpg",
  broadcast: "UFC Fight Pass",
  ticket_url: null,
  tagline: null,
  headliner: "Nurmagomedov vs. Song",
  live_video_id: null,
  live_video_title: null,
  main_event_finished: false,
  fight_count: "13",
  tier: "fight_night",
};

/**
 * La base, en pequeño. Contesta según QUÉ le preguntan:
 *
 * - con `tier NOT IN` en el WHERE, el 1094 no sale (lo tapa Postgres);
 * - sin él, sale PRIMERO, que es lo que pasaba de verdad el 26-ago: las tres
 *   consultas ordenan por fecha ascendente y el viernes va antes que el sábado.
 *
 * (Para "el último evento" el orden es descendente, pero la fila que devuelve
 * este mock es la misma: un Road To UFC recién terminado ganando el ORDER BY.
 * Lo que se comprueba es que la consulta lleva el guard, no el `ORDER BY`.)
 */
function responder(query: string): Record<string, unknown>[] {
  // Las carteleras —el estelar del hero, las cinco peleas del último evento— no
  // pintan nada aquí: lo que se juzga es QUÉ evento se elige, no qué se enseña
  // de él. Vacías, y el mapeo las deja en `mainEvent: null` / `bouts: []`.
  if (query.includes("FROM fights fi")) return [];
  // Whether the model's forecast is kept (fight_forecasts): not judged here.
  if (query.includes("fight_forecasts")) return [];
  if (!query.includes("FROM events e")) {
    throw new Error(`Consulta inesperada al elegir el próximo evento:\n${query}`);
  }
  return query.includes("tier NOT IN") ? [FIGHT_NIGHT] : [ROAD_TO_UFC, FIGHT_NIGHT];
}

/** La consulta de "¿qué eventos vienen?" entre todas las que recibió el mock. */
const consultaDeLaCartelera = () =>
  sqlMock.mock.calls.map(([query]) => query).find((q) => q.includes("e.status = 'upcoming'"));

describe("¿cuál es EL próximo evento? · 1065 (sábado) y no 1094 (Road To UFC)", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) =>
      Promise.resolve(responder(query) as never),
    );
  });

  it("🔴 el hero de la portada se queda con el UFC Fight Night del sábado", async () => {
    // FE1. Lo que se vio el 26-ago: cuenta atrás al viernes, dos nombres que no
    // conoce nadie, sin póster y sin cuotas, tres días antes de la velada.
    const hero = await getNextEventHero();
    expect(hero?.id).toBe(1065);
    expect(hero?.name).toContain("Fight Night");
  });

  it("🔴 /en-vivo, /ufc-hoy y el chip EN VIVO miran ese mismo evento", async () => {
    // El más caro de los seis sitios: `getLiveEventCandidate` alimenta también
    // /api/live/now. Sin el guard, el viernes 28 la web se habría declarado EN
    // DIRECTO desde las 10:30 hasta las 19:00 para una cartelera de dos peleas.
    const candidato = await getLiveEventCandidate();
    expect(candidato?.id).toBe(1065);
  });

  it("🔴 y el bloque «Último evento» tampoco lo puede ocupar un Road To UFC", async () => {
    // FE10. Es el que se olvida: el sábado por la noche, cuando cae el estelar,
    // la portada cambia el hero por este bloque. Si aquí entrara el 1094, la
    // velada de trece combates no aparecería en la portada NI antes NI después.
    const ultimo = await getLastEventResults();
    expect(ultimo?.id).toBe(1065);
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Y AHORA EL ASERTO NEGATIVO, que vale tanto como los tres de arriba.
  // ─────────────────────────────────────────────────────────────────────────

  it("🪤 /eventos ya no lista el Road To UFC, pero con SU filtro, no con el del destacado", async () => {
    // Hasta el 30-oct-2026 este aserto decía lo contrario: /eventos listaba el
    // Road To UFC, rotulado. Ese día el dueño lo sacó de la lista («solo los
    // Road to UFC»: dos combates, sin póster ni sede). La regresión que sigue
    // vigilada es la otra: meter aquí el filtro del destacado, que escondería
    // también el Contender Series y el TUF. La ficha y el buscador no filtran
    // (event-tier-callsites.test.ts).
    const proximos = await getUpcomingEvents();

    expect(proximos.map((e) => e.id)).toEqual([1065]);
    expect(consultaDeLaCartelera()).toContain("e.tier NOT IN ('road_to_ufc')");
    expect(consultaDeLaCartelera()).not.toContain("'dwcs'");
  });

  it("y trae el `tier` de cada uno para poder rotularlos", async () => {
    // Lo que sí se lista y es secundario (Contender Series, TUF) se ETIQUETA
    // (ETIQUETA_TIER), para que no parezca la velada de la semana. Si el SELECT
    // dejara de traer la columna, la tarjeta perdería el rótulo en silencio.
    const proximos = await getUpcomingEvents();

    expect(proximos.map((e) => e.tier)).toEqual(["fight_night"]);
    expect(consultaDeLaCartelera()).toContain("e.tier,");
  });
});

// portada-res (1-dic-2026): the home's «Favorito de las casas» box counts the
// WHOLE card, like /eventos/[id], while its board still shows the main card's 5
// (the results ticker and the fighter page read `bouts` too). Same mock
// technique: the database answers by the text of the query.
describe("getLastEventResults: `sections` is the whole card, `bouts` still the main card's 5", () => {
  /** A fights row as fetchEventBouts selects it (only what the mapping reads). */
  function fila(id: number, segment: string, order: number): Record<string, unknown> {
    return {
      fight_id: id,
      weight_class: "Lightweight",
      method: "Decision - Unanimous",
      end_round: 3,
      end_time: "5:00",
      scheduled_rounds: order === 1 ? 5 : 3,
      winner_id: id * 10 + 1,
      bout_order: order,
      card_segment: segment,
      status: null,
      is_title_fight: false,
      odds_red: "1.50",
      odds_blue: "2.60",
      red_fighter_name: `Rojo ${id}`,
      blue_fighter_name: `Azul ${id}`,
      red_id: id * 10 + 1,
      red_name: `Rojo ${id}`,
      blue_id: id * 10 + 2,
      blue_name: `Azul ${id}`,
      red_rank: null,
      blue_rank: null,
    };
  }

  // UFC 1095's shape: six main-card fights (one more than the board shows) and
  // seven prelims. Cancelled bouts never come back: the SQL filters them.
  const CARTELERA = [
    ...[1, 2, 3, 4, 5, 6].map((o) => fila(200 + o, "main", o)),
    ...[7, 8, 9, 10, 11, 12, 13].map((o) => fila(200 + o, "prelims", o)),
  ];

  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) =>
      Promise.resolve(
        (query.includes("FROM fights fi") ? CARTELERA : [{ ...FIGHT_NIGHT, event_date: "2026-08-29" }]) as never,
      ),
    );
  });

  it("sections carries every non-cancelled bout, by section, and bouts stays ≤ 5 main-card fights", async () => {
    const ultimo = await getLastEventResults();
    expect(ultimo?.sections.map((s) => [s.key, s.label, s.bouts.length])).toEqual([
      ["main", "Cartelera estelar", 6],
      ["prelims", "Preliminares", 7],
    ]);
    expect(ultimo?.sections.reduce((n, s) => n + s.bouts.length, 0)).toBe(CARTELERA.length);
    expect(ultimo?.bouts.map((b) => b.fightId)).toEqual([201, 202, 203, 204, 205]);
    expect(ultimo?.bouts.every((b) => b.cardSegment === "main")).toBe(true);
    // ONE query for the card: sections and bouts come from the same rows,
    // and that query leaves the cancelled bouts out.
    const deLaCartelera = sqlMock.mock.calls.map(([q]) => q).filter((q) => q.includes("FROM fights fi"));
    expect(deLaCartelera).toHaveLength(1);
    expect(deLaCartelera[0]).toContain("fi.status IS DISTINCT FROM 'cancelled'");
  });
});

// A6 review (1-dic-2026): the home's box note («Cuando guardemos la predicción
// del modelo…») is only true while no model forecast is kept for that event.
// p-1 (migration 035, fight_forecasts) freezes the 1105 on Friday 4-dec, so on
// Saturday night the last event HAS one. getLastEventResults says so; until the
// table exists the query fails and the answer is «not kept» (the note stays).
describe("getLastEventResults: modelForecastKept reads fight_forecasts, and survives the table not existing yet", () => {
  function responderCon(forecasts: () => Record<string, unknown>[]) {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) => {
      if (query.includes("fight_forecasts")) {
        try {
          return Promise.resolve(forecasts() as never);
        } catch (error) {
          return Promise.reject(error);
        }
      }
      if (query.includes("FROM fights fi")) return Promise.resolve([] as never);
      return Promise.resolve([FIGHT_NIGHT] as never);
    });
  }

  const consultaDePronosticos = () =>
    sqlMock.mock.calls.find(([q]) => q.includes("fight_forecasts"));

  it("with a model row for the event → true, asked for THAT event and the model source", async () => {
    responderCon(() => [{ kept: true }]);
    const ultimo = await getLastEventResults();
    expect(ultimo?.modelForecastKept).toBe(true);
    const [query, values] = consultaDePronosticos() ?? [];
    expect(query).toContain("source = 'model'");
    expect(query).toContain("event_id = $1");
    expect(values).toEqual([1065]);
  });

  it("without rows → false", async () => {
    responderCon(() => [{ kept: false }]);
    expect((await getLastEventResults())?.modelForecastKept).toBe(false);
  });

  it("🪤 table not created yet (migration 035 unapplied) → false, and the section still loads", async () => {
    responderCon(() => {
      throw new Error('relation "fight_forecasts" does not exist');
    });
    const ultimo = await getLastEventResults();
    expect(ultimo?.id).toBe(1065);
    expect(ultimo?.modelForecastKept).toBe(false);
  });
});

// [n-1] UN EVENTO SIN COMBATES NO ES «LA PRÓXIMA VELADA». ESPN anuncia veladas
// semanas antes de tener cartelera; si una así cae antes por fecha que la de
// verdad, se quedaba con la portada, la franja y el chip EN VIVO. El caso: una
// velada del viernes 11 sin ningún combate (1102) y la UFC 335 del sábado 12
// con diez (1097). Misma técnica que arriba: la base solo esconde la vacía si
// se lo PIDEN, con el EXISTS de `conCarteleraSql`.
describe("[n-1] ¿cuál es la próxima velada? · 1097 (diez combates) y no 1102 (ninguno)", () => {
  const SIN_COMBATES = {
    ...FIGHT_NIGHT,
    id: 1102,
    name: "UFC Fight Night: TBD vs. TBD",
    event_date: "2026-12-11",
    start_time: "2026-12-11T23:00:00.000Z",
    prelims_time: "2026-12-11T21:00:00.000Z",
    early_prelims_time: null,
    fight_count: "0",
  };
  const UFC_335 = {
    ...FIGHT_NIGHT,
    id: 1097,
    name: "UFC 335: Oliveira vs. Lopes",
    event_date: "2026-12-12",
    start_time: "2026-12-13T02:00:00.000Z",
    prelims_time: "2026-12-13T00:00:00.000Z",
    early_prelims_time: "2026-12-12T22:00:00.000Z",
    fight_count: "10",
    tier: "numbered",
  };

  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) => {
      if (query.includes("FROM fights fi") || query.includes("fight_forecasts")) {
        return Promise.resolve([] as never);
      }
      return Promise.resolve(
        (query.includes(conCarteleraSql("e")) ? [UFC_335] : [SIN_COMBATES, UFC_335]) as never,
      );
    });
  });

  it("🔴 el hero de la portada salta la velada vacía", async () => {
    expect((await getNextEventHero())?.id).toBe(1097);
  });

  it("🔴 /en-vivo, /ufc-hoy, el chip y /api/live/now también", async () => {
    expect((await getLiveEventCandidate())?.id).toBe(1097);
  });
});
