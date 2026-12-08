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
  cinturonPorRotuloSql,
  cinturonUfcEspnSql,
  cinturonUfcSql,
  ERA_CINTURON_DESDE,
  finalDeTorneoMarcadaSql,
  finalDeTorneoSql,
} from "@/lib/cinturon-ufc";
import { sql } from "@/lib/db";
import { mainBoutOf } from "@/lib/event-card";
import { getEventDetail } from "@/lib/queries/events";

const sqlMock = vi.mocked(sql);

describe("cinturonUfcSql · la forma del predicado", () => {
  // Actualizada a propósito el 6-dic (revisión): la regla lleva ahora la
  // excepción de los cuatro cinturones con los asaltos mal guardados. Y otra
  // vez el 7-dic [b-pre2001]: antes de 2001, una final de torneo no es título.
  it("con los alias por defecto (fi, e)", () => {
    // [bout-label-web] 7-dic: con rótulo de UFCStats manda el rótulo; sin él, la deducción de antes.
    expect(cinturonUfcSql()).toBe(
      `COALESCE(CASE WHEN fi.bout_label IS NOT NULL THEN ${cinturonPorRotuloSql("fi")} ELSE ` +
        "fi.is_title_fight AND (fi.scheduled_rounds IS DISTINCT FROM 3 " +
        "OR e.event_date < DATE '2001-01-01' " +
        "OR fi.id IN (10479, 7372, 7081, 6701)) " +
        "AND NOT (e.event_date < DATE '2001-01-01' AND " +
        "EXISTS (SELECT 1 FROM fights otra WHERE otra.event_id = fi.event_id AND otra.id <> fi.id " +
        "AND otra.status IS DISTINCT FROM 'cancelled' " +
        "AND (otra.fighter_red_id IN (fi.fighter_red_id, fi.fighter_blue_id) " +
        "OR otra.fighter_blue_id IN (fi.fighter_red_id, fi.fighter_blue_id)))) END, false)",
    );
  });

  it("honra los alias que se le pasan", () => {
    expect(cinturonUfcSql("f", "ev")).toBe(
      `COALESCE(CASE WHEN f.bout_label IS NOT NULL THEN ${cinturonPorRotuloSql("f")} ELSE ` +
        "f.is_title_fight AND (f.scheduled_rounds IS DISTINCT FROM 3 " +
        "OR ev.event_date < DATE '2001-01-01' " +
        "OR f.id IN (10479, 7372, 7081, 6701)) " +
        "AND NOT (ev.event_date < DATE '2001-01-01' AND " +
        "EXISTS (SELECT 1 FROM fights otra WHERE otra.event_id = f.event_id AND otra.id <> f.id " +
        "AND otra.status IS DISTINCT FROM 'cancelled' " +
        "AND (otra.fighter_red_id IN (f.fighter_red_id, f.fighter_blue_id) " +
        "OR otra.fighter_blue_id IN (f.fighter_red_id, f.fighter_blue_id)))) END, false)",
    );
  });

  it("🔴 [b-pre2001] antes de 2001 una final de torneo (los dos ya pelearon esa noche) no es título", () => {
    expect(cinturonUfcSql()).toContain(`AND NOT (e.event_date < DATE '2001-01-01' AND ${finalDeTorneoSql("fi")})`);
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

  it("antes de 2001 los asaltos no significaban lo mismo: la frontera es el 1-ene-2001", () => {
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

  // 8-dic-2026: la cuarta, la ficha del combate (getFightDetail), por la placa
  // dorada «Cinturón del peso …» del cara a cara (maqueta A).
  it("🔴 en las cuatro consultas que leen is_title_fight de fights: la cartelera, el historial, el radar y la ficha del combate", () => {
    const reparto: Record<string, number> = {};
    for (const ruta of FUENTES) {
      if (ruta === "lib/cinturon-ufc.ts") continue;
      const n = (leer(ruta).match(/cinturonUfcSql\(/g) ?? []).length;
      if (n > 0) reparto[ruta] = n;
    }
    expect(reparto).toEqual({
      "lib/queries/events.ts": 1,
      "lib/queries/fighters.detail.ts": 1,
      "lib/queries/fights.ts": 1,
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
  bout_label: null as string | null,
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
function cartelera(texto: string, filas: Fila[], fecha: string): Fila[] {
  const conRegla = texto.includes(`${cinturonUfcSql("fi", "ev")} AS is_title_fight`);
  const salvados = (texto.match(/fi\.id IN \(([\d, ]+)\)/)?.[1] ?? "")
    .split(",")
    .map((n) => Number(n.trim()))
    .filter(Boolean);
  const pre2001 = fecha < ERA_CINTURON_DESDE;
  // [b-pre2001] Lo que contesta el EXISTS: ¿alguno de los dos pelea otra vez en la cartelera?
  const finalDeTorneo = (fila: Fila) =>
    texto.includes(finalDeTorneoSql("fi")) &&
    filas.some(
      (otra) =>
        otra.fight_id !== fila.fight_id &&
        [otra.red_id, otra.blue_id].some((id) => id === fila.red_id || id === fila.blue_id),
    );
  // [b-pre2001] La columna de la final de torneo, solo si la consulta la pide.
  const pideFinal = texto.includes(`${finalDeTorneoMarcadaSql("fi", "ev")} AS is_tournament_final`);
  // [bout-label-web] With a UFCStats label the query's CASE answers from the label
  // alone (its ILIKE clauses, read from the query TEXT), never from the deduction.
  // Codex review (R3): the THEN branch is read from the query text too, not rebuilt
  // with cinturonPorRotuloSql: a «THEN FALSE» in the query must change the answer.
  const entonces = /fi\.bout_label IS NOT NULL THEN (.*?) ELSE /.exec(texto)?.[1];
  const mandaRotulo = (fila: Fila) => entonces != null && fila.bout_label != null;
  return filas.map((fila) => ({
    ...fila,
    ...(pideFinal ? { is_tournament_final: fila.is_title_fight && pre2001 && finalDeTorneo(fila) } : {}),
    is_title_fight: !conRegla
      ? fila.is_title_fight
      : mandaRotulo(fila)
        ? evaluarRotulo(entonces as string, fila.bout_label as string)
        : fila.is_title_fight &&
          (pre2001 || fila.scheduled_rounds !== 3 || salvados.includes(fila.fight_id)) &&
          !(pre2001 && finalDeTorneo(fila)),
  }));
}

function base(evento: typeof UFC_325, filas: Fila[]) {
  sqlMock.mockReset();
  sqlMock.mockImplementation((async (texto: string) => {
    if (texto.includes("FROM fight_bonuses")) return [];
    if (texto.includes("FROM events WHERE id")) return [evento];
    if (texto.includes("FROM fights fi")) return cartelera(texto, filas, evento.event_date);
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

/**
 * [b-pre2001] UFC 5 (1057), 7-abr-1995, tal y como está en la base: sin
 * bout_order, y ufcstats marca como título DOS combates, la final del torneo
 * (Beneteau-Severn, 11604) y la superpelea (Gracie-Shamrock 2, 11605). La
 * final no es un cinturón: Beneteau y Severn ya habían peleado esa noche. La
 * superpelea sí lo es (el cinturón de la superpelea, el abuelo del de los
 * pesados). Aquí van con los ids de luchador de verdad.
 */
const UFC_5 = { ...UFC_325, id: 1057, name: "UFC 5: The Return of the Beast", event_date: "1995-04-07" };
const SEVERN = 1;
const BENETEAU = 2;
const pelea = (fight_id: number, red_id: number, blue_id: number, titulo: boolean): Fila => ({
  ...combate(fight_id, 3, `r${red_id}`, `b${blue_id}`),
  red_id,
  blue_id,
  winner_id: red_id,
  is_title_fight: titulo,
});
const CARTELERA_UFC_5: Fila[] = [
  pelea(11596, SEVERN, 10, false),
  pelea(11597, BENETEAU, 11, false),
  pelea(11600, SEVERN, 12, false),
  pelea(11601, BENETEAU, 13, false),
  pelea(11604, BENETEAU, SEVERN, true),
  pelea(11605, 20, 21, true), // Royce Gracie - Ken Shamrock, superpelea
];

describe("[b-pre2001] los UFC de torneo: la final no es un cinturón, la superpelea sí", () => {
  beforeEach(() => base(UFC_5, CARTELERA_UFC_5));

  it("🔴 en el UFC 5 solo la superpelea Gracie-Shamrock es título", async () => {
    const evento = await getEventDetail(1057);
    const titulos = (evento?.bouts ?? []).filter((b) => b.isTitleFight).map((b) => b.fightId);
    expect(titulos).toEqual([11605]);
  });

  it("🔴 y por eso mainBoutOf encuentra el estelar de verdad", async () => {
    const evento = await getEventDetail(1057);
    expect(mainBoutOf(evento?.bouts ?? [])?.fightId).toBe(11605);
  });
});

/**
 * [b-pre2001] UFC 10 (1051), 12-jul-1996, sin bout_order: su ÚNICA marca de
 * ufcstats es la final del torneo, Coleman-Frye (11549), que fue el combate
 * estelar. Revisión del 7-dic: con la regla nueva deja de ser título y la
 * velada se quedaba sin titular y sin foto del ganador (igual el Ultimate
 * Ultimate '95, 11574, y el '96, 11531). Coleman y Frye ya habían peleado esa
 * noche (semifinales).
 */
const UFC_10 = { ...UFC_325, id: 1051, name: "UFC 10: The Tournament", event_date: "1996-07-12" };
const COLEMAN = 40;
const FRYE = 41;

describe("[b-pre2001] la final de un torneo sigue siendo el estelar, sin placa de título", () => {
  beforeEach(() =>
    base(UFC_10, [
      pelea(11545, COLEMAN, 42, false),
      pelea(11546, FRYE, 43, false),
      pelea(11547, COLEMAN, 44, false),
      pelea(11548, FRYE, 45, false),
      pelea(11549, COLEMAN, FRYE, true),
    ]),
  );

  it("🔴 Coleman-Frye no es título, pero sí la final del torneo", async () => {
    const evento = await getEventDetail(1051);
    const final = (evento?.bouts ?? []).find((b) => b.fightId === 11549);
    expect(final?.isTitleFight).toBe(false);
    expect(final?.isTournamentFinal).toBe(true);
    expect((evento?.bouts ?? []).filter((b) => b.isTournamentFinal).map((b) => b.fightId)).toEqual([11549]);
  });

  it("🔴 y mainBoutOf la elige como estelar: el UFC 10 no pierde su titular", async () => {
    const evento = await getEventDetail(1051);
    expect(mainBoutOf(evento?.bouts ?? [])?.fightId).toBe(11549);
  });
});

describe("finalDeTorneoMarcadaSql · la forma", () => {
  it("la marca de ufcstats, antes de 2001 y con alguno de los dos repitiendo esa noche; nunca NULL", () => {
    expect(finalDeTorneoMarcadaSql("fi", "ev")).toBe(
      `COALESCE(fi.is_title_fight AND ev.event_date < DATE '2001-01-01' AND ${finalDeTorneoSql("fi")}, false)`,
    );
  });
});

/** UFC 22 (1036), 1999: un cinturón a cinco asaltos y nadie repite esa noche. */
const UFC_22 = { ...UFC_325, id: 1036, name: "UFC 22: Only One Can be Champion", event_date: "1999-09-24" };

describe("[b-pre2001] los cinturones de verdad de antes de 2001 siguen siendo título", () => {
  beforeEach(() =>
    base(UFC_22, [
      { ...pelea(11428, 30, 31, true), scheduled_rounds: 5 }, // Tito Ortiz - Frank Shamrock
      pelea(11429, 32, 33, false),
    ]),
  );

  it("Frank Shamrock - Tito Ortiz conserva su placa", async () => {
    const evento = await getEventDetail(1036);
    const titulos = (evento?.bouts ?? []).filter((b) => b.isTitleFight).map((b) => b.fightId);
    expect(titulos).toEqual([11428]);
  });
});

// ---------------------------------------------------------------------------
// [bout-label-web] EL RÓTULO DE UFCSTATS MANDA (dueño, Ronda 3, 7-dic-2026).
//
// La ingesta guarda ya en `fights.bout_label` el rótulo literal de UFCStats
// (migración 036). Cuando está, decide él: cinturón UFC solo si es «UFC …
// Title Bout» (interino incluido); «… Tournament Title Bout» (TUF, Road to UFC,
// torneos antiguos) y el BMF no lo son; y un estelar a cinco asaltos sin
// cinturón tampoco. Cuando es NULL (veladas futuras o sin rellenar), la
// deducción de siempre por los asaltos.
//
// ⚠️ ESTE BLOQUE SE PONE ROJO CON EL CÓDIGO ANTERIOR: la regla no miraba el rótulo.
// ---------------------------------------------------------------------------

/** Postgres ILIKE, for the plain patterns the rule uses (% and _, no escapes). */
function ilike(valor: string, patron: string): boolean {
  const re = patron
    .split("")
    .map((c) => (c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("");
  return new RegExp(`^${re}$`, "is").test(valor);
}

/**
 * Evaluates the label fragment the way Postgres would: an AND of
 * `<col> [NOT] ILIKE '<pattern>'` clauses. Anything else in the fragment
 * fails the test, so the emulator can never silently skip a clause.
 */
function evaluarRotulo(fragmento: string, rotulo: string): boolean {
  const cuerpo = fragmento.replace(/^\(|\)$/g, "");
  const clausulas = cuerpo.split(/\s+AND\s+/);
  return clausulas.every((c) => {
    if (/^(TRUE|FALSE)$/i.test(c)) return c.toUpperCase() === "TRUE";
    const m = c.match(/^\w+\.bout_label (NOT )?ILIKE '([^']*)'$/);
    if (!m) throw new Error(`Cláusula que el emulador no sabe leer: ${c}`);
    const cumple = ilike(rotulo, m[2].replace(/''/g, "'"));
    return m[1] ? !cumple : cumple;
  });
}

describe("[bout-label-web] cinturonPorRotuloSql · qué rótulos son cinturón UFC", () => {
  it.each([
    ["UFC Heavyweight Title Bout", true],
    ["UFC Interim Lightweight Title Bout", true],
    ["UFC Women's Strawweight Title Bout", true],
    ["UFC Light Heavyweight Title Bout", true],
    ["Ultimate Fighter 33 Welterweight Tournament Title Bout", false],
    ["Road to UFC Season 4 Flyweight Tournament Title Bout", false],
    ["UFC Heavyweight Tournament Title Bout", false],
    ["UFC BMF Title Bout", false],
    // A title label that is not UFC's and not a tournament: no UFC belt.
    ["Strikeforce Light Heavyweight Title Bout", false],
    ["Lightweight Title Bout", false],
    ["Lightweight Bout", false],
    ["Women's Strawweight Bout", false],
    ["Catch Weight Bout", false],
  ])("«%s» → %s", (rotulo, esperado) => {
    expect(evaluarRotulo(cinturonPorRotuloSql("fi"), rotulo)).toBe(esperado);
  });

  it("honra el alias y no lleva nada más que cláusulas ILIKE sobre el rótulo", () => {
    expect(cinturonPorRotuloSql("f")).toMatch(/^\(f\.bout_label ILIKE /);
    expect(cinturonPorRotuloSql("f")).not.toContain("fi.");
  });

  it("🔴 cinturonUfcSql: con rótulo manda el rótulo; con NULL, la deducción de antes intacta", () => {
    const regla = cinturonUfcSql();
    expect(regla).toContain(`CASE WHEN fi.bout_label IS NOT NULL THEN ${cinturonPorRotuloSql("fi")} ELSE `);
    expect(regla).toMatch(/^COALESCE\(CASE WHEN .* END, false\)$/);
  });
});

/** Una velada de 2026 ya con los rótulos de UFCStats rellenos. */
const VELADA_CON_ROTULOS = { ...UFC_325, id: 1105, name: "UFC con rótulos", event_date: "2026-11-15" };
const conRotulo = (fila: Fila, bout_label: string | null, titulo = fila.is_title_fight): Fila => ({
  ...fila,
  bout_label,
  is_title_fight: titulo,
});

describe("[bout-label-web] la ficha de una velada con rótulos", () => {
  beforeEach(() =>
    base(VELADA_CON_ROTULOS, [
      // Interim belt bout stored at 3 rounds (bad data): the label saves it.
      conRotulo(combate(20001, 3, "A", "B"), "UFC Interim Lightweight Title Bout"),
      // 5-round main event with no belt, wrongly flagged: the label clears it.
      conRotulo(combate(20002, 5, "C", "D"), "Welterweight Bout"),
      // TUF final at 5 rounds: a tournament, not a UFC belt.
      conRotulo(combate(20003, 5, "E", "F"), "Ultimate Fighter 33 Welterweight Tournament Title Bout"),
      // BMF: UFCStats gives it the belt icon; it is not a UFC belt.
      conRotulo(combate(20004, 5, "G", "H"), "UFC BMF Title Bout"),
      // No label yet: today's deduction (5 rounds + flag = belt).
      conRotulo(combate(20005, 5, "I", "J"), null),
      // No label, 3 rounds + flag: today's deduction says tournament final.
      conRotulo(combate(20006, 3, "K", "L"), null),
    ]),
  );

  it("🔴 cinturón solo el «UFC … Title Bout» y, sin rótulo, el de cinco asaltos", async () => {
    const evento = await getEventDetail(1105);
    const titulos = (evento?.bouts ?? []).filter((b) => b.isTitleFight).map((b) => b.fightId);
    expect(titulos).toEqual([20001, 20005]);
  });
});
