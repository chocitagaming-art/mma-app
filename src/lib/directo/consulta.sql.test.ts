import { beforeEach, describe, expect, it, vi } from "vitest";

// LA OTRA MITAD DEL PANEL. `consulta.test.ts` prueba `decidir` como función
// pura —el veredicto— y ahí se acaba: nadie miraba nunca QUÉ le pregunta el
// panel a la base. RESULTADOS_SQL no aparecía en un solo test, y por eso su
// `WHERE event_id = $1` a secas sobrevivió: contaba las peleas CANCELADAS en el
// denominador del marcador.
//
// Medido contra Neon el 16-ago-2026 con el 1064 (UFC 330): 14 filas, 2
// canceladas (12894 y 13314), 12 con ganador y método. Sin el filtro el panel
// enseñaba 12/14 y `cartelCompleto` no se cumplía JAMÁS, así que la velada no
// se daba por cerrada aunque estuviera entera. Una pelea cancelada no tiene
// ganador ni método POR DEFINICIÓN: nunca puede completar la fracción.
vi.mock("@/lib/db", () => ({ sql: vi.fn() }));

import { sql } from "@/lib/db";
import { obtenerDirecto } from "@/lib/directo/consulta";
import { conCarteleraSql, eventoPrincipalSql } from "@/lib/event-tier";

const sqlMock = vi.mocked(sql);

/** Una velada de anoche: la ventana ya está cerrada por reloj. */
const ANOCHE = new Date(Date.now() - 20 * 3_600_000).toISOString();

/**
 * Contesta según QUÉ consulta llega, no según el orden: las cuatro salen juntas
 * en un `Promise.all` y el orden de llegada no está garantizado.
 */
function responder(query: string): Record<string, unknown>[] {
  if (query.includes("FROM events")) {
    return [{
      id: 1064,
      name: "UFC 330: Makhachev vs. Machado Garry",
      early_prelims_time: ANOCHE,
      prelims_time: null,
      start_time: ANOCHE,
    }];
  }
  // [n-7] Las dos consultas nuevas también nombran `live_fight_stat_samples`
  // (la película de cada combate y desde cuándo dura el «End R»), así que se
  // reconocen ANTES por lo que solo ellas piden.
  if (query.includes("AS resuelto")) return [];
  if (query.includes("AS desde_detalle")) return [];
  if (query.includes("NOW() - INTERVAL '60 minutes'")) return [];
  if (query.includes("live_fight_stat_samples")) {
    return [{ muestras: "288", peleas: "12", ultima: ANOCHE, ritmo: "0" }];
  }
  if (query.includes("COUNT(*)::text AS n")) return [{ n: "0" }];
  if (query.includes("AS metodo")) {
    // Lo que devuelve la consulta CON el filtro puesto. El 12/12/12 real.
    return [{ total: "12", ganador: "12", metodo: "12", sellados: "12" }];
  }
  throw new Error(`Consulta inesperada en el panel de directo:\n${query}`);
}

/**
 * El predicado del evento destacado SIN el alias: EVENTO_SQL mira `events` a
 * pelo, sin ponerle uno, así que lo que se cuenta es la CONDICIÓN y no el
 * prefijo. Se deriva del módulo para que añadir un tipo secundario mañana no
 * deje este fichero contando una cadena que ya no se escribe.
 */
const NUCLEO_TIER = eventoPrincipalSql("e").replace(/^e\./, "");

/** Cuántas veces aparece el predicado en un SQL. */
function vecesElPredicado(query: string): number {
  const escapado = NUCLEO_TIER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (query.match(new RegExp(escapado, "gi")) ?? []).length;
}

describe("obtenerDirecto · qué le pregunta el panel a la base", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) =>
      Promise.resolve(responder(query) as never),
    );
  });

  it("no mete las peleas canceladas en el marcador de resultados", async () => {
    await obtenerDirecto();

    const consulta = sqlMock.mock.calls
      .map(([query]) => query)
      .find((query) => query.includes("AS metodo"));

    expect(consulta).toBeDefined();
    // El mismo predicado NULL-safe que usa el resto del repo (`status` sólo
    // vale NULL o 'cancelled'; un `!= 'cancelled'` se tragaría los NULL).
    expect(consulta).toContain("status IS DISTINCT FROM 'cancelled'");
  });

  it("y el marcador que llega a la página es el que cierra la velada", async () => {
    // La cadena entera: total → `cartelCompleto` → veredicto. Es lo que el
    // 12/14 rompía: con el denominador inflado el panel no cerraba nunca.
    const d = await obtenerDirecto();

    expect(d.resultados).toEqual({ total: 12, conGanador: 12, conMetodo: 12, sellados: 12 });
    expect(d.nivel).toBe("grabada");
  });

  it("🔴 la velada que se vigila se elige saltándose los Road To UFC", async () => {
    // EL FALLO DEL 26-AGO-2026. Un "Road To UFC" del viernes (id 1094, 2
    // combates) se coló como «la velada de ahora» y desplazó al UFC Fight Night
    // del sábado (id 1065, 13 combates). Los dos son `promotion_id = 1`, así
    // que la promotora NO los distingue, y esta consulta elegía por CERCANÍA en
    // el tiempo: el viernes gana al sábado. Con la ventana del Road To UFC
    // abierta, el panel se habría pasado la noche del sábado diciendo "sin
    // muestras" de un evento de dos combates mientras la velada de verdad se
    // grababa sola y sin vigilancia. Lo arregla `events.tier` (migración 028).
    await obtenerDirecto();
    const consulta = sqlMock.mock.calls
      .map(([query]) => query)
      .find((query) => query.includes("FROM events"));

    expect(consulta).toBeDefined();
    // UNA vez y exactamente una: es la única consulta del fichero que ELIGE
    // evento. Se cuenta en vez de mirarla con un `toContain` porque el día que
    // esa cláusula se duplique en un `OR` mal cerrado, o que alguien la copie a
    // otro CTE, el número lo dice y la presencia no.
    expect(vecesElPredicado(consulta as string)).toBe(1);
  });

  // [n-1] Una velada anunciada sin un solo combate (ESPN las publica semanas
  // antes) no es la que se vigila: si cae más cerca en el tiempo, el panel se
  // pasaba la noche diciendo «sin muestras» de un evento vacío. Como la consulta
  // mira `FROM events` sin alias, el EXISTS tiene que correlacionar con
  // `events.id`: con un `id` a secas se resolvería contra `fights`.
  it("🔴 [n-1] y solo entre las que tienen al menos un combate activo", async () => {
    await obtenerDirecto();
    const consultas = sqlMock.mock.calls.map(([query]) => query);
    const evento = consultas.find((query) => query.includes("FROM events")) as string;

    expect(evento).toContain(conCarteleraSql(""));
    expect(evento).toContain("f_cartelera.event_id = events.id");
    // Una vez, y solo en la que elige: las otras cuatro ya van por event_id = $1.
    const total = consultas.reduce((n, q) => n + (q.split("FROM fights f_cartelera").length - 1), 0);
    expect(total).toBe(1);
  });

  it("y NO se lo pone a las otras cuatro, que ya van atadas a ese evento", async () => {
    // Las cuatro siguientes preguntan `WHERE ... event_id = $1` con el id que
    // acaba de elegir la de arriba: el tipo de evento ya está decidido y
    // repetir el filtro no cambia una fila. Pero si un día el vigilante tiene
    // que mirar a propósito un Road To UFC (`tier_override`, o una velada rara
    // metida a mano), el filtro repetido aquí abajo devolvería el marcador a
    // cero y el panel diría "no se está grabando nada" con la cámara puesta.
    await obtenerDirecto();
    const consultas = sqlMock.mock.calls.map(([query]) => query);

    // Seis: la del evento y las cinco del `Promise.all` ([n-7] añadió «La
    // noche»; el pulso, la séptima, solo sale con la ventana abierta y esta
    // velada es de anoche).
    expect(consultas).toHaveLength(6);
    const total = consultas.reduce((n, q) => n + vecesElPredicado(q), 0);
    expect(total).toBe(1);
  });

  it("y lo que ese filtro tapa es el Road To UFC, nunca el Fight Night", () => {
    // El recuento solo vale si la lista de tapados es la que creemos: el 1094
    // del viernes, que se coló, fuera; el 1065 del sábado, al que empujó, dentro.
    expect(NUCLEO_TIER).toContain("'road_to_ufc'");
    expect(NUCLEO_TIER).not.toContain("'fight_night'");
    expect(NUCLEO_TIER).not.toContain("'numbered'");
    // 🪤 `not in`, jamás `in`. Invertirlo son tres letras, no rompe la consulta
    // —sigue devolviendo una fila, la contraria— y el recuento seguiría dando 1.
    expect(NUCLEO_TIER).toMatch(/^tier not in \(/i);
  });
});

describe("[n-7] obtenerDirecto · «La noche» y el pulso", () => {
  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) =>
      Promise.resolve(responder(query) as never),
    );
  });

  it("«La noche» deja fuera las canceladas con IS DISTINCT FROM y va en el orden de la noche", async () => {
    await obtenerDirecto();
    const noche = sqlMock.mock.calls.map(([q]) => q).find((q) => q.includes("AS resuelto"));
    expect(noche).toBeDefined();
    expect(noche).toMatch(/status IS DISTINCT FROM 'cancelled'/);
    expect(noche).not.toMatch(/!=\s*'cancelled'/);
    expect(noche).toMatch(/ORDER BY f\.bout_order DESC/);
  });

  it("con la ventana cerrada no se pide el pulso de la última hora", async () => {
    const d = await obtenerDirecto();
    const pulso = sqlMock.mock.calls.map(([q]) => q).filter((q) => q.includes("60 minutes"));
    expect(pulso).toHaveLength(0);
    expect(d.pulso).toBeNull();
  });

  it("la velada de anoche sale terminada, sin decisión pendiente", async () => {
    const d = await obtenerDirecto();
    expect(d.terminada).toBe(true);
    expect(d.decision).toBeNull();
  });
});

describe("[codex] obtenerDirecto · los sellados se cuentan combate a combate", () => {
  beforeEach(() => {
    sqlMock.mockReset();
  });

  it("RESULTADOS_SQL cuenta los combates con ganador O con método, sobre los no cancelados", async () => {
    sqlMock.mockImplementation((query: string) => Promise.resolve(responder(query) as never));
    await obtenerDirecto();
    const consulta = sqlMock.mock.calls.map(([q]) => q).find((q) => q.includes("AS metodo")) as string;
    expect(consulta).toMatch(/FILTER \(WHERE winner_id IS NOT NULL OR method IS NOT NULL\)::text\s+AS sellados/);
    expect(consulta).toContain("status IS DISTINCT FROM 'cancelled'");
  });

  it("uno con ganador sin método y otro NC con método sin ganador: 2 de 2, la velada está cerrada", async () => {
    // Con los dos contadores sueltos, max(1, 1) = 1 de 2 y no se cerraba.
    sqlMock.mockImplementation((query: string) => {
      if (query.includes("AS metodo")) {
        return Promise.resolve([{ total: "2", ganador: "1", metodo: "1", sellados: "2" }] as never);
      }
      return Promise.resolve(responder(query) as never);
    });
    const d = await obtenerDirecto();
    expect(d.resultados).toEqual({ total: 2, conGanador: 1, conMetodo: 1, sellados: 2 });
    expect(d.terminada).toBe(true);
    expect(d.nivel).toBe("grabada");
  });
});

describe("[b-ko-rojo] obtenerDirecto · tras un KO, «esperando el resultado» y no rojo", () => {
  // La 1105 (UFC Fight Night del 5-dic): primer combate a las 15:00Z y estelar
  // a las 18:00Z. El combate 6 (21792, Rebecki vs Brener, a 3 asaltos) acabó
  // por KO en el R2 y ESPN se quedó en «End R2» de 17:13:56Z a 17:17:29Z.
  const FIN_R2 = "2026-12-05T17:13:56.531Z";
  // [directo-fase] Codex review (R3, 4th pass): the fake base only hands out `ultima_muestra` if EN_CURSO_SQL
  // really asks for it (the latest sample of THAT fight, under that name). Before, the fake put it in the row
  // whatever the SQL said, so renaming the column left every test green and `sostenida` always false.
  const PIDE_ULTIMA_MUESTRA =
    /\(SELECT MAX\(s\.sampled_at\) FROM live_fight_stat_samples s\s+WHERE s\.fight_id = l\.fight_id\) AS ultima_muestra\b/;

  function velada1105(query: string): Record<string, unknown>[] {
    if (query.includes("FROM events")) {
      return [{
        id: 1105, name: "UFC Fight Night: Machado Garry vs. Amosov",
        early_prelims_time: "2026-12-05T15:00:00.000Z", prelims_time: null,
        start_time: "2026-12-05T18:00:00.000Z",
      }];
    }
    if (query.includes("AS resuelto")) {
      return [
        { id: 21255, bout_order: 10, scheduled_rounds: 3, resuelto: true, state: "post", status_name: "STATUS_FINAL",
          status_detail: "Final", period: 3, rojo: "Modestino Rodrigues", azul: "Matthieu Duclos", muestras: "41" },
        { id: 21792, bout_order: 9, scheduled_rounds: 3, resuelto: false, state: "in", status_name: "STATUS_END_OF_ROUND",
          status_detail: "End R2", period: 2, rojo: "Mateusz Rebecki", azul: "Elves Brener", muestras: "22" },
      ];
    }
    if (query.includes("AS desde_detalle")) {
      return [{
        fight_id: 21792, status_name: "STATUS_END_OF_ROUND", status_detail: "End R2", period: 2,
        display_clock: "0:59", state: "in", updated_at: new Date(Date.now() - 10_000), scheduled_rounds: 3,
        desde_detalle: new Date(FIN_R2), rojo: "Mateusz Rebecki", azul: "Elves Brener",
        ...(PIDE_ULTIMA_MUESTRA.test(query) ? { ultima_muestra: new Date(FIN_R2) } : {}),
      }];
    }
    if (query.includes("NOW() - INTERVAL '60 minutes'")) return [];
    if (query.includes("live_fight_stat_samples")) {
      return [{ muestras: "199", peleas: "6", ultima: new Date(FIN_R2), ritmo: "8" }];
    }
    if (query.includes("COUNT(*)::text AS n")) return [{ n: "6" }];
    if (query.includes("AS metodo")) return [{ total: "14", ganador: "5", metodo: "5", sellados: "5" }];
    throw new Error(`Consulta inesperada:\n${query}`);
  }

  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockImplementation((query: string) => Promise.resolve(velada1105(query) as never));
  });

  async function a(iso: string) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(iso));
    try {
      return await obtenerDirecto();
    } finally {
      vi.useRealTimers();
    }
  }

  it("a las 17:17:20Z (203 s en «End R2») dice «esperando el resultado», no SE ESTÁ PERDIENDO", async () => {
    const d = await a("2026-12-05T17:17:20Z");
    expect(d.nivel).toBe("decision");
    expect(d.decision).toMatchObject({ numero: 2, asalto: 2, asaltosProgramados: 3, espera: "resultado", esperaSegundos: 203 });
    expect(d.parte.join(" ")).toContain("el resultado");
    // «La noche» lo cuenta igual: el combate está esperando, no rodando.
    expect(d.noche.find((c) => c.fightId === 21792)?.estado).toBe("wait");
  });

  it("[b-ko-rojo rev] un «End R» intermedio no dice que ESPN diera el combate por acabado; STATUS_END_OF_FIGHT, sí", async () => {
    // [e-umbral] 17:16:30Z (154 s) and not 17:15:11Z (75 s): up to 140 s it is the break now
    const d = await a("2026-12-05T17:16:30Z");
    expect(d.decision).toMatchObject({ espera: "resultado", finDelCombate: false });
    expect(d.parte.join(" ")).toMatch(/o el descanso se alarga/i);

    sqlMock.mockImplementation((query: string) => {
      const filas = velada1105(query);
      return Promise.resolve((query.includes("AS desde_detalle")
        ? filas.map((f) => ({ ...f, status_name: "STATUS_END_OF_FIGHT", status_detail: "Final" }))
        : filas) as never);
    });
    const fin = await a("2026-12-05T17:14:10Z");
    expect(fin.decision).toMatchObject({ espera: "resultado", finDelCombate: true });
    expect(fin.parte.join(" ")).toContain("ESPN ya da el combate por acabado: el resultado suele llegar");
  });

  // [directo-fase] Codex review (R3): this «End R2» has «0:59» on the clock (the KO), so it is no break
  // any more (a break only with the clock run out or «-», as the despacho). It said «descanso, grabando»
  // at 100 s, then «atencion»; changed again on purpose (R3, 2nd pass): the live row was touched 10 s
  // ago, so the writer is alive and the silence is the dedup of a frozen ESPN (the KO), no amber.
  // R2 (3rd pass): the hold counts up to that last pass, 89 s at 17:15:36Z; moved to 17:15:50Z (103 s held).
  it("e-umbral: a los 113 s del «End R2 · 0:59» (17:15:50Z) con la fila viva fresca: ni descanso ni ámbar, sin espera", async () => {
    const d = await a("2026-12-05T17:15:50Z");
    expect(d.nivel).toBe("grabando");
    expect(d.decision).toBeNull();
    expect(d.parte.join(" ")).not.toMatch(/descanso/i);
    expect(d.parte.join(" ")).toMatch(/0:59/);
    expect(d.noche.find((c) => c.fightId === 21792)?.estado).toBe("live");
  });

  it("directo-fase: el mismo «End R2 · 0:59» a los 100 s con la fila viva también callada (100 s): ámbar", async () => {
    sqlMock.mockImplementation((query: string) => {
      const filas = velada1105(query);
      return Promise.resolve((query.includes("AS desde_detalle")
        ? filas.map((f) => ({ ...f, updated_at: new Date(Date.now() - 100_000) }))
        : filas) as never);
    });
    const d = await a("2026-12-05T17:15:36Z");
    expect(d.nivel).toBe("atencion");
    expect(d.decision).toBeNull();
  });

  it("directo-fase: el mismo «End R2» con el reloj agotado («-», la campana) a los 100 s sí es el descanso: grabando", async () => {
    sqlMock.mockImplementation((query: string) => {
      const filas = velada1105(query);
      return Promise.resolve((query.includes("AS desde_detalle")
        ? filas.map((f) => ({ ...f, display_clock: "-" }))
        : filas) as never);
    });
    const d = await a("2026-12-05T17:15:36Z");
    expect(d.nivel).toBe("grabando");
    expect(d.decision).toBeNull();
    expect(d.parte.join(" ")).toMatch(/descanso/i);
  });

  // [directo-fase] Codex review (R3, 3rd pass), rules R2/R3: 12872's false «End R2» (the round went on:
  // 4:34 → 3:33 → 3:02). Samples keep coming in because the clock changes, the live row is fresh: it is
  // no stoppage, and the panel must not announce a possible KO while they are still fighting.
  function falsoEnd12872(ultimaMuestraS: number, reloj: string) {
    const ultima = new Date(Date.parse(FIN_R2) + ultimaMuestraS * 1000);
    sqlMock.mockImplementation((query: string) => {
      const filas = velada1105(query);
      if (query.includes("AS desde_detalle")) {
        return Promise.resolve(filas.map((f) => ({
          ...f, display_clock: reloj, updated_at: new Date(Date.now() - 5_000), ultima_muestra: ultima,
        })) as never);
      }
      if (query.includes("live_fight_stat_samples") && query.includes("AS ritmo")) {
        return Promise.resolve([{ muestras: "201", peleas: "6", ultima, ritmo: "10" }] as never);
      }
      return Promise.resolve(filas as never);
    });
  }

  it("directo-fase R3: 12872 (End R2, 4:34 → 3:33 → 3:02, fila fresca) a los 100 s no anuncia un KO: está grabando", async () => {
    falsoEnd12872(92, "3:02"); // samples at +0 s (4:34), +61 s (3:33), +92 s (3:02)
    const d = await a("2026-12-05T17:15:36.531Z");
    expect(d.nivel).toBe("grabando");
    expect(d.decision).toBeNull();
    expect(d.parte.join(" ")).not.toMatch(/KO|paró/);
    expect(d.parte.join(" ")).toMatch(/^Grabando/);
  });

  // [directo-fase] R4: past 140 s, «esperando el resultado» only with the clock run out (R1) or a held stop (R2).
  it("directo-fase R4: 12872 a los 150 s (reloj 2:32, muestras entrando) no es «esperando el resultado»", async () => {
    falsoEnd12872(122, "2:32");
    const d = await a("2026-12-05T17:16:26.531Z");
    expect(d.decision).toBeNull();
    expect(d.nivel).toBe("grabando");
    expect(d.parte.join(" ")).not.toMatch(/resultado|KO/);
    expect(d.noche.find((c) => c.fightId === 21792)?.estado).toBe("live");
  });

  it("directo-fase R4: pasados 140 s con tiempo en el reloj, se espera el resultado solo si la parada es sostenida", async () => {
    // The real KO («0:59», no sample since the «End», fresh row): 154 s, held 144 s → the result.
    expect((await a("2026-12-05T17:16:30Z")).decision).toMatchObject({ espera: "resultado" });
    // The same stop with the writer quiet (row 100 s old): no held stop, no wait.
    sqlMock.mockImplementation((query: string) => {
      const filas = velada1105(query);
      return Promise.resolve((query.includes("AS desde_detalle")
        ? filas.map((f) => ({ ...f, updated_at: new Date(Date.now() - 100_000) }))
        : filas) as never);
    });
    expect((await a("2026-12-05T17:16:30Z")).decision).toBeNull();
    // Clock run out («-», the bell) past 140 s: the result, as before.
    sqlMock.mockImplementation((query: string) => {
      const filas = velada1105(query);
      return Promise.resolve((query.includes("AS desde_detalle")
        ? filas.map((f) => ({ ...f, display_clock: "-", updated_at: new Date(Date.now() - 100_000) }))
        : filas) as never);
    });
    expect((await a("2026-12-05T17:16:30Z")).decision).toMatchObject({ espera: "resultado" });
  });

  it("directo-fase R2: una parada de verdad (sin muestras desde el «End R2 · 0:59») se mide hasta la última pasada: a 89 s, ámbar; a 103 s, parada sin ámbar", async () => {
    // Last pass 10 s ago: at 17:15:36Z the hold is proven for 89 s only (< 90 s).
    expect((await a("2026-12-05T17:15:36Z")).nivel).toBe("atencion");
    const d = await a("2026-12-05T17:15:50Z");
    expect(d.nivel).toBe("grabando");
    expect(d.parte.join(" ")).toMatch(/0:59/);
  });

  it("directo-fase R2: EN_CURSO_SQL pide la última muestra del combate como `ultima_muestra` (la lee paradaSostenida)", async () => {
    await a("2026-12-05T17:15:50Z");
    const enCurso = sqlMock.mock.calls.map(([q]) => String(q)).filter((q) => q.includes("AS desde_detalle"));
    expect(enCurso).toHaveLength(1);
    expect(enCurso[0]).toMatch(PIDE_ULTIMA_MUESTRA);
  });

  it("en el minuto de descanso normal (40 s) es un asalto más: grabando, sin espera", async () => {
    const d = await a("2026-12-05T17:14:36Z");
    expect(d.nivel).toBe("grabando");
    expect(d.decision).toBeNull();
    expect(d.noche.find((c) => c.fightId === 21792)?.estado).toBe("live");
  });

  it("pasados los 5 min del techo, el rojo vuelve: es un hueco de verdad", async () => {
    const d = await a("2026-12-05T17:19:30Z");
    expect(d.decision).toBeNull();
    expect(d.nivel).toBe("perdiendose");
  });
});
