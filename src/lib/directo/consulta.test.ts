import { describe, expect, it } from "vitest";

import {
  cartelSellado, construirPulso, decidir, duracion, enDescanso, enParadaConReloj, estadoCombate, esFinDelUltimoAsalto,
  paradaSostenida, queSeEspera,
  UMBRALES,
} from "@/lib/directo/consulta";
import { escenaA, escenaB } from "@/app/directo/__fixtures__/escenas-1105";

// POR QUÉ ESTE FICHERO EXISTE: las ramas de `decidir` sólo se ejercitan unas
// horas a la semana, la noche de una velada. Son exactamente las que nadie
// prueba nunca y las que tienen que funcionar cuando importa.
//
// El caso que las motiva está medido: el 8-ago-2026 ESPN empezó a devolver 403
// y el bucle habría corrido 235 minutos escribiendo CERO, con la franja roja de
// la portada encendida todo el rato porque se enciende por reloj. El estado
// "ventana abierta + cero muestras" tiene que gritar, y el gemelo de terminal
// tenía un bug justo ahí: su ventana no tenía fin, así que una velada PASADA
// también gritaba. Los dos casos van abajo.
//
// 🪤 Y LO QUE ESTA TANDA DE TESTS NO CUBRÍA, y costó ~202 min de rojo falso en
// la velada del 1087: entre combates NO hay asalto rodando, así que el contador
// se para **por diseño**. Los tests de abajo pasaban `ritmo: 0` sin decir si
// había alguien peleando, y con eso fijaban justo el comportamiento roto. Ahora
// cada caso declara `asaltoRodando`, que es la pregunta que lo decide todo.

const base = {
  ventanaAbierta: false,
  yaTermino: false,
  muestras: 0,
  ritmo: 0,
  silencioSegundos: null,
};

describe("decidir · antes de la velada", () => {
  it("no alarma cuando aún no ha empezado", () => {
    expect(decidir(base).nivel).toBe("esperando");
  });

  it("tampoco alarma con la ventana cerrada aunque no haya nada escrito", () => {
    // Es el estado normal durante toda la semana. Si esto gritara, el panel
    // gritaría siempre y dejaría de mirarse.
    expect(decidir({ ...base, muestras: 0, ritmo: 0 }).nivel).toBe("esperando");
  });
});

describe("decidir · con un asalto rodando", () => {
  // Aquí SÍ tiene que entrar dato: hay dos personas peleando y el escritor
  // graba una muestra cada ~24 s. Un contador parado es una avería de verdad.
  const peleando = { ...base, ventanaAbierta: true, asaltoRodando: true };

  it("GRITA si no se ha escrito ni una muestra", () => {
    const r = decidir(peleando);
    expect(r.nivel).toBe("perdiendose");
    expect(r.parte.join(" ")).toContain("ni una muestra");
  });

  it("y avisa de que la franja roja no sirve de prueba", () => {
    // La confusión que costó el susto del 8-ago: mirar la portada y ver rojo.
    expect(decidir(peleando).parte.join(" ")).toContain("por reloj");
  });

  it("GRITA si hay muestras viejas pero el ritmo es cero", () => {
    // "Grabó un rato y se paró" es un fallo que un contador total NO ve: 200
    // muestras parecen muchas hasta que te fijas en que no crecen.
    const r = decidir({ ...peleando, muestras: 200, ritmo: 0, silencioSegundos: 400 });
    expect(r.nivel).toBe("perdiendose");
    expect(r.parte.join(" ")).toContain("ritmo es CERO");
  });

  it("se extraña si lleva más de un minuto sin escribir", () => {
    const r = decidir({ ...peleando, muestras: 120, ritmo: 3, silencioSegundos: 90 });
    expect(r.nivel).toBe("atencion");
  });

  it("da por muerto el corazón pasados 3 minutos", () => {
    const r = decidir({ ...peleando, muestras: 120, ritmo: 1, silencioSegundos: 400 });
    expect(r.nivel).toBe("perdiendose");
  });

  it("dice que todo va bien cuando el ritmo es sano", () => {
    const r = decidir({ ...peleando, muestras: 120, ritmo: 15, silencioSegundos: 12 });
    expect(r.nivel).toBe("grabando");
    expect(r.parte.join(" ")).toContain("nada que hacer");
  });
});

describe("decidir · entre combates (G5) — el rojo falso que costó 168 min", () => {
  // MEDIDO EN EL 1087, la noche del 8-ago. Con 12 combates hay 11 huecos entre
  // ellos, de ~10 min cada uno, y el sondeo de ritmo mira 5 min: el contador
  // llega a cero **estando todo bien**. El panel escribía "SE ESTÁ PERDIENDO"
  // con el parte "un total que no crece es un total muerto" mientras tres
  // líneas más abajo, en la misma pantalla, ponía "Walkouts · as. 0".
  //
  // 🪤 Y el arreglo que parecía obvio NO servía: filtrar por `period == 0`.
  // Los 11 huecos arrancan TODOS tras una muestra con `state='post'` y
  // `period` 1, 2 o 3 — la del combate que acaba de terminar, que sigue siendo
  // la fila más reciente porque el siguiente aún está en 'pre' y no escribe.
  // Ninguno pasa por `period == 0`. Por eso el criterio es "asalto rodando" y
  // no "period cero".
  const entreCombates = {
    ...base,
    ventanaAbierta: true,
    asaltoRodando: false,
    muestras: 58,
    ritmo: 0,
  };

  it("NO grita cuando nadie está peleando y el contador se para", () => {
    const r = decidir({ ...entreCombates, silencioVivasSegundos: 600 });
    expect(r.nivel).toBe("pausa");
    expect(r.parte.join(" ")).toContain("Entre combates");
  });

  it("el hueco real del 1087: 'post' del combate anterior, no 'period 0'", () => {
    // Reproduce la forma exacta del dato: la fila viva más reciente es la del
    // combate terminado, con su asalto real. `period == 0` no la habría cazado.
    const r = decidir({ ...entreCombates, silencioSegundos: 600, silencioVivasSegundos: 420 });
    expect(r.nivel).not.toBe("perdiendose");
  });

  it("un hueco de 10 minutos sigue siendo normal", () => {
    expect(decidir({ ...entreCombates, silencioVivasSegundos: 10 * 60 }).nivel).toBe("pausa");
  });

  it("pero pasada la pausa máxima SÍ grita: el punto ciego se cierra", () => {
    // Si se callara sin límite, un bucle muerto durante los paseíllos dejaría
    // el panel en verde el resto de la noche. Es el riesgo real de silenciar.
    const r = decidir({ ...entreCombates, silencioVivasSegundos: UMBRALES.PAUSA_ESPERADA_MAX_S + 1 });
    expect(r.nivel).toBe("perdiendose");
    expect(r.parte.join(" ")).toContain("sin tocar nada");
  });

  it("usa el pulso de las filas vivas, no el de las muestras", () => {
    // Entre combates las muestras están paradas A PROPÓSITO (el escritor sólo
    // graba con `period >= 1`), pero el bucle sigue tocando la fila viva
    // mientras ESPN dé 'in'. Mirar el contador equivocado es todo el bug.
    const r = decidir({
      ...entreCombates,
      silencioSegundos: 60 * 60,   // muestras: una hora paradas
      silencioVivasSegundos: 30,   // pulso: el bucle acaba de escribir
    });
    expect(r.nivel).toBe("pausa");
  });
});

describe("decidir · el minuto cero (G4) — el rojo falso del arranque", () => {
  // MEDIDO: la ventana se abre 20 min antes del primer combate y ESPN tardó
  // 14 min en pasar de `Pre-fight` (21:06Z) a `Walkouts` (21:10Z) y a `R1`
  // (21:14Z), con la primera muestra 24 s después. Todo ese rato el panel decía
  // "SE ESTÁ PERDIENDO" con 0 muestras: el número era cierto y el veredicto
  // prematuro. ~34 min de rojo por velada.
  //
  // 🪤 Aquí `period` no vale 0: vale **null**. No hay ni una fila viva todavía.
  const arranque = { ...base, ventanaAbierta: true, asaltoRodando: false, muestras: 0 };

  it("espera en paz mientras faltan minutos para el primer combate", () => {
    expect(decidir({ ...arranque, faltanSegundos: 900 }).nivel).toBe("esperando");
  });

  it("y sigue esperando durante las presentaciones", () => {
    // Ya empezó por reloj (faltan -5 min) pero ESPN aún no ha llegado a R1.
    const r = decidir({ ...arranque, faltanSegundos: -5 * 60 });
    expect(r.nivel).toBe("esperando");
    expect(r.parte.join(" ")).toContain("presentaciones");
  });

  it("PERO pasada la gracia, cero muestras vuelve a ser una avería", () => {
    // Es el caso del 403 del 8-ago: si a los 20 min de empezar no hay ni una
    // muestra, no son los paseíllos. Silenciar esto sería borrar la alarma que
    // justifica el panel entero.
    const r = decidir({ ...arranque, faltanSegundos: -(UMBRALES.GRACIA_ARRANQUE_S + 60) });
    expect(r.nivel).toBe("perdiendose");
    expect(r.parte.join(" ")).toContain("ni una muestra");
  });

  it("la gracia es la medida, no una elegida a ojo", () => {
    expect(UMBRALES.GRACIA_ARRANQUE_S).toBe(15 * 60);
    expect(UMBRALES.PAUSA_ESPERADA_MAX_S).toBe(25 * 60);
  });
});

describe("decidir · velada terminada", () => {
  // EL BUG QUE ESTO FIJA, y es real: el gemelo de terminal tenía una ventana con
  // principio y sin fin, así que CUALQUIER velada pasada daba "el corazón se ha
  // parado". El domingo por la mañana habría gritado por el 1062, que salió
  // perfecto. Una alarma que salta siempre enseña a no mirar las alarmas.
  const term = { ...base, yaTermino: true };

  it("una velada buena NO alarma, aunque lleve horas sin escribir", () => {
    const r = decidir({ ...term, muestras: 345, ritmo: 0, silencioSegundos: 1_200_000 });
    expect(r.nivel).toBe("grabada");
    expect(r.parte.join(" ")).toContain("Salió bien");
  });

  it("y NO dice 'grabando' en presente: la velada ya terminó", () => {
    // 🪤 EL FALLO QUE ESTO FIJA, cazado por el dueño mirando la web en
    // producción: la palabra grande ponía GRABANDO —con el subtítulo «Está
    // entrando dato»— TRECE HORAS después de acabar la velada, mientras el
    // parte de debajo decía «Velada terminada y grabada». El panel se
    // desmentía a sí mismo en la misma pantalla.
    //
    // La palabra grande es lo único que se lee de lejos: tiene que ser cierta
    // LEÍDA SOLA. Por eso hay tres verdes distintos y no uno.
    const r = decidir({ ...term, muestras: 345, ritmo: 0, silencioSegundos: 1_200_000 });
    expect(r.nivel).not.toBe("grabando");
  });

  it("una velada a medias avisa sin dramatizar", () => {
    expect(decidir({ ...term, muestras: 120 }).nivel).toBe("atencion");
  });

  it("una velada perdida sí se marca como perdida", () => {
    // El 1063 real: 14 muestras.
    const r = decidir({ ...term, muestras: 14 });
    expect(r.nivel).toBe("perdiendose");
    expect(r.parte.join(" ")).toContain("PERDIDA");
  });

  it("los umbrales son los medidos, no otros", () => {
    // Si alguien los toca, que sea a propósito: son el 1062 (345, patrón bueno)
    // y el 1063 (14, perdida).
    expect(UMBRALES.MUESTRAS_EXITO).toBe(250);
    expect(UMBRALES.MUESTRAS_PERDIDA).toBe(50);
  });

  it("justo en el umbral de perdida cuenta como a medias, no como perdida", () => {
    // Off-by-one real: el gemelo de terminal daba "perdida" con exactamente 50
    // porque comparaba con `>` en vez de `>=`.
    expect(decidir({ ...term, muestras: UMBRALES.MUESTRAS_PERDIDA }).nivel).toBe("atencion");
  });

  it("justo en el umbral de éxito cuenta como éxito", () => {
    expect(decidir({ ...term, muestras: UMBRALES.MUESTRAS_EXITO }).nivel).toBe("grabada");
  });
});

describe("decidir · el cartel completo cierra la velada, aunque el reloj no", () => {
  // La ventana sigue abierta 6 h después del estelar, pero una velada acaba
  // mucho antes. Sin esto, una noche perfecta seguía en rojo las horas que
  // quedaban de ventana — el mismo rojo falso, por la puerta de atrás.
  // Es el principio de este panel aplicado también al final: medir por DATO.
  const acabada = {
    ...base,
    ventanaAbierta: true,
    asaltoRodando: false,
    muestras: 288,
    ritmo: 0,
    combatesTotales: 12,
    combatesResueltos: 12,
  };

  it("con los 12 combates resueltos, la velada está terminada y grabada", () => {
    const r = decidir(acabada);
    expect(r.nivel).toBe("grabada");
    expect(r.parte.join(" ")).toContain("Salió bien");
  });

  it("pero con uno sin resolver todavía NO la da por cerrada", () => {
    const r = decidir({ ...acabada, combatesResueltos: 11, silencioVivasSegundos: 120 });
    expect(r.parte.join(" ")).not.toContain("Salió bien");
  });

  it("un cartel vacío no cuenta como completo", () => {
    // Guardarraíl contra el 0 >= 0: sin combates no hay nada que dar por hecho.
    const r = decidir({ ...acabada, combatesTotales: 0, combatesResueltos: 0, silencioVivasSegundos: 120 });
    expect(r.parte.join(" ")).not.toContain("Salió bien");
  });

  it("con 14 filas y 2 canceladas se quedaba EN PAUSA para siempre", () => {
    // Los números REALES del 1064 (UFC 330) con la consulta sin filtrar: 14
    // filas, de las que 12894 y 13314 están canceladas, y 12 resueltas. La
    // fracción no llega nunca, porque a una pelea cancelada no le puede salir un
    // ganador. El panel se quedaba en pausa hasta que cerraba la ventana por
    // reloj: seis horas diciendo EN PAUSA de una velada que había terminado.
    const sinFiltrar = decidir({ ...acabada, combatesTotales: 14, combatesResueltos: 12 });
    expect(sinFiltrar.nivel).toBe("pausa");

    // Y con el filtro puesto, la MISMA velada cierra.
    const filtrando = decidir({ ...acabada, combatesTotales: 12, combatesResueltos: 12 });
    expect(filtrando.nivel).toBe("grabada");
  });
});

describe("cartelSellado · la regla, una sola vez", () => {
  // Vive suelta y exportada porque la página pinta el TONO de «Combates
  // sellados» con ella. Antes eran tres copias —`Math.max` aquí, `===` del
  // ganador en la página, `==` del ganador en el despacho de terminal— y sólo
  // se corregía una: la fila podía quedarse en gris mientras el veredicto de
  // arriba, en la misma pantalla, daba la velada por cerrada.
  //
  // [codex 7-dic] Y ya no recibe «con ganador» y «con método» por separado:
  // se tomaba el MAYOR de los dos, y eso no cuenta combates. Con un combate
  // con ganador y sin método todavía (el método tarda horas: 1087, ganador a
  // las 02:39 y método a las 05:50) y OTRO que es un no-contest (método y sin
  // ganador), los dos están resueltos, pero max(1, 1) = 1 de 2: la velada no
  // se cerraba nunca por dato. Ahora llega el recuento combate a combate
  // (`winner_id IS NOT NULL OR method IS NOT NULL`, RESULTADOS_SQL).

  it("con todo resuelto, sellado", () => {
    expect(cartelSellado(12, 12)).toBe(true);
  });

  it("con uno pendiente, no", () => {
    expect(cartelSellado(12, 11)).toBe(false);
  });

  it("[codex] uno con ganador sin método y otro NC con método sin ganador: 2 de 2, sellado", () => {
    // Lo que contaba antes la regla con los dos contadores sueltos: 1 de 2.
    expect(cartelSellado(2, 2)).toBe(true);
  });

  it("un cartel vacío NO está sellado: el guardarraíl del 0 >= 0", () => {
    // Sin el `total > 0` una velada sin cartel cargado saldría en verde
    // diciendo que está entera. No está completa: está vacía.
    expect(cartelSellado(0, 0)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// [n-7] ESPERANDO LA DECISIÓN. El fallo de fondo de la velada 1105 (5-dic-2026),
// medido en `live_fight_stat_samples`: combate 3 (fight 21254, Andrusca vs
// Osmanli, a 3 asaltos). El R3 acabó a las 16:05:13Z y ESPN no dio el «Final»
// hasta las 16:17:46Z. Toda la espera ESPN deja `state='in'` con «End R3», así
// que `asaltoRodando` era verdadero y el panel exigía una muestra cada 20 s:
// de 16:08:13Z (180 s) a 16:17:21Z (la siguiente muestra) decía SE ESTÁ
// PERDIENDO. Las muestras reales, tal cual salen de la base:
const MUESTRAS_1105_C3 = [
  { fight_id: 21254, sampled_at: "2026-12-05T16:04:24.842Z", state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R3, 0:47", period: 3 },
  { fight_id: 21254, sampled_at: "2026-12-05T16:04:49.583Z", state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R3, 0:15", period: 3 },
  { fight_id: 21254, sampled_at: "2026-12-05T16:05:13.568Z", state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R3", period: 3 },
  { fight_id: 21254, sampled_at: "2026-12-05T16:17:21.957Z", state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R3", period: 3 },
  { fight_id: 21254, sampled_at: "2026-12-05T16:17:46.805Z", state: "post", status_name: "STATUS_FINAL", status_detail: "Final", period: 3 },
];
const FIN_R3 = Date.parse("2026-12-05T16:05:13.568Z");

/** Lo que vería `decidir()` a la hora `t` (ms) durante la espera del combate 3. */
function esperaDel1105(t: number, conLaReglaNueva = true) {
  const silencio = Math.floor((t - FIN_R3) / 1000);
  return decidir({
    ventanaAbierta: true,
    yaTermino: false,
    muestras: 124,
    // Muestras en los 5 min anteriores: solo la de las 16:05:13 mientras quepa.
    ritmo: t - FIN_R3 <= 5 * 60_000 ? 1 : 0,
    silencioSegundos: silencio,
    faltanSegundos: Math.round((Date.parse("2026-12-05T15:00:00Z") - t) / 1000),
    asaltoRodando: true,
    silencioVivasSegundos: silencio,
    combatesTotales: 14,
    combatesResueltos: 2,
    decision: conLaReglaNueva
      ? { esperaSegundos: silencio, etiqueta: "Combate 3 · Andrusca vs Osmanli", asalto: 3, asaltosProgramados: 3 }
      : null,
  });
}

describe("[n-7] decidir · esperando la decisión (1105, combate 3)", () => {
  it("a las 16:10:00Z (17:10 en España) NO dice SE ESTÁ PERDIENDO: espera la decisión", () => {
    const r = esperaDel1105(Date.parse("2026-12-05T16:10:00Z"));
    expect(r.nivel).toBe("decision");
    expect(r.parte[0]).toBe("Combate 3 · Andrusca vs Osmanli: fin del R3 de 3 hace 4 min 46 s.");
    expect(r.parte.join(" ")).toContain("no hay nada que hacer");
  });

  it("sin la regla nueva, el mismo instante era el rojo falso que se vio en directo", () => {
    // La reconstrucción del fallo: 286 s sin escribir con «asalto rodando».
    expect(esperaDel1105(Date.parse("2026-12-05T16:10:00Z"), false).nivel).toBe("perdiendose");
  });

  it("ni un solo rojo en toda la espera real, de 16:05:13Z a 16:17:21Z, mirando cada 15 s", () => {
    const niveles = new Set<string>();
    for (let t = FIN_R3; t < Date.parse("2026-12-05T16:17:21.957Z"); t += 15_000) {
      niveles.add(esperaDel1105(t).nivel);
    }
    expect([...niveles]).toEqual(["decision"]);
  });

  it("pasados 15 min sin resultado, se pone en ámbar y manda mirar ESPN", () => {
    const r = esperaDel1105(FIN_R3 + (UMBRALES.ESPERA_DECISION_MAX_S + 1) * 1000);
    expect(r.nivel).toBe("atencion");
    expect(r.parte.join(" ")).toContain("ESPN");
  });

  it("y pasada la pausa máxima (25 min) sin que el bucle toque nada, sí grita", () => {
    const r = esperaDel1105(FIN_R3 + (UMBRALES.PAUSA_ESPERADA_MAX_S + 1) * 1000);
    expect(r.nivel).toBe("perdiendose");
  });

  it("sin una sola muestra en toda la velada no hay decisión que esperar: sigue gritando", () => {
    const r = decidir({
      ventanaAbierta: true, yaTermino: false, muestras: 0, ritmo: 0, silencioSegundos: null,
      asaltoRodando: true,
      decision: { esperaSegundos: 30, etiqueta: "Combate 1", asalto: 3, asaltosProgramados: 3 },
    });
    expect(r.nivel).toBe("perdiendose");
  });

  it("los umbrales son los de despacho.md: ámbar a los 15 min", () => {
    expect(UMBRALES.ESPERA_DECISION_MAX_S).toBe(15 * 60);
  });
});

describe("[n-7] esFinDelUltimoAsalto · cuándo se espera la decisión", () => {
  const fila = (i: number) => ({ ...MUESTRAS_1105_C3[i], asaltosProgramados: 3 });

  it("«End R3» de un combate a 3 asaltos: sí", () => {
    expect(esFinDelUltimoAsalto(fila(2))).toBe(true);
    expect(esFinDelUltimoAsalto(fila(3))).toBe(true);
  });

  it("con el R3 rodando o con el «Final» ya dado: no", () => {
    expect(esFinDelUltimoAsalto(fila(1))).toBe(false);
    expect(esFinDelUltimoAsalto(fila(4))).toBe(false);
  });

  it("el descanso entre asaltos («End R2» de 3) NO es esperar la decisión", () => {
    expect(esFinDelUltimoAsalto({
      state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R2", period: 2, asaltosProgramados: 3,
    })).toBe(false);
  });

  it("un estelar a 5: el «End R3» es descanso, el «End R5» es la decisión", () => {
    const fin = (n: number) => ({
      state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: `End R${n}`, period: n, asaltosProgramados: 5,
    });
    expect(esFinDelUltimoAsalto(fin(3))).toBe(false);
    expect(esFinDelUltimoAsalto(fin(5))).toBe(true);
  });

  it("sin saber a cuántos asaltos es, no se inventa: no", () => {
    expect(esFinDelUltimoAsalto({ ...fila(2), asaltosProgramados: null })).toBe(false);
  });
});

describe("[n-7] estadoCombate · los cuadros de «La noche»", () => {
  it("terminado si ya tiene resultado o ESPN dio el Final", () => {
    expect(estadoCombate({ resuelto: true, state: null, status_name: null, status_detail: null, period: null, asaltosProgramados: 3 })).toBe("fin");
    expect(estadoCombate({ resuelto: false, state: "post", status_name: "STATUS_FINAL", status_detail: "Final", period: 3, asaltosProgramados: 3 })).toBe("fin");
  });

  it("esperando la decisión con «End R3» de 3", () => {
    expect(estadoCombate({ resuelto: false, state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R3", period: 3, asaltosProgramados: 3 })).toBe("wait");
  });

  it("asalto rodando con state 'in' y period ≥ 1 (el descanso entre asaltos también)", () => {
    expect(estadoCombate({ resuelto: false, state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R2, 3:01", period: 2, asaltosProgramados: 3 })).toBe("live");
    expect(estadoCombate({ resuelto: false, state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R1", period: 1, asaltosProgramados: 3 })).toBe("live");
  });

  it("por pelear si no hay fila viva o está en los paseíllos", () => {
    expect(estadoCombate({ resuelto: false, state: null, status_name: null, status_detail: null, period: null, asaltosProgramados: 3 })).toBe("pend");
    expect(estadoCombate({ resuelto: false, state: "in", status_name: "STATUS_IN_PROGRESS", status_detail: "Walkouts", period: 0, asaltosProgramados: 3 })).toBe("pend");
  });
});

describe("[n-7] construirPulso · una barra por minuto de la última hora", () => {
  const numeroDe = new Map([[21254, 3], [21251, 4]]);
  const programados = new Map([[21254, 3], [21251, 3]]);

  it("a las 16:10:00Z el hueco final se rotula «esperando la decisión»", () => {
    const p = construirPulso(MUESTRAS_1105_C3.slice(0, 3), Date.parse("2026-12-05T16:10:00Z"), numeroDe, programados);
    expect(p.barras).toHaveLength(60);
    // 16:04:24 y 16:04:49 caen en el minuto 54 (16:04-16:05) y 16:05:13 en el 55.
    expect(p.barras[54]).toBe(2);
    expect(p.barras[55]).toBe(1);
    expect(p.barras.slice(56)).toEqual([0, 0, 0, 0]);
    expect(p.zonas).toContainEqual({ desde: 56, hasta: 60, tipo: "decision" });
    // Antes de las muestras no se sabe qué pasó: ese hueco no se rotula.
    expect(p.zonas.every((z) => z.desde > 0)).toBe(true);
    expect(p.desdeUtc).toBe("2026-12-05T15:10:00.000Z");
  });

  it("el hueco tras el «Final» es «entre combates», y el combate que empieza dentro de la hora lleva su marca", () => {
    const tarde = [
      ...MUESTRAS_1105_C3,
      { fight_id: 21251, sampled_at: "2026-12-05T16:23:02.000Z", state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R1, 4:40", period: 1 },
    ];
    const p = construirPulso(tarde, Date.parse("2026-12-05T16:24:00Z"), numeroDe, programados);
    const tipos = p.zonas.map((z) => z.tipo);
    expect(tipos).toEqual(["decision", "entre"]);
    // Solo C4: aquí el combate 3 entra ya en «R3, 0:47», no empieza dentro de
    // la hora (antes salía «C3» en su primera muestra: la marca mentía).
    expect(p.marcas).toEqual([{ min: 59, etiqueta: "C4" }]);
  });

  it("un hueco a mitad de asalto no se disfraza de pausa: «sin muestras»", () => {
    const p = construirPulso(MUESTRAS_1105_C3.slice(0, 2), Date.parse("2026-12-05T16:10:00Z"), numeroDe, programados);
    expect(p.zonas.at(-1)?.tipo).toBe("sin-muestras");
  });

  it("tras un «End R» que no es el último (un KO al final del R2) es «esperando el resultado», no «sin muestras»", () => {
    // Real, combate 6 de la 1105 (fight 21792, Rebecki vs Brener, KO en el R2):
    // «End R2» a las 17:13:56Z y «Final» a las 17:17:29Z. Durante esa espera
    // ESPN no tenía nada nuevo que dar: no es un bucle caído.
    const s = [
      { fight_id: 21792, sampled_at: "2026-12-05T17:13:29.437Z", state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R2, 1:25", period: 2 },
      { fight_id: 21792, sampled_at: "2026-12-05T17:13:56.531Z", state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R2", period: 2 },
      { fight_id: 21792, sampled_at: "2026-12-05T17:17:29.616Z", state: "post", status_name: "STATUS_FINAL", status_detail: "Final", period: 2 },
    ];
    const p = construirPulso(s, Date.parse("2026-12-05T17:18:00Z"), new Map([[21792, 6]]), new Map([[21792, 3]]));
    expect(p.zonas).toEqual([{ desde: 56, hasta: 59, tipo: "resultado" }]);
  });

  it("tras un «End R» intermedio, lo que pasa de la espera más larga medida (5 min) es «sin muestras»", () => {
    // Codex 7-dic: «End R1» de un combate a 3 y el grabador se cae en el
    // descanso. Antes, los 18 min del hueco eran «esperando el resultado». En
    // toda la base (7-dic, 253 combates), de un «End R» intermedio al siguiente
    // estado nunca pasaron más de 250 s: un KO no espera 18 min su «Final».
    const s = [
      { fight_id: 21792, sampled_at: "2026-12-05T17:00:30.000Z", state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R1, 0:27", period: 1 },
      { fight_id: 21792, sampled_at: "2026-12-05T17:01:03.000Z", state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R1", period: 1 },
    ];
    const p = construirPulso(s, Date.parse("2026-12-05T17:20:00Z"), new Map([[21792, 6]]), new Map([[21792, 3]]));
    // 17:01:03 cae en el minuto 41; el hueco va del 42 al 60
    expect(p.zonas).toEqual([
      { desde: 42, hasta: 47, tipo: "resultado" },
      { desde: 47, hasta: 60, tipo: "sin-muestras" },
    ]);
  });

  it("un minuto vacío suelto (el descanso entre asaltos) no es un hueco", () => {
    const s = [
      { ...MUESTRAS_1105_C3[0], sampled_at: "2026-12-05T16:07:10.000Z" },
      { ...MUESTRAS_1105_C3[0], sampled_at: "2026-12-05T16:09:10.000Z" },
    ];
    const p = construirPulso(s, Date.parse("2026-12-05T16:10:00Z"), numeroDe, programados);
    expect(p.zonas.filter((z) => z.desde > 57)).toEqual([]);
  });
});

describe("[n-7] duracion · truncada, como decidir() y el despacho", () => {
  it("286 s son 4 min 46 s, y 316 s son 5 min 16 s", () => {
    expect(duracion(286)).toBe("4 min 46 s");
    expect(duracion(316)).toBe("5 min 16 s");
    expect(duracion(42)).toBe("42 s");
    expect(duracion(2 * 3600 + 35 * 60 + 59)).toBe("2 h 35 min");
  });
});

// ── Arreglos de la revisión de n-7 ────────────────────────────────────────

describe("[n-7 rev] STATUS_END_OF_FIGHT con state 'in' también es esperar el resultado", () => {
  // Reales, 1105: combate 10 (21249, Santos vs Abdullaev, acabó en el R2) y
  // combate 9 (21250, Tuchalov vs Cutelaba, a los puntos en el R3). Entre el
  // «End R» y el STATUS_FINAL, ESPN pasa por STATUS_END_OF_FIGHT con detalle
  // «Final» y state 'in' (43 s en los dos; en toda la base, 19 casos y nunca
  // más de 68 s). Nadie pelea: no es un asalto rodando.
  const C10 = [
    { fight_id: 21249, sampled_at: "2026-12-05T19:06:38.027Z", state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R2", period: 2 },
    { fight_id: 21249, sampled_at: "2026-12-05T19:10:07.454Z", state: "in", status_name: "STATUS_END_OF_FIGHT", status_detail: "Final", period: 2 },
    { fight_id: 21249, sampled_at: "2026-12-05T19:10:51.396Z", state: "post", status_name: "STATUS_FINAL", status_detail: "Final", period: 2 },
  ];
  const C9 = [
    { fight_id: 21250, sampled_at: "2026-12-05T18:42:54.342Z", state: "in", status_name: "STATUS_IN_PROGRESS", status_detail: "R3, 0:26", period: 3 },
    { fight_id: 21250, sampled_at: "2026-12-05T18:43:33.231Z", state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R3", period: 3 },
    { fight_id: 21250, sampled_at: "2026-12-05T18:44:53.756Z", state: "in", status_name: "STATUS_END_OF_FIGHT", status_detail: "Final", period: 3 },
    { fight_id: 21250, sampled_at: "2026-12-05T18:45:36.992Z", state: "post", status_name: "STATUS_FINAL", status_detail: "Final", period: 3 },
  ];

  it("combate 9, END_OF_FIGHT en el R3 de 3: se espera la decisión (antes, asalto rodando)", () => {
    const fila = { ...C9[2], asaltosProgramados: 3 };
    expect(esFinDelUltimoAsalto(fila)).toBe(true);
    expect(estadoCombate({ ...fila, resuelto: false })).toBe("wait");
  });

  it("combate 10, END_OF_FIGHT en el R2 de 3: el cuadro es «esperando», no «asalto rodando»", () => {
    expect(estadoCombate({ ...C10[1], asaltosProgramados: 3, resuelto: false })).toBe("wait");
  });

  it("si ESPN se quedara en END_OF_FIGHT, el hueco del pulso es «esperando el resultado», no «sin muestras»", () => {
    // Las muestras reales hasta el END_OF_FIGHT, y la hora a las 19:14Z.
    const p = construirPulso(C10.slice(0, 2), Date.parse("2026-12-05T19:14:00Z"), new Map([[21249, 10]]), new Map([[21249, 3]]));
    expect(p.zonas.at(-1)).toEqual({ desde: 57, hasta: 60, tipo: "resultado" });
  });
});

describe("[n-7 rev] construirPulso · la marca «C{n}» solo donde el combate empieza de verdad", () => {
  it("escena B (sáb 16:10Z): el combate 1 ya iba por el R3 al abrir la hora, así que no lleva marca en el minuto 0", () => {
    // Real: la primera muestra del combate 1 (22143) es de las 14:53:58Z
    // («R1, 4:58»); a las 15:10Z, el minuto 0 de esa hora, ya iba por «R3, 1:02».
    const p = escenaB().pulso!;
    expect(p.marcas).toEqual([
      { min: 11, etiqueta: "C2" },
      { min: 38, etiqueta: "C3" },
    ]);
  });

  it("escena A (sáb 17:35Z): C5, C6 y C7 sí empiezan dentro de la hora", () => {
    expect(escenaA().pulso!.marcas.map((m) => m.etiqueta)).toEqual(["C5", "C6", "C7"]);
  });

  it("un R1 que ya llevaba 2 min al abrir la hora no se marca; uno que empieza en el minuto 0, sí", () => {
    const ahora = Date.parse("2026-12-05T16:10:00Z");
    const r1 = (fight_id: number, sampled_at: string, reloj: string) =>
      ({ fight_id, sampled_at, state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: `R1, ${reloj}`, period: 1 });
    const p = construirPulso(
      [r1(1, "2026-12-05T15:10:05.000Z", "2:55"), r1(2, "2026-12-05T15:10:20.000Z", "4:50")],
      ahora, new Map([[1, 1], [2, 2]]), new Map([[1, 3], [2, 3]]),
    );
    expect(p.marcas).toEqual([{ min: 0, etiqueta: "C2" }]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// [b-ko-rojo] EL ROJO FALSO TRAS UN KO. Combate 6 de la 1105 (fight 21792,
// Rebecki vs Brener, a 3 asaltos, KO en el R2). Las muestras reales:
// «R2, 1:25» a las 17:13:29Z, «End R2» a las 17:13:56Z y el «Final» (post) a
// las 17:17:29Z. ESPN se quedó 213 s en «End R2» con `state='in'`, así que
// `asaltoRodando` era verdadero y `decidir()` exigía una muestra cada 20 s:
// pasados 180 s (17:16:56Z) dijo SE ESTÁ PERDIENDO hasta el Final, ~33 s.
// El pulso ya lo rotulaba «esperando el resultado» con un techo de
// RESULTADO_MAX_MINUTOS (5 min); ahora el veredicto usa ese mismo criterio.
const KO_1105_C6 = {
  state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R2", period: 2, asaltosProgramados: 3,
};
const FIN_R2_C6 = Date.parse("2026-12-05T17:13:56.531Z");
/** [directo-fase] A fixed «now» for paradaSostenida, and its timestamps as ISO. */
const T = Date.parse("2026-12-05T17:16:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

/** Lo que vería `decidir()` a la hora `t` (ms) con el combate 6 en «End R2». */
function koDel1105(t: number) {
  const espera = Math.floor((t - FIN_R2_C6) / 1000);
  const tipo = queSeEspera(KO_1105_C6, espera);
  return decidir({
    ventanaAbierta: true,
    yaTermino: false,
    muestras: 199,
    // Muestras en los 5 min anteriores: el R2 iba escribiendo hasta las 17:13:56.
    ritmo: espera <= 300 ? 8 : 0,
    silencioSegundos: espera,
    faltanSegundos: Math.round((Date.parse("2026-12-05T15:00:00Z") - t) / 1000),
    asaltoRodando: true,
    silencioVivasSegundos: 10,
    combatesTotales: 14,
    combatesResueltos: 5,
    decision: tipo
      ? { esperaSegundos: espera, etiqueta: "Combate 6 · Rebecki vs Brener", asalto: 2, asaltosProgramados: 3, espera: tipo }
      : null,
    // [e-umbral] as obtenerDirecto builds it: the «End R2» inside the break
    descanso: enDescanso(KO_1105_C6, espera) ? { asalto: 2, segundos: espera } : null,
  });
}

describe("[b-ko-rojo] queSeEspera · el mismo criterio que el pulso", () => {
  // [e-umbral] (the owner, 7-dic): the break is 140 s, not 60 (74 % of ESPN's breaks pass the
  // minute). This test said 60/61. Changed on purpose.
  it("e-umbral: «End R2» de 3 durante el descanso normal (≤ 140 s): no se espera nada, el combate sigue", () => {
    expect(UMBRALES.DESCANSO_S).toBe(140);
    expect(queSeEspera(KO_1105_C6, 0)).toBeNull();
    expect(queSeEspera(KO_1105_C6, 61)).toBeNull();
    expect(queSeEspera(KO_1105_C6, 140)).toBeNull();
  });

  it("e-umbral: «End R2» de 3 que dura más que el descanso (141 s): se espera el resultado (el KO real, 213 s)", () => {
    expect(queSeEspera(KO_1105_C6, 141)).toBe("resultado");
    expect(queSeEspera(KO_1105_C6, 213)).toBe("resultado");
  });

  it("con el mismo techo que el pulso (5 min): pasado eso ya no es una espera", () => {
    expect(UMBRALES.RESULTADO_MAX_S).toBe(5 * 60);
    expect(queSeEspera(KO_1105_C6, UMBRALES.RESULTADO_MAX_S)).toBe("resultado");
    expect(queSeEspera(KO_1105_C6, UMBRALES.RESULTADO_MAX_S + 1)).toBeNull();
  });

  it("«End R3» de 3 es la decisión de los jueces, dure lo que dure", () => {
    const fin = { ...KO_1105_C6, status_detail: "End R3", period: 3 };
    expect(queSeEspera(fin, 5)).toBe("decision");
    expect(queSeEspera(fin, 700)).toBe("decision");
  });

  it("STATUS_END_OF_FIGHT antes del último asalto: el resultado, sin esperar al minuto de descanso", () => {
    const fin = { state: "in", status_name: "STATUS_END_OF_FIGHT", status_detail: "Final", period: 2, asaltosProgramados: 3 };
    expect(queSeEspera(fin, 5)).toBe("resultado");
    expect(queSeEspera(fin, 600)).toBe("resultado");
  });

  // [directo-fase] Codex review (R3, 3rd pass), rule R4 shared with the despacho.
  it("R4: pasados 140 s, un «End R2» intermedio es el resultado solo con el reloj agotado (R1) o la parada sostenida (R2)", () => {
    for (const clock of ["-", "0:01", "0:00", "", null, undefined]) {
      expect(queSeEspera({ ...KO_1105_C6, display_clock: clock }, 150), String(clock)).toBe("resultado");
    }
    for (const clock of ["2:32", "0:59", "N/A", "--:--"]) {
      expect(queSeEspera({ ...KO_1105_C6, display_clock: clock }, 150), clock).toBeNull();
    }
    for (const clock of ["2:32", "0:59"]) {
      expect(queSeEspera({ ...KO_1105_C6, display_clock: clock }, 150, true), clock).toBe("resultado");
    }
    // Codex review (R3, 4th pass): a held stop needs a READABLE clock above 0:01, as the despacho's
    // parada_sostenida. An unreadable one is neither run out nor a stop: no wait, the amber shows.
    // This test said «resultado» for «N/A»/«--:--» held; changed on purpose.
    for (const clock of ["N/A", "--:--", "1:5", "abc"]) {
      expect(queSeEspera({ ...KO_1105_C6, display_clock: clock }, 150, true), clock).toBeNull();
      expect(queSeEspera({ ...KO_1105_C6, display_clock: clock }, 100, true), clock).toBeNull();
    }
    // Held or not, inside the break or past the ceiling it is no wait; the last round and END_OF_FIGHT, as ever.
    expect(queSeEspera({ ...KO_1105_C6, display_clock: "0:59" }, 140, true)).toBeNull();
    expect(queSeEspera({ ...KO_1105_C6, display_clock: "0:59" }, UMBRALES.RESULTADO_MAX_S + 1, true)).toBeNull();
    expect(queSeEspera({ ...KO_1105_C6, period: 3, status_detail: "End R3", display_clock: "2:32" }, 150)).toBe("decision");
    expect(queSeEspera({ ...KO_1105_C6, status_name: "STATUS_END_OF_FIGHT", status_detail: "Final", display_clock: "2:32" }, 5)).toBe("resultado");
  });

  it("con un asalto rodando, nada; y sin saber cuánto dura, no se inventa", () => {
    expect(queSeEspera({ ...KO_1105_C6, status_name: "STATUS_IN_PROGRESS_2", status_detail: "R2, 1:25" }, 200)).toBeNull();
    expect(queSeEspera(KO_1105_C6, null)).toBeNull();
  });
});

// [directo-fase] The SAME phase rule as the despacho after its 9bafe10 (comun.py,
// esperando_decision / fin_de_asalto / esperando_tras_asalto): with a status_name,
// status_name + round decide; the status_detail text only in old rows without one;
// «End of Round 3» is «End R3». Expected values: the despacho's own output for this
// table (comun.py run on 7-dic), not written by hand.
describe("[directo-fase] la fase de /directo con la misma regla que el despacho (9bafe10)", () => {
  // state, status_name, status_detail, period → [esperando_decision, esperando_tras_asalto at 150 s] (of 3)
  const TABLA: [string, string | null, string, number, boolean, boolean][] = [
    ["in", "STATUS_END_OF_ROUND", "End R3", 3, true, false],
    ["in", "STATUS_END_OF_ROUND", "End of Round 3", 3, true, false],
    ["in", "STATUS_END_OF_ROUND", "End R3 ", 3, true, false],
    ["in", "STATUS_END_OF_ROUND", "R3, 0:00", 3, true, false],
    ["in", "STATUS_IN_PROGRESS_2", "End R3", 3, false, false],
    ["in", "STATUS_IN_PROGRESS", "End of Round 3", 3, false, false],
    ["in", null, "End R3", 3, true, false],
    ["in", null, "End of Round 3", 3, true, false],
    ["in", null, "End R2", 3, false, true],
    ["in", null, "R3, 1:02", 3, false, false],
    ["in", "STATUS_END_OF_ROUND", "End R2", 2, false, true],
    ["in", "STATUS_IN_PROGRESS_2", "End R2", 2, false, false],
    ["in", null, "End of Round 2", 2, false, true],
  ];

  it.each(TABLA)("%s · %s · «%s» · R%i → decisión %s, resultado %s", (state, status_name, status_detail, period, dec, res) => {
    const f = { state, status_name, status_detail, period, asaltosProgramados: 3 };
    expect(esFinDelUltimoAsalto(f)).toBe(dec);
    expect(queSeEspera(f, 150) === "decision").toBe(dec);
    expect(queSeEspera(f, 150) === "resultado").toBe(res);
    expect(estadoCombate({ ...f, resuelto: false }) === "wait").toBe(dec);
  });
});

describe("[e-umbral] decidir · el descanso de hasta 140 s no es una espera ni un silencio raro", () => {
  // Between 60 and 140 s the «End R2» is no longer a wait, and nothing is written in the break:
  // without this the 60 s silence would put the panel in amber in most long breaks.
  it("a 90 s y a 140 s del «End R2» (un descanso largo normal): grabando, ni ámbar ni «esperando»", () => {
    for (const s of [90, 140]) {
      const r = koDel1105(FIN_R2_C6 + s * 1000);
      expect(r.nivel, `${s} s`).toBe("grabando");
      expect(r.parte.join(" "), `${s} s`).toMatch(/descanso/i);
      expect(r.parte.join(" "), `${s} s`).not.toMatch(/esperando|resultado/i);
    }
  });

  it("a 141 s ya es esperar el resultado", () => {
    expect(koDel1105(FIN_R2_C6 + 141_000).nivel).toBe("decision");
  });

  it("enDescanso: solo un «End R» intermedio dentro de los 140 s (ni el último asalto, ni END_OF_FIGHT, ni sin saber cuánto)", () => {
    expect(enDescanso(KO_1105_C6, 0)).toBe(true);
    expect(enDescanso(KO_1105_C6, 140)).toBe(true);
    expect(enDescanso(KO_1105_C6, 141)).toBe(false);
    expect(enDescanso(KO_1105_C6, null)).toBe(false);
    expect(enDescanso({ ...KO_1105_C6, period: 3, status_detail: "End R3" }, 30)).toBe(false);
    expect(enDescanso({ ...KO_1105_C6, status_name: "STATUS_END_OF_FIGHT", status_detail: "Final" }, 30)).toBe(false);
    expect(enDescanso({ ...KO_1105_C6, status_name: "STATUS_IN_PROGRESS_2", status_detail: "R2, 1:25" }, 30)).toBe(false);
  });

  // [directo-fase/e-umbral] Codex review (R3): the 54 false «End» measured (12872: «End R2 · 4:34» with the clock
  // running on to 2:01) all had time on the clock; a real bell has it run out (≤ 0:01) or «-». Same rule as the
  // despacho (comun.py): a break only with the clock run out or empty. And a negative time is never a break.
  it("directo-fase: «End R2» con el reloj con tiempo (12872, falso) no es descanso; agotado o vacío, sí; duración negativa, no", () => {
    for (const clock of ["4:34", "3:33", "2:01", "0:02"]) {
      expect(enDescanso({ ...KO_1105_C6, display_clock: clock }, 100), clock).toBe(false);
    }
    for (const clock of ["-", "0:01", "0:00", "", null]) {
      expect(enDescanso({ ...KO_1105_C6, display_clock: clock }, 100), String(clock)).toBe(true);
    }
    expect(enDescanso(KO_1105_C6, -5)).toBe(false);
    expect(enDescanso({ ...KO_1105_C6, display_clock: "-" }, -1)).toBe(false);
  });

  // [directo-fase] Codex review (R3, 3rd pass), rule R1 shared with the despacho (comun.py): an UNREADABLE
  // clock is not run out, it counts as time left, so odd data never turns a silence into a break.
  it("directo-fase R1: un reloj ilegible («N/A», «--:--», «1:5», «abc») no está agotado: no es descanso", () => {
    for (const clock of ["N/A", "--:--", "1:5", "abc", "0:01.5"]) {
      expect(enDescanso({ ...KO_1105_C6, display_clock: clock }, 100), clock).toBe(false);
    }
    for (const clock of [" - ", " 0:01 ", "00:00"]) {
      expect(enDescanso({ ...KO_1105_C6, display_clock: clock }, 100), clock).toBe(true);
    }
  });

  // [directo-fase] Codex review (R3, 2nd pass): this test had the live row fresh (10 s). The writer upserts
  // the row and inserts the sample in the SAME transaction, deduped on clock and stats: a fresh row with
  // silent samples means ESPN froze (the KO), not that the recording stopped. The amber now needs the row
  // silent too, as here (100 s). Changed on purpose.
  it("directo-fase: 12872 a los 100 s con la grabación y la fila viva calladas: el ámbar del silencio no se apaga", () => {
    const fila = { ...KO_1105_C6, display_clock: "3:33" };
    const r = decidir({
      ventanaAbierta: true,
      yaTermino: false,
      muestras: 199,
      ritmo: 8,
      silencioSegundos: 100,
      faltanSegundos: -3600,
      asaltoRodando: true,
      silencioVivasSegundos: 100,
      combatesTotales: 14,
      combatesResueltos: 5,
      decision: null,
      descanso: enDescanso(fila, 100) ? { asalto: 2, segundos: 100 } : null,
      // R2: the row is silent (100 s), so no held stop.
      parada: enParadaConReloj(fila, 100, paradaSostenida(T, iso(T - 100_000), iso(T - 100_000)))
        ? { asalto: 2, reloj: "3:33", segundos: 100 }
        : null,
    });
    expect(r.nivel).toBe("atencion");
    expect(r.parte.join(" ")).not.toMatch(/descanso/i);
  });
});

describe("[directo-fase] decidir · un «End R» intermedio con tiempo en el reloj y la fila viva fresca es la espera de un KO", () => {
  // Codex review (R3, 2nd pass): of 49 real KOs in a middle round with time on the clock, 35 (71 %) took
  // more than 60 s to close and 24 more than 140 s. Between SILENCIO_RARO_S and DESCANSO_S the panel went
  // amber with the writer alive (dedup: ESPN does not change, nothing new to record).
  // [directo-fase] R2 (3rd pass): as obtenerDirecto builds it, the only sample of the stop is its start
  // (`espera` seconds ago) and the writer's last pass was `silencioVivasSegundos` ago.
  function koConReloj(silencioVivasSegundos: number, espera = 100) {
    const fila = { ...KO_1105_C6, display_clock: "0:59" };
    const sostenida = paradaSostenida(T, iso(T - espera * 1000), iso(T - silencioVivasSegundos * 1000));
    return decidir({
      ventanaAbierta: true,
      yaTermino: false,
      muestras: 199,
      ritmo: 8,
      silencioSegundos: espera,
      faltanSegundos: -3600,
      asaltoRodando: true,
      silencioVivasSegundos,
      combatesTotales: 14,
      combatesResueltos: 5,
      decision: null,
      descanso: enDescanso(fila, espera) ? { asalto: 2, segundos: espera } : null,
      parada: enParadaConReloj(fila, espera, sostenida) ? { asalto: 2, reloj: "0:59", segundos: espera } : null,
    });
  }

  it("enParadaConReloj: «End R2 · 0:59» de 3 hasta DESCANSO_S, sí; reloj agotado, último asalto, «Final» o duración negativa, no", () => {
    const fila = { ...KO_1105_C6, display_clock: "0:59" };
    expect(enParadaConReloj(fila, 0, true)).toBe(true);
    expect(enParadaConReloj(fila, 100, true)).toBe(true);
    expect(enParadaConReloj(fila, 140, true)).toBe(true);
    expect(enParadaConReloj(fila, 141, true)).toBe(false);
    expect(enParadaConReloj(fila, -1, true)).toBe(false);
    expect(enParadaConReloj(fila, null, true)).toBe(false);
    for (const clock of ["-", "0:01", "0:00", "", null]) {
      expect(enParadaConReloj({ ...fila, display_clock: clock }, 100, true), String(clock)).toBe(false);
    }
    expect(enParadaConReloj({ ...fila, period: 3, status_detail: "End R3" }, 100, true)).toBe(false);
    expect(enParadaConReloj({ ...fila, status_name: "STATUS_END_OF_FIGHT", status_detail: "Final" }, 100, true)).toBe(false);
    expect(enParadaConReloj({ ...fila, status_name: "STATUS_IN_PROGRESS_2", status_detail: "R2, 0:59" }, 100, true)).toBe(false);
    // [directo-fase] R2 (3rd pass): and never without a held stop.
    expect(enParadaConReloj(fila, 100, false)).toBe(false);
    // Codex review (R3, 4th pass): nor with an unreadable clock, held or not (the despacho goes amber).
    for (const clock of ["N/A", "--:--", "1:5", "abc"]) {
      expect(enParadaConReloj({ ...fila, display_clock: clock }, 100, true), clock).toBe(false);
    }
  });

  it("R1+R2: «End R2 · N/A» sostenido a 100 s con la fila fresca da ámbar, como el despacho; a 150 s no espera el resultado", () => {
    for (const clock of ["N/A", "--:--"]) {
      const fila = { ...KO_1105_C6, display_clock: clock };
      for (const espera of [100, 120, 150]) {
        const sostenida = paradaSostenida(T, iso(T - espera * 1000), iso(T - 10_000));
        expect(sostenida).toBe(true);
        const tipo = queSeEspera(fila, espera, sostenida);
        const r = decidir({
          ventanaAbierta: true, yaTermino: false, muestras: 199, ritmo: 8, silencioSegundos: espera,
          faltanSegundos: -3600, asaltoRodando: true, silencioVivasSegundos: 10,
          combatesTotales: 14, combatesResueltos: 5,
          decision: tipo
            ? { esperaSegundos: espera, etiqueta: "x", asalto: 2, asaltosProgramados: 3, espera: tipo }
            : null,
          descanso: enDescanso(fila, espera) ? { asalto: 2, segundos: espera } : null,
          parada: enParadaConReloj(fila, espera, sostenida) ? { asalto: 2, reloj: clock, segundos: espera } : null,
        });
        expect(r.nivel, `${clock} ${espera}`).toBe("atencion");
        expect(r.parte.join(" "), `${clock} ${espera}`).not.toMatch(/KO|esperando el resultado/i);
      }
    }
  });

  // [directo-fase] Codex review (R3, 3rd pass), rule R2 shared with the despacho: 90 s without a sample of
  // the fight, measured up to min(now, the writer's last pass), and the live row fresh (≤ SILENCIO_RARO_S).
  it("paradaSostenida R2: 90 s sin muestras medidos hasta la última pasada y la fila fresca; si el escritor calla, no", () => {
    expect(UMBRALES.PARADA_SOSTENIDA_S).toBe(90);
    expect(paradaSostenida(T, iso(T - 100_000), iso(T - 10_000))).toBe(true); // held 90 s
    expect(paradaSostenida(T, iso(T - 100_000), iso(T - 11_000))).toBe(false); // held 89 s
    expect(paradaSostenida(T, iso(T - 150_000), iso(T - 60_000))).toBe(true); // row at the freshness edge
    expect(paradaSostenida(T, iso(T - 150_000), iso(T - 61_000))).toBe(false); // writer quiet: amber
    // Codex review (R3, 4th pass): held 90 s or more up to the last pass, but that pass is stale.
    expect(paradaSostenida(T, iso(T - 250_000), iso(T - 100_000))).toBe(false); // held 150 s, row 100 s old
    expect(paradaSostenida(T, iso(T - 200_000), iso(T - 70_000))).toBe(false); // held 130 s, row 70 s old
    expect(paradaSostenida(T, iso(T - 100_000), iso(T + 30_000))).toBe(true); // pass after now: up to now
    expect(paradaSostenida(T, iso(T - 8_000), iso(T - 5_000))).toBe(false); // 12872: samples coming in
    expect(paradaSostenida(T, null, iso(T - 5_000))).toBe(false);
    expect(paradaSostenida(T, iso(T - 100_000), null)).toBe(false);
    expect(paradaSostenida(T, "N/A", iso(T - 5_000))).toBe(false);
  });

  it("a los 100 s, con la fila viva tocada hace 10 s: sin ámbar, y el parte no lo llama descanso", () => {
    const r = koConReloj(10);
    expect(r.nivel).toBe("grabando");
    expect(r.parte.join(" ")).toMatch(/0:59/);
    expect(r.parte.join(" ")).not.toMatch(/descanso/i);
  });

  // [directo-fase] R2 (3rd pass): the hold is measured up to the writer's last pass, so at 100 s a pass 60 s
  // ago proves 40 s only. This test said 60 s grabando; changed on purpose. The edge is now 90 s of hold.
  it("R2: a los 130 s, con la última pasada hace 40 s (90 s sostenidos), sin ámbar; hace 41 s (89 s), ámbar", () => {
    expect(koConReloj(40, 130).nivel).toBe("grabando");
    expect(koConReloj(41, 130).nivel).toBe("atencion");
    expect(koConReloj(60).nivel).toBe("atencion");
  });

  it("con la fila viva callada (100 s) el ámbar sigue; sin dato de la fila, también", () => {
    expect(koConReloj(100).nivel).toBe("atencion");
    const r = decidir({
      ventanaAbierta: true, yaTermino: false, muestras: 199, ritmo: 8, silencioSegundos: 100,
      faltanSegundos: -3600, asaltoRodando: true, silencioVivasSegundos: null,
      combatesTotales: 14, combatesResueltos: 5, decision: null, descanso: null,
      parada: { asalto: 2, reloj: "0:59", segundos: 100 },
    });
    expect(r.nivel).toBe("atencion");
  });
});

describe("[b-ko-rojo] decidir · tras un KO, «esperando el resultado» y no rojo", () => {
  it("a las 17:17:20Z (203 s en «End R2») NO dice SE ESTÁ PERDIENDO", () => {
    const r = koDel1105(Date.parse("2026-12-05T17:17:20Z"));
    expect(r.nivel).toBe("decision");
    expect(r.parte[0]).toBe("Combate 6 · Rebecki vs Brener: fin del R2 de 3 hace 3 min 23 s.");
    expect(r.parte.join(" ")).toContain("el resultado");
    expect(r.parte.join(" ")).not.toContain("decisión");
  });

  it("ni un solo rojo en toda la espera real, de 17:13:56Z al Final de las 17:17:29Z, mirando cada 5 s", () => {
    const niveles = new Set<string>();
    for (let t = FIN_R2_C6; t < Date.parse("2026-12-05T17:17:29.616Z"); t += 5_000) {
      niveles.add(koDel1105(t).nivel);
    }
    expect([...niveles].sort()).toEqual(["decision", "grabando"]);
  });

  it("pasado el techo de 5 min sin moverse, vuelve a ser un asalto rodando sin dato: rojo", () => {
    const r = koDel1105(FIN_R2_C6 + (UMBRALES.RESULTADO_MAX_S + 1) * 1000);
    expect(r.nivel).toBe("perdiendose");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// [b-ko-rojo rev] UN «End R» INTERMEDIO LARGO NO ES SIEMPRE UN KO. Medido el
// 7-dic en live_fight_stat_samples (solo lectura): de 307 descansos entre
// asaltos, 226 (74 %) tardan más de 60 s en dar el asalto siguiente (mediana
// 73 s; 27 pasan de 2 min). Con la regla del dueño («End R» de más de 1 min =
// espera) el panel dice «Esperando el resultado» también en esos descansos, así
// que el parte no puede dar el KO por hecho: o el descanso se alarga o ha sido
// KO. «Es normal tras un KO» queda para cuando ESPN ya dio el combate por
// acabado (STATUS_END_OF_FIGHT).
describe("[b-ko-rojo rev] decidir · un «End R» intermedio largo puede ser solo un descanso largo", () => {
  // [e-umbral] 150 s and not 75: up to 140 s it is the break now.
  it("a 150 s del «End R2» (un descanso que se alarga) el parte NO da el KO por hecho", () => {
    const r = koDel1105(FIN_R2_C6 + 150_000);
    expect(r.nivel).toBe("decision");
    const p = r.parte.join(" ");
    expect(p).not.toMatch(/no ha seguido/i);
    expect(p).not.toMatch(/Es normal tras un KO/i);
    expect(p).toMatch(/o el descanso se alarga (.*) o ha sido KO o sumisión/i);
  });

  it("dice cuándo deja de contar como espera: a los 5 min se vuelve a exigir dato", () => {
    const p = koDel1105(FIN_R2_C6 + 150_000).parte.join(" ");
    expect(p).toContain(`${UMBRALES.RESULTADO_MAX_S / 60} min`);
  });

  it("con STATUS_END_OF_FIGHT ESPN ya dio el combate por acabado: ahí sí falta solo el resultado", () => {
    const r = decidir({
      ventanaAbierta: true, yaTermino: false, muestras: 199, ritmo: 8, silencioSegundos: 20,
      asaltoRodando: true, silencioVivasSegundos: 10, combatesTotales: 14, combatesResueltos: 5,
      decision: {
        esperaSegundos: 20, etiqueta: "Combate 9 · A vs B", asalto: 1, asaltosProgramados: 3,
        espera: "resultado", finDelCombate: true,
      },
    });
    expect(r.nivel).toBe("decision");
    const p = r.parte.join(" ");
    expect(p).toContain("ESPN ya da el combate por acabado: el resultado suele llegar en menos de un minuto");
    expect(p).not.toMatch(/descanso/);
  });
});
