import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { beforeEach, describe, expect, it, vi } from "vitest";

// [d-titulo] «COMBATE POR EL TÍTULO» ES SOLO EL CINTURÓN UFC.
//
// ufcstats pone el icono del cinturón también en las finales del TUF y del Road
// to UFC, y la web las pintaba con la placa dorada «Título». En el UFC 325
// (1067) salían CUATRO: Volkanovski-Lopes 2 (11947, a 5 asaltos) y las tres
// finales del Road to UFC (11957, 11958, 11959, a 3). El dueño, 6-dic-2026:
// solo cuenta el cinturón UFC.
//
// ⚠️ ESTE FICHERO SE PONE ROJO CON EL CÓDIGO ANTERIOR AL CAMBIO: la ficha del
// UFC 325 cuenta cuatro títulos y `mainBoutOf` (que, sin bout_order, elige el
// estelar por el ÚNICO título de la cartelera) no encuentra estelar.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: never[]) => unknown) => fn,
}));

import {
  CINTURONES_CON_ASALTOS_MAL_GUARDADOS,
  cinturonUfcEspnSql,
  cinturonUfcSql,
  ERA_CINTURON_DESDE,
} from "@/lib/cinturon-ufc";
import { sql } from "@/lib/db";
import { mainBoutOf } from "@/lib/event-card";
import { getEventDetail } from "@/lib/queries/events";

const sqlMock = vi.mocked(sql);

describe("cinturonUfcSql · la forma del predicado", () => {
  // Actualizada a propósito el 6-dic (revisión): la regla lleva ahora la
  // excepción de los cuatro cinturones con los asaltos mal guardados.
  it("con los alias por defecto (fi, e)", () => {
    expect(cinturonUfcSql()).toBe(
      "COALESCE(fi.is_title_fight AND (fi.scheduled_rounds IS DISTINCT FROM 3 " +
        "OR e.event_date < DATE '2001-01-01' " +
        "OR fi.id IN (10479, 7372, 7081, 6701)), false)",
    );
  });

  it("honra los alias que se le pasan", () => {
    expect(cinturonUfcSql("f", "ev")).toBe(
      "COALESCE(f.is_title_fight AND (f.scheduled_rounds IS DISTINCT FROM 3 " +
        "OR ev.event_date < DATE '2001-01-01' " +
        "OR f.id IN (10479, 7372, 7081, 6701)), false)",
    );
  });

  it("🔴 los cuatro cinturones de verdad guardados a 3 asaltos siguen siendo título", () => {
    // Lesnar-Mir 2 (UFC 100), y Cyborg en el UFC 214, 222 y 232: todos a
    // cinco asaltos, con scheduled_rounds = 3 en la base. Sin esta excepción
    // el UFC 100 se queda con un solo título y la ficha publica un estelar
    // falso (St-Pierre-Alves).
    expect([...CINTURONES_CON_ASALTOS_MAL_GUARDADOS]).toEqual([10479, 7372, 7081, 6701]);
    expect(cinturonUfcSql()).toContain("OR fi.id IN (10479, 7372, 7081, 6701)");
  });

  it("🪤 IS DISTINCT FROM y no <>: un scheduled_rounds NULL (desconocido) respeta la marca", () => {
    expect(cinturonUfcSql()).toContain("IS DISTINCT FROM 3");
    expect(cinturonUfcSql()).not.toMatch(/<>\s*3/);
  });

  it("🪤 nunca devuelve NULL: el mapeo de fighters.detail lo pasa tal cual a un boolean", () => {
    expect(cinturonUfcSql()).toMatch(/^COALESCE\(.*, false\)$/);
  });

  it("antes de 2001 se respeta la marca: los asaltos no significaban lo mismo", () => {
    expect(ERA_CINTURON_DESDE).toBe("2001-01-01");
  });
});

// El cableado: las TRES consultas que leen `fights.is_title_fight` para la web
// tienen que pasar por la regla. Una que lo lea a pelo vuelve a pintar «Título»
// en una final del TUF, y solo en esa página.
const SRC = new URL("./../", import.meta.url);

function recorrer(ruta: string): string[] {
  const salida: string[] = [];
  for (const e of readdirSync(fileURLToPath(new URL(ruta, SRC)), { withFileTypes: true })) {
    const hijo = `${ruta}${e.name}`;
    if (e.isDirectory()) salida.push(...recorrer(`${hijo}/`));
    else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) salida.push(hijo);
  }
  return salida;
}

const FUENTES = recorrer("");
const leer = (ruta: string) => readFileSync(fileURLToPath(new URL(ruta, SRC)), "utf8");

describe("cinturonUfcSql · dónde se usa", () => {
  it("se lee de verdad el árbol de src/", () => {
    expect(FUENTES.length).toBeGreaterThan(200);
    expect(FUENTES).toContain("lib/queries/events.ts");
  });

  it("🔴 en las tres consultas que leen is_title_fight de fights: la cartelera, el historial y el radar", () => {
    const reparto: Record<string, number> = {};
    for (const ruta of FUENTES) {
      if (ruta === "lib/cinturon-ufc.ts") continue;
      const n = (leer(ruta).match(/cinturonUfcSql\(/g) ?? []).length;
      if (n > 0) reparto[ruta] = n;
    }
    expect(reparto).toEqual({
      "lib/queries/events.ts": 1,
      "lib/queries/fighters.detail.ts": 1,
      "lib/queries/skill-radar.ts": 1,
    });
  });

  it("🔴 y ninguna consulta lee fights.is_title_fight a pelo", () => {
    // `fi.`/`f.`/`fights.` son los alias de fights en src/.
    const aPelo = FUENTES.filter(
      (ruta) => ruta !== "lib/cinturon-ufc.ts" && /\b(fi|f|fights)\.is_title_fight\b/.test(leer(ruta)),
    );
    expect(aPelo).toEqual([]);
  });

  it("🔴 el historial de ESPN pasa por su propia regla y no lee h.is_title_fight a pelo", () => {
    // La Season 2 del Road to UFC (3-feb-2024) solo está en fight_history_espn,
    // con is_title_fight = true: Tsuruya (7069), Rongzhu (6848) y Yizha (6851).
    const reparto: Record<string, number> = {};
    for (const ruta of FUENTES) {
      if (ruta === "lib/cinturon-ufc.ts") continue;
      const n = (leer(ruta).match(/cinturonUfcEspnSql\(/g) ?? []).length;
      if (n > 0) reparto[ruta] = n;
    }
    expect(reparto).toEqual({ "lib/queries/fighters.detail.ts": 1 });
    const aPelo = FUENTES.filter(
      (ruta) => ruta !== "lib/cinturon-ufc.ts" && /\bh\.is_title_fight\b/.test(leer(ruta)),
    );
    expect(aPelo).toEqual([]);
  });
});

describe("cinturonUfcEspnSql · el historial de ESPN", () => {
  it("la forma del predicado", () => {
    expect(cinturonUfcEspnSql()).toBe(
      "COALESCE(h.is_title_fight AND COALESCE(h.promotion, '') NOT ILIKE 'Road to UFC%' " +
        "AND COALESCE(h.event_name, '') NOT ILIKE '%Road to UFC%' " +
        "AND COALESCE(h.event_name, '') NOT ILIKE '%The Ultimate Fighter%', false)",
    );
  });

  it("🪤 «Ultimate Fight League» o «Ultimate Battle Grounds» no caen por error: se busca «The Ultimate Fighter»", () => {
    expect(cinturonUfcEspnSql()).not.toMatch(/'%Ultimate%'/);
  });
});

/** UFC 325 (1067), tal y como está en la base: sin bout_order (ufcstats). */
const UFC_325 = {
  id: 1067,
  name: "UFC 325: Volkanovski vs. Lopes 2",
  event_date: "2026-01-31",
  location: null,
  status: "completed",
  start_time: null,
  image_url: null,
  faceoff_video_id: null,
  faceoff_video_title: null,
  weighin_video_id: null,
  weighin_video_title: null,
  press_video_id: null,
  press_video_title: null,
  live_video_id: null,
  live_video_title: null,
  broadcast: null,
  ticket_url: null,
  tagline: null,
  headliner: null,
  source: "ufcstats",
  source_id: null,
  early_prelims_time: null,
  prelims_time: null,
};

const combate = (fight_id: number, rounds: number, red: string, blue: string) => ({
  fight_id,
  weight_class: "Featherweight",
  method: "U-DEC",
  end_round: rounds,
  end_time: "5:00",
  scheduled_rounds: rounds,
  winner_id: fight_id * 10,
  bout_order: null,
  card_segment: null,
  status: null,
  is_title_fight: true,
  odds_red: null,
  odds_blue: null,
  red_fighter_name: red,
  blue_fighter_name: blue,
  red_id: fight_id * 10,
  red_name: red,
  blue_id: fight_id * 10 + 1,
  blue_name: blue,
});

const CARTELERA = [
  combate(11947, 5, "Alexander Volkanovski", "Diego Lopes"),
  combate(11957, 3, "Sangwook Kim", "Dom Mar Fan"),
  combate(11958, 3, "Keiichiro Nakamura", "Sebastian Szalay"),
  combate(11959, 3, "Sulangrangbo", "Lawrence Lui"),
];

type Fila = ReturnType<typeof combate>;

/**
 * Lo que Postgres contestaría a la consulta de la cartelera. La regla solo se
 * aplica si la consulta la pide, y la excepción de los cinturones con los
 * asaltos mal guardados se lee del TEXTO de la consulta (`fi.id IN (...)`):
 * si alguien quita un id del código, la «base» deja de salvarlo.
 */
function cartelera(texto: string, filas: Fila[]): Fila[] {
  const conRegla = texto.includes(`${cinturonUfcSql("fi", "ev")} AS is_title_fight`);
  const salvados = (texto.match(/fi\.id IN \(([\d, ]+)\)/)?.[1] ?? "")
    .split(",")
    .map((n) => Number(n.trim()))
    .filter(Boolean);
  return filas.map((fila) => ({
    ...fila,
    is_title_fight: conRegla
      ? fila.is_title_fight && (fila.scheduled_rounds !== 3 || salvados.includes(fila.fight_id))
      : fila.is_title_fight,
  }));
}

function base(evento: typeof UFC_325, filas: Fila[]) {
  sqlMock.mockReset();
  sqlMock.mockImplementation((async (texto: string) => {
    if (texto.includes("FROM fight_bonuses")) return [];
    if (texto.includes("FROM events WHERE id")) return [evento];
    if (texto.includes("FROM fights fi")) return cartelera(texto, filas);
    throw new Error(`Consulta inesperada:\n${texto}`);
  }) as unknown as typeof sql);
}

describe("[d-titulo] la ficha del UFC 325", () => {
  beforeEach(() => base(UFC_325, CARTELERA));

  it("🔴 solo el combate de Volkanovski es por el título; las finales del Road to UFC no", async () => {
    const evento = await getEventDetail(1067);
    const titulos = (evento?.bouts ?? []).filter((b) => b.isTitleFight).map((b) => b.fightId);
    expect(titulos).toEqual([11947]);
  });

  it("🔴 y por eso, sin bout_order, mainBoutOf encuentra el estelar", async () => {
    const evento = await getEventDetail(1067);
    expect(mainBoutOf(evento?.bouts ?? [])?.fightId).toBe(11947);
  });
});

const sinTitulo = (fila: Fila): Fila => ({ ...fila, is_title_fight: false });

/**
 * UFC 100 (929), tal y como está en la base el 6-dic-2026: sin bout_order, y
 * Lesnar-Mir 2 (10479, el estelar, a cinco asaltos) guardado con
 * scheduled_rounds = 3. Revisión del 6-dic: con la regla de los 3 asaltos a
 * secas, Lesnar-Mir dejaba de ser título, solo quedaba St-Pierre-Alves y la
 * ficha publicaba «St-Pierre gana a Alves a los puntos» y «El estelar, en
 * cifras» de un combate que no fue el estelar.
 */
const UFC_100 = { ...UFC_325, id: 929, name: "UFC 100", event_date: "2009-07-11" };
const CARTELERA_UFC_100: Fila[] = [
  sinTitulo(combate(10478, 3, "Paulo Thiago", "Jon Fitch")),
  combate(10479, 3, "Frank Mir", "Brock Lesnar"),
  combate(10480, 5, "Thiago Alves", "Georges St-Pierre"),
  sinTitulo(combate(10481, 3, "Dan Henderson", "Michael Bisping")),
  sinTitulo(combate(10485, 3, "Jon Jones", "Jake O'Brien")),
];

describe("[d-titulo] la ficha del UFC 100 no inventa un estelar", () => {
  beforeEach(() => base(UFC_100, CARTELERA_UFC_100));

  it("🔴 Lesnar-Mir 2 sigue siendo título aunque la base lo tenga a 3 asaltos", async () => {
    const evento = await getEventDetail(929);
    const titulos = (evento?.bouts ?? []).filter((b) => b.isTitleFight).map((b) => b.fightId);
    expect(titulos).toEqual([10479, 10480]);
  });

  it("🔴 mainBoutOf no elige St-Pierre-Alves: dos títulos y sin bout_order = sin estelar", async () => {
    const evento = await getEventDetail(929);
    const estelar = mainBoutOf(evento?.bouts ?? []);
    expect(estelar?.fightId).not.toBe(10480);
    expect(estelar).toBeNull();
  });
});

/** UFC 222 (630): Cyborg-Kunitskaya (7081), cinturón a cinco guardado a tres. */
const UFC_222 = { ...UFC_325, id: 630, name: "UFC 222: Cyborg vs. Kunitskaya", event_date: "2018-03-03" };

describe("[d-titulo] los cinturones de Cris Cyborg", () => {
  beforeEach(() =>
    base(UFC_222, [
      combate(7081, 3, "Yana Santos", "Cristiane Justino"),
      sinTitulo(combate(7082, 3, "Frankie Edgar", "Brian Ortega")),
    ]),
  );

  it("🔴 el UFC 222 conserva su único título, el estelar", async () => {
    const evento = await getEventDetail(630);
    const titulos = (evento?.bouts ?? []).filter((b) => b.isTitleFight).map((b) => b.fightId);
    expect(titulos).toEqual([7081]);
    expect(mainBoutOf(evento?.bouts ?? [])?.fightId).toBe(7081);
  });
});
