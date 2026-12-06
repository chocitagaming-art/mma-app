import { beforeEach, describe, expect, it, vi } from "vitest";

// DOS FALLOS DE LA FICHA DEL LUCHADOR QUE SALIERON EN LA REVISIÓN DEL 6-DIC-2026.
//
// 1. [d-titulo] LAS FINALES DEL ROAD TO UFC QUE SOLO ESTÁN EN ESPN SEGUÍAN SIENDO
//    «TÍTULO». La Season 2 (3-feb-2024) no está en `fights`, así que llega por
//    fight_history_espn con is_title_fight = true y promotion 'Road to UFC'. La
//    ficha de Rei Tsuruya (7069), Rongzhu (6848) y Yizha (6851) pintaba la placa
//    «Título» y «N de sus últimas 10 peleas fueron por el título». El dueño: solo
//    cuenta el cinturón UFC. Los cinturones regionales (LFA, Bellator…) se
//    quedan como están: eso lo decide él.
//
// 2. LA FECHA DEL HISTORIAL LLEGABA COMO `Date`, NO COMO TEXTO. `pg` convierte
//    las columnas `date` en objetos Date; el tipo dice `string`. La «Trayectoria
//    de ranking» (ranking-story.ts) hace `eventDate.slice(0, 10)` y la ficha
//    saltaba a la pantalla de error: «f.eventDate.slice is not a function»
//    (/fighters/6493 en las e2e). Además, `formatDate` formatea en UTC y un Date
//    de medianoche local en un equipo de Madrid pintaba el día anterior.
//
// ⚠️ ESTE FICHERO SE PONE ROJO CON EL CÓDIGO ANTERIOR AL CAMBIO. La «base» de
// abajo contesta como Postgres + pg: fechas como Date salvo que la consulta las
// pida `::text`, y la marca de título de ESPN tal cual salvo que la consulta
// filtre los torneos de la UFC.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import { sql } from "@/lib/db";
import { getFighterDetail } from "@/lib/queries/fighters";
import { rankMilestones } from "@/lib/ranking-story";

const sqlMock = vi.mocked(sql);

type Fila = Record<string, unknown>;

const TSURUYA = 7069;

const LUCHADOR: Fila = {
  id: TSURUYA,
  name: "Rei Tsuruya",
  nickname: null,
  nationality: "Japan",
  wins: 10,
  losses: 1,
  draws: 0,
  ufc_fight_count: "2",
};

/** Un combate suyo en `fights`, por el título (para la trayectoria de ranking). */
const HISTORIAL_UFC: Fila = {
  fight_id: 900001,
  event_id: 1001,
  event_name: "UFC Fight Night: prueba",
  event_date: "2025-03-01",
  opponent_id: 1,
  opponent_name: "Rival UFC",
  opponent_headshot: null,
  corner: "red",
  result: "win",
  method: "U-DEC",
  end_round: 5,
  end_time: "5:00",
  weight_class: "Flyweight",
  video_url: null,
  is_title_fight: true,
};

/** fight_history_espn de Tsuruya: la final de la Season 2 y un cinturón regional. */
const ESPN: Fila[] = [
  {
    id: 2604,
    promotion: "Road to UFC",
    event_name: "Road to UFC: Season 2 Finals",
    event_date: "2024-02-03",
    opponent_name: "Jiniushiyue",
    opponent_fighter_id: null,
    result: "win",
    method: "U-DEC",
    end_round: 3,
    end_time: "5:00",
    is_title_fight: true,
  },
  {
    id: 900002,
    promotion: "Pancrase",
    event_name: "Pancrase 330",
    event_date: "2022-11-13",
    opponent_name: "Rival regional",
    opponent_fighter_id: null,
    result: "win",
    method: "SUB",
    end_round: 2,
    end_time: "1:00",
    is_title_fight: true,
  },
];

const plana = (q: string) => q.replace(/--[^\n]*/g, "").replace(/\s+/g, " ");

/** `ILIKE` de Postgres, para los patrones `NOT ILIKE '...'` que traiga la consulta. */
function ilike(valor: string, patron: string): boolean {
  const re = patron.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${re}$`, "is").test(valor);
}

/** Como Postgres: la marca de ESPN solo cae si la consulta trae los NOT ILIKE. */
function tituloEspn(query: string, fila: Fila): boolean {
  const q = plana(query);
  let titulo = Boolean(fila.is_title_fight);
  for (const [, col, patron] of q.matchAll(/COALESCE\(h\.(promotion|event_name), ''\) NOT ILIKE '([^']*)'/g)) {
    if (ilike(String(fila[col] ?? ""), patron)) titulo = false;
  }
  return titulo;
}

/** Como pg: una columna `date` llega como Date salvo que se pida `::text`. */
function fecha(query: string, alias: string, valor: unknown): unknown {
  const comoTexto = new RegExp(`\\b${alias}\\.event_date::text as event_date\\b`).test(plana(query));
  return comoTexto ? valor : new Date(`${String(valor)}T00:00:00`);
}

function responder(query: string, params: unknown[] = []): Fila[] {
  if (params[0] !== TSURUYA) return [];
  if (query.includes("from fight_history_espn")) {
    return ESPN.map((fila) => ({
      ...fila,
      event_date: fecha(query, "h", fila.event_date),
      is_title_fight: tituloEspn(query, fila),
    }));
  }
  if (/from fighters f\s+where f\.id = \$1/.test(query)) return [LUCHADOR];
  if (query.includes("as opponent_name")) {
    return [{ ...HISTORIAL_UFC, event_date: fecha(query, "e", HISTORIAL_UFC.event_date) }];
  }
  return [];
}

beforeEach(() => {
  sqlMock.mockReset();
  sqlMock.mockImplementation((query: string, params?: unknown[]) =>
    Promise.resolve(responder(query, params) as never),
  );
});

describe("[d-titulo] el historial de ESPN en la ficha", () => {
  it("🔴 la final del Road to UFC de ESPN no sale como «Título»", async () => {
    const ficha = await getFighterDetail(TSURUYA);
    const final = ficha?.espnHistory?.find((f) => f.fightId === 2604);
    expect(final).toBeDefined();
    expect(final?.isTitleFight).toBe(false);
  });

  it("un cinturón regional sigue como está (decisión del dueño)", async () => {
    const ficha = await getFighterDetail(TSURUYA);
    expect(ficha?.espnHistory?.find((f) => f.fightId === 900002)?.isTitleFight).toBe(true);
  });
});

describe("la fecha del historial llega como texto", () => {
  it("🔴 historial UFC y de ESPN: eventDate es «aaaa-mm-dd», no un Date", async () => {
    const ficha = await getFighterDetail(TSURUYA);
    expect(ficha?.history.map((f) => f.eventDate)).toEqual(["2025-03-01"]);
    expect(ficha?.espnHistory?.map((f) => f.eventDate)).toEqual(["2024-02-03", "2022-11-13"]);
  });

  it("🔴 y la trayectoria de ranking no revienta con ese historial", async () => {
    const ficha = await getFighterDetail(TSURUYA);
    // Pasa de n.º 3 a campeón entre dos clasificaciones: rankMilestones busca
    // el combate por el título de esas fechas en el historial (titleFight).
    const serie = {
      division: "flyweight",
      label: "Peso Mosca",
      p4p: false,
      women: false,
      current: true,
      points: [
        { date: "2025-01-01", rank: 3, champion: false, outSince: null },
        { date: "2025-04-01", rank: 0, champion: true, outSince: null },
      ],
    } as unknown as Parameters<typeof rankMilestones>[0];
    const hitos = rankMilestones(serie, ficha?.history ?? []);
    expect(hitos.some((h) => h.detail.includes("Rival UFC"))).toBe(true);
  });
});
