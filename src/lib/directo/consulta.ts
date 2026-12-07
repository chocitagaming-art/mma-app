import { sql } from "@/lib/db";
import { conCarteleraSql, eventoPrincipalSql } from "@/lib/event-tier";

// EL CONTROL ROOM DEL DIRECTO. Todo SELECT.
//
// EN QUÉ SE DIFERENCIA DE `/estado`, que es la pregunta obvia: `/estado` es el
// despacho de administración —¿está el catálogo, las fotos, los crons de la
// semana?— y responde a "¿el sitio está sano?". Esto responde a otra cosa muy
// distinta y sólo importa unas horas a la semana: **¿se está grabando AHORA?**
//
// 🪤 Y LA TRAMPA QUE LO HIZO NECESARIO, que además es de esta misma web: la
// franja roja de EN DIRECTO se enciende POR RELOJ (`lib/live-event.ts`, desde
// 30 min antes del primer combate hasta 8 h después del estelar). Está roja
// aunque no entre un solo dato. El 8-ago-2026, con ESPN devolviendo 403 a los
// scrapers, la franja habría salido roja toda la noche mientras la velada se
// perdía entera. **Aquí no se pinta ni un indicador por reloj: todo está medido
// contra lo que hay escrito en la base.**
//
// LO QUE ESTE PANEL NO PUEDE VER, y hay que decirlo en voz alta: la web sólo
// tiene DATABASE_URL, no habla con GitHub Actions. Así que sabe decir "no entra
// dato" pero no "porque el bucle murió a las 23:12". Para eso está el despacho
// de terminal (`Projects/despacho/`), que ve los dos mundos. Este panel es el
// que se mira desde el móvil sin encender el ordenador.

/**
 * 🪤 POR QUÉ HAY TRES NIVELES VERDES Y NO UNO. Lo cazó el dueño mirando su
 * propia web: el panel ponía **GRABANDO** en letras grandes, con el subtítulo
 * «Está entrando dato», trece horas después de terminar la velada — y tres
 * líneas más abajo, en la misma pantalla, «Velada terminada y grabada».
 *
 * El veredicto de dentro era correcto; la palabra de fuera mentía. `grabando`
 * servía para tres situaciones que sólo se parecen en que van bien:
 *
 *     grabando  · hay un asalto rodando y entra dato AHORA
 *     pausa     · nadie peleando; el contador parado es lo normal
 *     grabada   · la velada terminó y quedó grabada
 *
 * Es el mismo pecado que G4 y G5 por la puerta de atrás: **un panel que se
 * contradice en la misma pantalla deja de creerse.** Si la palabra grande no
 * es cierta a solas, sobra el resto de la página.
 */
export type NivelDirecto =
  | "sin-velada" | "esperando" | "grabando" | "pausa" | "grabada"
  | "decision" | "atencion" | "perdiendose";

export type Directo = {
  nivel: NivelDirecto;
  generadoUtc: string;
  /** Con la ventana abierta el panel se refresca cada 15 s en vez de cada 60. */
  ventanaAbierta: boolean;
  /**
   * Hay un asalto rodando AHORA (mismo criterio que el escritor: `state='in'`
   * y `period >= 1`). Sale a la superficie porque la página lo necesita para
   * pintar los tonos: sin él, las filas de "Muestras" y "Ritmo" se ponen rojas
   * entre combates mientras el veredicto grande dice que todo va bien.
   */
  asaltoRodando: boolean;
  evento: EventoDirecto | null;
  grabacion: Grabacion | null;
  enCurso: BoutEnCurso | null;
  resultados: Resultados | null;
  parte: string[];
  /**
   * [n-7] La velada está cerrada (por reloj o porque el cartel está sellado).
   * Con ella cerrada, «Ahora mismo» dice «Nada en curso» y no la última fila
   * viva que se tocó (que el domingo seguía siendo el penúltimo combate).
   */
  terminada: boolean;
  /** [n-7] Hay un combate esperando la decisión de ESPN (escena B de despacho.md). */
  decision: Decision | null;
  /** [n-7] Los combates del evento en el orden de la noche (1 = el primero). */
  noche: CombateNoche[];
  /** [n-7] Muestras por minuto de la última hora. Solo con la ventana abierta. */
  pulso: Pulso | null;
};

/** El cuadro de un combate en «La noche». */
export type EstadoCombate = "fin" | "live" | "wait" | "pend";

export type CombateNoche = {
  /** Orden de la noche: 1 es el primero que se pelea (bout_order más alto). */
  numero: number;
  fightId: number;
  rojo: string | null;
  azul: string | null;
  estado: EstadoCombate;
  /** Muestras grabadas de este combate: su película. */
  muestras: number;
};

export type Decision = {
  /** Número del combate en el orden de la noche, si se sabe. */
  numero: number | null;
  rojo: string | null;
  azul: string | null;
  asalto: number;
  asaltosProgramados: number;
  /** Cuándo acabó el último asalto: la primera muestra con ese «End R». */
  desdeUtc: string | null;
  esperaSegundos: number | null;
  /**
   * [b-ko-rojo] Lo que falta: la decisión de los jueces (fin del último
   * asalto) o el resultado (un «End R» intermedio que se alarga: un KO).
   */
  espera: Espera;
  /**
   * [b-ko-rojo rev] ESPN ya dio el combate por acabado (STATUS_END_OF_FIGHT):
   * falta solo el resultado. Sin esto, un «End R» intermedio largo puede ser
   * un KO o solo un descanso que se alarga (más de DESCANSO_S).
   */
  finDelCombate?: boolean;
};

/** [b-ko-rojo] Qué se espera de ESPN con el combate parado. */
export type Espera = "decision" | "resultado";

/** «la decisión» / «el resultado», para meterlo en una frase. */
export const FALTA: Record<Espera, string> = { decision: "la decisión", resultado: "el resultado" };

export type ZonaPulso = {
  /** Minuto donde empieza el hueco (0 = hace 60 min) y donde acaba (exclusivo). */
  desde: number;
  hasta: number;
  tipo: "entre" | "decision" | "resultado" | "sin-muestras";
};

export type Pulso = {
  desdeUtc: string;
  hastaUtc: string;
  /** 60 cuentas, una por minuto, de la más vieja a la más reciente. */
  barras: number[];
  zonas: ZonaPulso[];
  /**
   * Dónde empieza cada combate dentro de la hora: «C3». Solo los que empiezan
   * DENTRO de la hora (su R1 arrancó después de `desdeUtc`).
   */
  marcas: { min: number; etiqueta: string }[];
};

export type EventoDirecto = {
  id: number;
  nombre: string;
  primerCombateUtc: string | null;
  estelarUtc: string | null;
  /** Segundos hasta el primer combate. Negativo si ya empezó. */
  faltanSegundos: number | null;
};

export type Grabacion = {
  muestras: number;
  peleasConPelicula: number;
  filasVivas: number;
  ultimaEscrituraUtc: string | null;
  /** Segundos desde la última escritura. El corazón del directo. */
  silencioSegundos: number | null;
  /** Muestras en los últimos 5 minutos: distingue "graba" de "grabó y se paró". */
  ritmo5min: number;
};

export type BoutEnCurso = {
  rojo: string | null;
  azul: string | null;
  detalle: string | null;
  asalto: number | null;
  reloj: string | null;
  /** [n-7] 'in' o 'post', y su número en el orden de la noche. */
  estado: string | null;
  numero: number | null;
};

export type Resultados = {
  total: number;
  conGanador: number;
  conMetodo: number;
  /**
   * [codex 7-dic] Combates resueltos contados UNO A UNO (con ganador o con
   * método). Es lo que cierra la velada: ver `cartelSellado`.
   */
  sellados: number;
};

// El bucle escribe cada 20 s. Dos pasadas de margen antes de extrañarse, seis
// antes de dar por parado el corazón. Por debajo de eso saltaría con cualquier
// hipo de red, y una alarma que salta sola enseña a no mirar las alarmas.
//
// ⚠️ Estos dos umbrales SOLO valen con un asalto rodando. Entre combates el
// contador se para por diseño y estos números darían un rojo cada diez minutos.
const SILENCIO_RARO_S = 60;
const SILENCIO_MALO_S = 180;

// [directo-fase] R2: how long a fight must go without a new sample (measured up
// to the writer's last pass) before an «End R» with time left is a held stop.
// The same 90 s as STOPPAGE_HELD_MS (lib/live-event.ts): of 54 false «End»
// measured (rounds that went on), none held 90 s.
const PARADA_SOSTENIDA_S = 90;

// Cuánto puede durar una pausa LEGÍTIMA sin que nadie escriba nada.
//
// 🪤 EL FALLO QUE ESTO ARREGLA (G4 y G5, medidos en el 1087 la noche del
// 8-ago). El escritor solo graba muestras con un asalto rodando
// (`live_stats.py:117`, `period >= 1`). El panel no lo sabía y leía cualquier
// contador parado como avería:
//
//     entre cada par de combates ... 11 huecos por velada  (~168 min de rojo)
//     los paseíllos del primero  ...  1 hueco             (~34 min de rojo)
//     ------------------------------------------------------------------
//     total en una velada de 5 h 21 min ... ~202 min = MÁS DEL 60 % DEL TIEMPO
//
// Y esa noche grabó perfecta. Un panel que grita nueve veces en falso deja de
// mirarse, que es exactamente lo que este panel nació para evitar.
//
// Medido: los huecos entre peleas duran ~10 min, y ESPN tardó 14 min en pasar
// de `Pre-fight` a `R1` en el primer combate. 25 min cubre los dos con margen.
// Por encima ya no es una pausa: es que el bucle se ha muerto.
const PAUSA_ESPERADA_MAX_S = 25 * 60;

// [n-7] Cuánto puede tardar ESPN en publicar una decisión antes de extrañarse.
// Medido en la 1105 (5-dic-2026), combate 3: «End R3» a las 16:05:13Z y
// «Final» a las 16:17:46Z, 12 min 33 s. Toda esa espera ESPN deja
// `state='in'`, así que el panel la leía como un asalto rodando sin muestras y
// decía SE ESTÁ PERDIENDO. 15 min: pasado eso, ámbar y mirar ESPN. El rojo
// sigue llegando con PAUSA_ESPERADA_MAX_S si el bucle deja de tocar nada.
const ESPERA_DECISION_MAX_S = 15 * 60;

// Margen de gracia del arranque. La ventana se abre 20 min antes del primer
// combate y ESPN tarda otro cuarto de hora en pasar de `Pre-fight` a `R1`
// (medido el 8-ago: 21:06Z Pre-fight, 21:10Z Walkouts, 21:14Z R1, primera
// muestra 24 s después). Cero muestras dentro de esa franja es lo normal, no
// una avería.
const GRACIA_ARRANQUE_S = 15 * 60;

// Referencias MEDIDAS, no elegidas: el 1062 del 25-jul hizo 345 muestras en una
// velada entera y se considera el patrón bueno; el 1063 del 1-ago se quedó en 14
// y se dio por perdido.
const MUESTRAS_EXITO = 250;
const MUESTRAS_PERDIDA = 50;

// La ventana tiene FIN, y olvidarlo es un rojo falso garantizado: sin él,
// cualquier velada pasada diría "el corazón se ha parado" el domingo por la
// mañana. Se midió contra el 1062, que salió perfecto y aun así gritaba.
// 6 h desde el estelar = el relevo más largo (235 min) más margen.
const CIERRE_VENTANA_H = 6;
const APERTURA_VENTANA_MIN = 20;

type FilaEvento = {
  id: number;
  name: string | null;
  early_prelims_time: string | Date | null;
  prelims_time: string | Date | null;
  start_time: string | Date | null;
};

type FilaGrabacion = {
  muestras: string;
  peleas: string;
  ultima: string | Date | null;
  ritmo: string;
};

type FilaResultados = { total: string; ganador: string; metodo: string; sellados: string };

type FilaEnCurso = {
  fight_id: number | null;
  status_name: string | null;
  scheduled_rounds: number | null;
  /** Primera muestra con este mismo `status_detail` y asalto: desde cuándo dura. */
  desde_detalle: string | Date | null;
  /** [directo-fase] The fight's last sample (R2: no new sample for 90 s). */
  ultima_muestra: string | Date | null;
  status_detail: string | null;
  period: number | null;
  display_clock: string | null;
  rojo: string | null;
  azul: string | null;
  /** 'in' o 'post'. Con `period` decide si hay un asalto rodando AHORA. */
  state: string | null;
  /** Última vez que el bucle tocó una fila viva. El pulso entre combates. */
  updated_at: string | Date | null;
};

// La velada que toca vigilar: la más cercana en el tiempo, mirando un día atrás
// y dos adelante. El día atrás no es capricho — a las 02:00 de la madrugada la
// velada "de ayer" sigue siendo la de ahora, que es justo cuando se abre esto.
// [n-1] Y con al menos un combate activo: una velada anunciada sin cartelera no
// se vigila (el alias vacío correlaciona con events.id, ver conCarteleraSql).
const EVENTO_SQL = `
  SELECT id, name, early_prelims_time, prelims_time, start_time
  FROM events
  WHERE event_date BETWEEN (NOW() - INTERVAL '1 day')::date
                       AND (NOW() + INTERVAL '2 day')::date
    AND ${eventoPrincipalSql("")}
    AND ${conCarteleraSql("")}
  ORDER BY ABS(EXTRACT(EPOCH FROM (COALESCE(start_time, event_date::timestamptz) - NOW())))
  LIMIT 1`;

// Los contadores van a ::text a propósito: `COUNT(*)` es bigint y el driver lo
// devuelve como string para no perder precisión. Convertirlo aquí evita que
// media aplicación acabe haciendo Number() sobre algo que a veces es number.
const GRABACION_SQL = `
  SELECT
    COUNT(*)::text                   AS muestras,
    COUNT(DISTINCT s.fight_id)::text AS peleas,
    MAX(s.sampled_at)                AS ultima,
    COUNT(*) FILTER (
      WHERE s.sampled_at > NOW() - INTERVAL '5 minutes'
    )::text                          AS ritmo
  FROM live_fight_stat_samples s
  JOIN fights f ON f.id = s.fight_id
  WHERE f.event_id = $1`;

const VIVAS_SQL = `
  SELECT COUNT(*)::text AS n
  FROM live_fight_stats l
  JOIN fights f ON f.id = l.fight_id
  WHERE f.event_id = $1`;

// 🪤 EL FILTRO QUE FALTABA, y no es cosmético. Una pelea CANCELADA no tiene
// ganador ni método POR DEFINICIÓN, así que jamás completa la fracción: el 1064
// (UFC 330, 14 filas y 2 canceladas —las 12894 y 13314, bouts 4 y 5—) se
// quedaba en **12/14 PARA SIEMPRE**, `cartelSellado` no se cumplía nunca y el
// panel no daba la velada por cerrada aunque estuviera entera: EN PAUSA hasta
// que cerrase la ventana por reloj. El mismo rojo falso de G4 y G5, otra vez
// por la puerta de atrás.
//
// `IS DISTINCT FROM` y NUNCA `!= 'cancelled'`: `status` sólo toma dos valores
// en toda la base —NULL en las 8.859 peleas vivas y 'cancelled' en 10— y un
// `!=` se tragaría todos los NULL, dejando el marcador en 0/0.
//
// Es el mismo filtro que ya documenta `lib/estado/consulta.ts` («contar las
// filas de una pelea que ya no existe daría un 26/24»). Aquí SOLO va en esta
// consulta: `GRABACION_SQL` y `VIVAS_SQL` no lo necesitan, y está medido —en
// toda la base hay 0 muestras y 0 filas vivas de peleas canceladas—.
//
// [codex 7-dic] `sellados` cuenta combate a combate: un empate o un NC tienen
// método y no ganador, y un combate recién acabado tiene ganador y aún no
// método. Con los dos contadores sueltos y su máximo, uno de cada daba 1 de 2.
const RESULTADOS_SQL = `
  SELECT COUNT(*)::text                                       AS total,
         COUNT(*) FILTER (WHERE winner_id IS NOT NULL)::text  AS ganador,
         COUNT(*) FILTER (WHERE method IS NOT NULL)::text     AS metodo,
         COUNT(*) FILTER (WHERE winner_id IS NOT NULL OR method IS NOT NULL)::text AS sellados
  FROM fights
  WHERE event_id = $1
    AND status IS DISTINCT FROM 'cancelled'`;

// La última fila viva que tocó el bucle: es lo más parecido a "qué se está
// peleando ahora" que hay en la base, porque `fights` no guarda estado en vivo.
//
// Se piden `state` y `updated_at` aunque no se pinten: son el discriminador del
// veredicto. Ordena por `updated_at`, así que esta fila trae además el pulso más
// reciente de todo el evento. 🪤 Ya se ordenaba por esa columna sin traerla: el
// panel tenía el dato a un carácter de distancia y gritaba igual.
//
// [n-7] Y trae lo que hace falta para saber si se espera una decisión: a
// cuántos asaltos es (`scheduled_rounds`), el `status_name` de ESPN y desde
// cuándo dura el «End R» de ahora (la primera muestra con ese mismo detalle).
const EN_CURSO_SQL = `
  SELECT l.fight_id, l.status_name, l.status_detail, l.period, l.display_clock,
         l.state, l.updated_at, f.scheduled_rounds,
         (SELECT MIN(s.sampled_at) FROM live_fight_stat_samples s
           WHERE s.fight_id = l.fight_id
             AND s.period IS NOT DISTINCT FROM l.period
             AND s.status_detail IS NOT DISTINCT FROM l.status_detail) AS desde_detalle,
         (SELECT MAX(s.sampled_at) FROM live_fight_stat_samples s
           WHERE s.fight_id = l.fight_id) AS ultima_muestra,
         rf.name AS rojo, bf.name AS azul
  FROM live_fight_stats l
  JOIN fights f ON f.id = l.fight_id
  LEFT JOIN fighters rf ON rf.id = f.fighter_red_id
  LEFT JOIN fighters bf ON bf.id = f.fighter_blue_id
  WHERE f.event_id = $1
  ORDER BY l.updated_at DESC NULLS LAST
  LIMIT 1`;

// [n-7] «LA NOCHE»: los combates del evento en el orden en que se pelean, con
// el estado de su fila viva y su película. Mismo filtro de canceladas que
// RESULTADOS_SQL (`IS DISTINCT FROM`, nunca `!=`: los vivos tienen NULL).
// `bout_order` va al revés que la noche: el 1 es el estelar.
const NOCHE_SQL = `
  SELECT f.id, f.bout_order, f.scheduled_rounds,
         (f.winner_id IS NOT NULL OR f.method IS NOT NULL) AS resuelto,
         lv.state, lv.status_name, lv.status_detail, lv.period,
         rf.name AS rojo, bf.name AS azul,
         (SELECT COUNT(*) FROM live_fight_stat_samples s
           WHERE s.fight_id = f.id)::text AS muestras
  FROM fights f
  LEFT JOIN live_fight_stats lv ON lv.fight_id = f.id
  LEFT JOIN fighters rf ON rf.id = f.fighter_red_id
  LEFT JOIN fighters bf ON bf.id = f.fighter_blue_id
  WHERE f.event_id = $1
    AND f.status IS DISTINCT FROM 'cancelled'
  ORDER BY f.bout_order DESC NULLS LAST, f.id`;

// [n-7] EL PULSO: las muestras de la última hora, una a una (unas 150 con un
// asalto rodando cada 24 s). Se agrupan por minuto en `construirPulso`, que es
// pura y se prueba sin base. Solo se pide con la ventana abierta.
const PULSO_SQL = `
  SELECT s.fight_id, s.sampled_at, s.state, s.status_name, s.status_detail, s.period
  FROM live_fight_stat_samples s
  JOIN fights f ON f.id = s.fight_id
  WHERE f.event_id = $1
    AND s.sampled_at > NOW() - INTERVAL '60 minutes'
  ORDER BY s.sampled_at`;

type FilaNoche = {
  id: number;
  bout_order: number | null;
  scheduled_rounds: number | null;
  resuelto: boolean | null;
  state: string | null;
  status_name: string | null;
  status_detail: string | null;
  period: number | null;
  rojo: string | null;
  azul: string | null;
  muestras: string;
};

export type FilaPulso = {
  fight_id: number;
  sampled_at: string | Date;
  state: string | null;
  status_name: string | null;
  status_detail: string | null;
  period: number | null;
};

function aIso(v: string | Date | null): string | null {
  if (v == null) return null;
  return (v instanceof Date ? v : new Date(v)).toISOString();
}

/**
 * La velada que toca vigilar: la más cercana en el tiempo, mirando un día atrás
 * y dos adelante. El día atrás no es capricho: a las 02:00 de la madrugada la
 * velada "de ayer" sigue siendo la de ahora, y ese es justo el momento en que
 * alguien abre este panel.
 */
async function eventoDeAhora(): Promise<FilaEvento | null> {
  const filas = await sql<FilaEvento>(EVENTO_SQL);
  return filas[0] ?? null;
}

export async function obtenerDirecto(): Promise<Directo> {
  const ahora = new Date();
  const generadoUtc = ahora.toISOString();
  const ev = await eventoDeAhora();

  if (!ev) {
    return {
      nivel: "sin-velada", generadoUtc, ventanaAbierta: false, asaltoRodando: false,
      evento: null, grabacion: null, enCurso: null, resultados: null,
      parte: ["No hay ninguna velada cerca. Nada que vigilar."],
      terminada: false, decision: null, noche: [], pulso: null,
    };
  }

  const primero = ev.early_prelims_time ?? ev.prelims_time ?? ev.start_time;
  const primeroMs = primero ? new Date(primero).getTime() : null;
  const estelarMs = ev.start_time ? new Date(ev.start_time).getTime() : primeroMs;

  const abre = primeroMs != null ? primeroMs - APERTURA_VENTANA_MIN * 60_000 : null;
  const cierra = estelarMs != null ? estelarMs + CIERRE_VENTANA_H * 3_600_000 : null;
  const ventanaAbierta =
    abre != null && cierra != null && ahora.getTime() >= abre && ahora.getTime() <= cierra;
  const yaTermino = cierra != null && ahora.getTime() > cierra;

  // Todas a la vez: son independientes y el panel se refresca cada 15 s
  // durante una velada. En serie, una ida y vuelta a Neon por consulta.
  // [n-7] Cinco con la ventana cerrada y seis con ella abierta: el pulso de la
  // última hora solo se pide cuando puede haber algo que enseñar.
  const [[gr], [vivas], [res], [curso], filasNoche, filasPulso] = await Promise.all([
    sql<FilaGrabacion>(GRABACION_SQL, [ev.id]),
    sql<{ n: string }>(VIVAS_SQL, [ev.id]),
    sql<FilaResultados>(RESULTADOS_SQL, [ev.id]),
    sql<FilaEnCurso>(EN_CURSO_SQL, [ev.id]),
    sql<FilaNoche>(NOCHE_SQL, [ev.id]),
    ventanaAbierta ? sql<FilaPulso>(PULSO_SQL, [ev.id]) : Promise.resolve(null),
  ]);

  const muestras = Number(gr?.muestras ?? 0);
  const ultimaIso = aIso(gr?.ultima ?? null);
  const silencioSegundos =
    ultimaIso == null ? null : Math.floor((ahora.getTime() - new Date(ultimaIso).getTime()) / 1000);
  const ritmo = Number(gr?.ritmo ?? 0);

  const grabacion: Grabacion = {
    muestras,
    peleasConPelicula: Number(gr?.peleas ?? 0),
    filasVivas: Number(vivas?.n ?? 0),
    ultimaEscrituraUtc: ultimaIso,
    silencioSegundos,
    ritmo5min: ritmo,
  };

  // El mismo criterio que usa el escritor para grabar (`live_stats.py:117`).
  // Que el panel y el escritor juzguen igual es todo el arreglo de G4 y G5.
  const asaltoRodando = curso?.state === "in" && (curso?.period ?? 0) >= 1;
  const vivaIso = aIso(curso?.updated_at ?? null);
  const silencioVivasSegundos =
    vivaIso == null ? null : Math.floor((ahora.getTime() - new Date(vivaIso).getTime()) / 1000);

  const faltanSegundos =
    primeroMs == null ? null : Math.round((primeroMs - ahora.getTime()) / 1000);
  const combatesTotales = Number(res?.total ?? 0);
  const combatesSellados = Number(res?.sellados ?? 0);

  // [n-7] ¿Se está esperando a ESPN? «End R» del último asalto programado (la
  // decisión) o [b-ko-rojo] un «End R» intermedio que dura más que el descanso
  // (el resultado de un KO). `queSeEspera` es el mismo criterio del pulso.
  let decision: Decision | null = null;
  // [e-umbral] Or the break: an «End R» that is not the last one, within DESCANSO_S.
  let descanso: { asalto: number; segundos: number } | null = null;
  // [directo-fase] Or the KO's stop: the same «End R» with time on the clock.
  let parada: { asalto: number; reloj: string; segundos: number } | null = null;
  if (curso) {
    const desdeIso = aIso(curso.desde_detalle) ?? ultimaIso;
    const esperaSegundos =
      desdeIso == null ? null : Math.floor((ahora.getTime() - new Date(desdeIso).getTime()) / 1000);
    const fila = { ...curso, asaltosProgramados: curso.scheduled_rounds };
    if (esperaSegundos != null && enDescanso(fila, esperaSegundos)) {
      descanso = { asalto: curso.period ?? 0, segundos: esperaSegundos };
    }
    // [directo-fase] R2: a held stop needs 90 s without a sample of this fight,
    // up to the writer's last pass, and the live row fresh.
    const sostenida = paradaSostenida(ahora.getTime(), aIso(curso.ultima_muestra), vivaIso);
    if (esperaSegundos != null && enParadaConReloj(fila, esperaSegundos, sostenida)) {
      parada = { asalto: curso.period ?? 0, reloj: (curso.display_clock ?? "").trim(), segundos: esperaSegundos };
    }
    const espera = queSeEspera(fila, esperaSegundos, sostenida);
    if (espera) {
      decision = {
        numero: null,
        rojo: curso.rojo,
        azul: curso.azul,
        asalto: curso.period ?? 0,
        asaltosProgramados: curso.scheduled_rounds ?? 0,
        desdeUtc: desdeIso,
        esperaSegundos,
        espera,
        finDelCombate: esFinDelCombate(curso),
      };
    }
  }

  const noche: CombateNoche[] = (filasNoche ?? []).map((f, i) => {
    const estado = estadoCombate({ ...f, resuelto: f.resuelto === true, asaltosProgramados: f.scheduled_rounds });
    return {
      numero: i + 1,
      fightId: f.id,
      rojo: f.rojo,
      azul: f.azul,
      // [b-ko-rojo] El combate parado esperando el resultado no está rodando.
      estado: estado === "live" && decision && f.id === curso?.fight_id ? "wait" : estado,
      muestras: Number(f.muestras ?? 0),
    };
  });
  const numeroDe = new Map(noche.map((c) => [c.fightId, c.numero]));
  const numeroEnCurso = curso?.fight_id != null ? numeroDe.get(curso.fight_id) ?? null : null;
  if (decision) decision.numero = numeroEnCurso;

  const { nivel, parte } = decidir({
    ventanaAbierta, yaTermino, muestras, ritmo, silencioSegundos,
    faltanSegundos, asaltoRodando, silencioVivasSegundos,
    combatesTotales, combatesResueltos: combatesSellados,
    decision: decision
      ? {
          esperaSegundos: decision.esperaSegundos,
          etiqueta: etiquetaCombate(decision.numero, decision.rojo, decision.azul),
          asalto: decision.asalto,
          asaltosProgramados: decision.asaltosProgramados,
          espera: decision.espera,
          finDelCombate: decision.finDelCombate,
        }
      : null,
    descanso,
    parada,
  });

  const programados = new Map((filasNoche ?? []).map((f) => [f.id, f.scheduled_rounds ?? null]));
  const pulso = filasPulso ? construirPulso(filasPulso, ahora.getTime(), numeroDe, programados) : null;

  return {
    nivel, generadoUtc, ventanaAbierta, asaltoRodando,
    terminada: yaTermino || cartelSellado(combatesTotales, combatesSellados),
    decision, noche, pulso,
    evento: {
      id: ev.id,
      nombre: ev.name ?? `Evento ${ev.id}`,
      primerCombateUtc: aIso(primero),
      estelarUtc: aIso(ev.start_time),
      faltanSegundos,
    },
    grabacion,
    enCurso: curso
      ? {
          rojo: curso.rojo, azul: curso.azul, detalle: curso.status_detail,
          asalto: curso.period, reloj: curso.display_clock,
          estado: curso.state, numero: numeroEnCurso,
        }
      : null,
    resultados: {
      total: combatesTotales,
      conGanador: Number(res?.ganador ?? 0),
      conMetodo: Number(res?.metodo ?? 0),
      sellados: combatesSellados,
    },
    parte,
  };
}

/**
 * El veredicto. Vive separado y sin tocar la base para poder probarlo entero
 * sin Postgres: son las ramas que sólo se ejercitan una noche a la semana, y
 * esas son justo las que nadie prueba nunca.
 *
 * LA REGLA QUE LO ORDENA TODO, y que faltaba: **el panel y el escritor tienen
 * que juzgar con el mismo criterio**. El escritor solo graba con un asalto
 * rodando (`live_stats.py:117`, `period >= 1`); el panel leía cualquier
 * contador parado como avería. De ahí los ~202 min de rojo falso por velada.
 *
 * Así que primero se pregunta si hay alguien peleando, y sólo entonces se
 * exige que el contador suba.
 */
export function decidir(d: {
  ventanaAbierta: boolean;
  yaTermino: boolean;
  muestras: number;
  ritmo: number;
  silencioSegundos: number | null;
  /** Segundos hasta el primer combate. Negativo si ya empezó. */
  faltanSegundos?: number | null;
  /** Hay un asalto rodando AHORA. Mismo criterio que el escritor. */
  asaltoRodando?: boolean;
  /**
   * Segundos desde que el bucle tocó una fila viva por última vez. Es el pulso
   * que sigue latiendo entre combates, cuando ya no se escriben muestras: en
   * los paseíllos ESPN da `state='in'` con `period=0` y el bucle sí escribe.
   */
  silencioVivasSegundos?: number | null;
  /**
   * Combates del cartel y cuántos están resueltos, contados UNO A UNO (con
   * ganador o con método). Detecta el final por DATO.
   */
  combatesTotales?: number;
  combatesResueltos?: number;
  /**
   * [n-7] ESPN dio «End R» del último asalto programado y aún no el «Final».
   * Con esto el panel deja de exigir muestras: nadie pelea, se espera a los
   * jueces. `esperaSegundos` cuenta desde que acabó el asalto.
   * [b-ko-rojo] O un «End R» intermedio que ya dura más que el descanso: se
   * espera el resultado (`espera: "resultado"`). Quien lo construye decide
   * con `queSeEspera`, que lleva el techo de RESULTADO_MAX_MINUTOS.
   */
  decision?: {
    esperaSegundos: number | null;
    /** «Combate 3 · Andrusca vs Osmanli». */
    etiqueta: string;
    asalto: number;
    asaltosProgramados: number;
    /** Por defecto, la decisión. */
    espera?: Espera;
    /** [b-ko-rojo rev] ESPN ya dio el combate por acabado (STATUS_END_OF_FIGHT). */
    finDelCombate?: boolean;
  } | null;
  /**
   * [e-umbral] ESPN está en el «End R» de un asalto que no es el último y aún
   * dentro del descanso (`enDescanso`). En el descanso no entra nada nuevo: el
   * silencio no es una avería.
   */
  descanso?: { asalto: number; segundos: number } | null;
  /**
   * [directo-fase] ESPN está en el «End R» de un asalto que no es el último con
   * tiempo en el reloj (`enParadaConReloj`): casi siempre un KO esperando el
   * «Final». Sin ámbar solo si la fila viva también está fresca.
   */
  parada?: { asalto: number; reloj: string; segundos: number } | null;
}): { nivel: NivelDirecto; parte: string[] } {
  const {
    ventanaAbierta, muestras, ritmo, silencioSegundos,
    faltanSegundos = null,
    asaltoRodando = false,
    silencioVivasSegundos = null,
    combatesTotales = 0,
    combatesResueltos = 0,
    decision = null,
    descanso = null,
    parada = null,
  } = d;

  // El cartel está entero aunque el reloj de la ventana siga abierto. Es el
  // mismo principio que rige este panel —medir por dato, no por reloj—
  // aplicado también al final: sin esto, una velada perfecta seguía en rojo
  // las horas que quedaban de ventana.
  //
  // Por qué se cuenta combate a combate y por qué el `total > 0`, con los
  // números medidos que lo justifican: en `cartelSellado`, ahí abajo. La regla
  // vive escrita UNA sola vez porque la página pinta con ella el tono de la
  // fila «Combates sellados», y tener dos copias fue exactamente lo que dejó
  // esa fila en gris mientras esta línea daba la velada por cerrada.
  const yaTermino =
    d.yaTermino || cartelSellado(combatesTotales, combatesResueltos);

  if (yaTermino) {
    if (muestras >= MUESTRAS_EXITO) {
      return { nivel: "grabada", parte: [`Velada terminada y grabada: ${muestras} muestras. Salió bien.`] };
    }
    if (muestras >= MUESTRAS_PERDIDA) {
      return { nivel: "atencion", parte: [`Velada terminada, grabada a medias: ${muestras} muestras (la referencia buena son ${MUESTRAS_EXITO}).`] };
    }
    return { nivel: "perdiendose", parte: [`Velada terminada y PERDIDA: sólo ${muestras} muestras. Hay que averiguar en qué eslabón se cortó.`] };
  }

  if (!ventanaAbierta) {
    return { nivel: "esperando", parte: ["La velada no ha empezado. Nada que grabar todavía."] };
  }

  // Ventana abierta: aquí es donde este panel se gana el sueldo.

  // ── ¿Hay alguien peleando? ──────────────────────────────────────────────
  // Es la pregunta que separa "no entra dato" de "no hay dato que entrar", y
  // es la que faltaba. Sin ella, los paseíllos y los huecos entre combates se
  // leían como avería.
  if (!asaltoRodando) {
    // El pulso: entre combates ya no se escriben muestras, pero el bucle sí
    // sigue tocando la fila viva mientras ESPN dé `state='in'` (paseíllos).
    // Se prefiere ese pulso al de las muestras, que aquí está parado a propósito.
    const pausa = silencioVivasSegundos ?? silencioSegundos;

    if (pausa != null && pausa > PAUSA_ESPERADA_MAX_S) {
      // Aquí SÍ. Ninguna pausa legítima dura tanto: si el bucle hubiera muerto
      // durante los paseíllos, callar sin este límite dejaría el panel en verde
      // el resto de la noche. Es el punto ciego que crea cualquier silencio, y
      // se cierra con retraso a propósito: 25 min de espera valen menos que
      // once gritos en falso.
      return {
        nivel: "perdiendose",
        parte: [
          `Nadie está peleando y el bucle lleva ${Math.floor(pausa / 60)} min sin tocar nada.`,
          `Entre combates es normal que el contador se pare, pero no más de ${Math.floor(PAUSA_ESPERADA_MAX_S / 60)} min.`,
          "Mira si el bucle tiene runs vivos. Si el vigilante está en rojo, él ya está relanzando.",
        ],
      };
    }

    if (muestras === 0) {
      // Arranque de la velada. La ventana se abre 20 min antes y ESPN tarda
      // otro cuarto de hora en llegar a R1: cero muestras aquí es lo normal.
      const dentroDeLaGracia = faltanSegundos != null && faltanSegundos > -GRACIA_ARRANQUE_S;
      if (dentroDeLaGracia) {
        return {
          nivel: "esperando",
          parte: [
            "La velada está a punto de empezar y todavía no hay nada que grabar.",
            "ESPN tarda un cuarto de hora en pasar de las presentaciones al primer asalto.",
          ],
        };
      }
      return {
        nivel: "perdiendose",
        parte: [
          "La velada está en marcha y NO se ha escrito ni una muestra.",
          "La franja roja de la portada estará encendida igual: se enciende por reloj, no por datos.",
          "Mira si el bucle tiene runs vivos antes de tocar nada. Si el vigilante está en rojo, él ya está relanzando.",
        ],
      };
    }

    return {
      nivel: "pausa",
      parte: [
        `Entre combates: ${muestras} muestras grabadas y nadie peleando ahora mismo.`,
        "Que el contador esté parado es lo normal aquí. Vuelve a subir con el primer asalto.",
      ],
    };
  }

  // ── Hay un asalto rodando: el contador TIENE que subir ───────────────────
  if (muestras === 0) {
    return {
      nivel: "perdiendose",
      parte: [
        "Hay un asalto rodando y NO se ha escrito ni una muestra.",
        "La franja roja de la portada estará encendida igual: se enciende por reloj, no por datos.",
        "Mira si el bucle tiene runs vivos antes de tocar nada. Si el vigilante está en rojo, él ya está relanzando.",
      ],
    };
  }

  // ── [n-7] El último asalto acabó y se espera a los jueces ───────────────
  // ESPN deja `state='in'` con «End R3» hasta que publica el «Final», y eso
  // tardó 12 min 33 s en la 1105. Nadie pelea: no se exigen muestras. Lo que
  // sí se vigila es que el bucle siga vivo (la misma pausa máxima que entre
  // combates) y que la espera no se alargue más de lo medido.
  // [b-ko-rojo] Tras un KO ESPN también se queda en un «End R» (el del asalto
  // del KO) hasta el «Final»: 213 s en el combate 6 de la 1105. Es la misma
  // espera, con otro nombre: no hay jueces, falta el resultado.
  if (decision) {
    const falta = FALTA[decision.espera ?? "decision"];
    const pulso = silencioVivasSegundos ?? silencioSegundos;
    const fin = `${decision.etiqueta}: fin del R${decision.asalto} de ${decision.asaltosProgramados}`;
    if (pulso != null && pulso > PAUSA_ESPERADA_MAX_S) {
      return {
        nivel: "perdiendose",
        parte: [
          `${fin} y el bucle lleva ${Math.floor(pulso / 60)} min sin tocar nada.`,
          `Esperar ${falta} es normal, pero no más de ${Math.floor(PAUSA_ESPERADA_MAX_S / 60)} min.`,
          "Mira si el bucle tiene runs vivos. Si el vigilante está en rojo, él ya está relanzando.",
        ],
      };
    }
    const espera = decision.esperaSegundos ?? silencioSegundos;
    if (espera != null && espera > ESPERA_DECISION_MAX_S) {
      return {
        nivel: "atencion",
        parte: [
          `${fin} hace ${duracion(espera)} y ESPN sigue sin dar el resultado.`,
          `Pasados ${Math.floor(ESPERA_DECISION_MAX_S / 60)} min ya no es la espera normal: mira ESPN por si ${falta} ya salió y no ha llegado.`,
        ],
      };
    }
    if (decision.espera === "resultado" && decision.finDelCombate) {
      return {
        nivel: "decision",
        parte: [
          `${fin}${espera != null ? ` hace ${duracion(espera)}` : ""}.`,
          "ESPN ya da el combate por acabado: el resultado suele llegar en menos de un minuto (19 casos medidos, ninguno de más de 68 s), y mientras tanto no hay nada que hacer.",
        ],
      };
    }
    // [b-ko-rojo rev] Un «End R» intermedio de más de un minuto NO es siempre
    // un KO: 226 de 307 descansos medidos (74 %) tardan más de 60 s en dar el
    // asalto siguiente (mediana 73 s). No se da nada por hecho, y la placa ya
    // dice la hora: aquí va la explicación, una sola vez.
    if (decision.espera === "resultado") {
      return {
        nivel: "decision",
        parte: [
          `${fin}${espera != null ? ` hace ${duracion(espera)}` : ""}.`,
          "O el descanso se alarga más de lo normal o ha sido KO o sumisión y ESPN aún no ha dado el resultado. En los dos casos no hay nada que hacer.",
          `Si pasan ${RESULTADO_MAX_MINUTOS} min así, deja de contar como espera y se vuelve a exigir dato.`,
        ],
      };
    }
    return {
      nivel: "decision",
      parte: [
        `${fin}${espera != null ? ` hace ${duracion(espera)}` : ""}.`,
        "ESPN puede tardar más de 10 min en publicar una decisión (medido el 5-dic: 12 min 33 s), y mientras tanto no hay nada que hacer.",
        `Si pasan ${Math.floor(ESPERA_DECISION_MAX_S / 60)} min sin resultado, se pone en ámbar y conviene mirar ESPN.`,
      ],
    };
  }

  // [e-umbral] El descanso (hasta DESCANSO_S): ESPN no manda nada nuevo y el
  // escritor no graba. Sin esto, el silencio de más de 60 s lo ponía en ámbar.
  if (descanso) {
    return {
      nivel: "grabando",
      parte: [
        `Descanso tras el R${descanso.asalto}: ESPN dio el fin del asalto hace ${duracion(descanso.segundos)}.`,
        `En el descanso no entra nada nuevo y el contador se para. Si pasan ${duracion(DESCANSO_S)} sin el R${descanso.asalto + 1}, deja de ser descanso.`,
      ],
    };
  }

  // [directo-fase] Codex review (R3, 2nd pass): a mid-round «End R» with time on
  // the clock is almost always a KO waiting for the «Final» (49 measured: 71 %
  // took more than 60 s, median 123 s). The writer upserts the live row and
  // inserts the sample in the same transaction, deduped on clock and stats: with
  // the row fresh, the silent samples are a frozen ESPN, not a dead recording.
  if (parada && silencioVivasSegundos != null && silencioVivasSegundos <= SILENCIO_RARO_S) {
    return {
      nivel: "grabando",
      parte: [
        `ESPN paró el R${parada.asalto} con ${parada.reloj} en el reloj hace ${duracion(parada.segundos)}: suele ser un KO o una sumisión que aún no ha dado por acabada.`,
        `El bucle sigue vivo (última pasada hace ${duracion(silencioVivasSegundos)}) y no entra nada nuevo porque ESPN no cambia. Si pasan ${duracion(DESCANSO_S)}, se espera el resultado.`,
      ],
    };
  }

  if (ritmo === 0) {
    return {
      nivel: "perdiendose",
      parte: [
        `Hay un asalto rodando y ${muestras} muestras, pero el ritmo es CERO: grabó un rato y se paró.`,
        "Un total que no crece es un total muerto.",
      ],
    };
  }
  if (silencioSegundos != null && silencioSegundos > SILENCIO_MALO_S) {
    return { nivel: "perdiendose", parte: [`Sin escribir desde hace ${Math.floor(silencioSegundos / 60)} min con un asalto rodando. Ha dejado de entrar dato.`] };
  }
  if (silencioSegundos != null && silencioSegundos > SILENCIO_RARO_S) {
    return { nivel: "atencion", parte: [`Última escritura hace ${silencioSegundos} s, y debería escribir cada 20 s. Vigílalo.`] };
  }
  return { nivel: "grabando", parte: [`Grabando: ${ritmo} muestras en los últimos 5 minutos. No hay nada que hacer.`] };
}

/**
 * ¿Está el cartel entero? UNA regla, y hasta ahora se preguntaba de tres formas
 * distintas: el veredicto miraba el MAYOR de los dos contadores, el tono de la
 * página miraba sólo el ganador con un `===`, y el despacho de terminal hacía lo
 * mismo con un `==`. Es exactamente cómo nació el fallo de los umbrales
 * duplicados que documenta `app/directo/page.tsx` («había dos copias del mismo
 * número y sólo se corregía una»): con una sola copia, el panel ya no puede
 * contradecirse consigo mismo.
 *
 * Un combate está resuelto si tiene ganador O método: un empate o un
 * no-contest tienen método y NO tienen ganador, y el método tarda horas en
 * llegar (medido en el 1087: ganador en los doce a las 02:39, método del
 * primer combate a las 05:50). [codex 7-dic] Y se cuenta COMBATE A COMBATE
 * (RESULTADOS_SQL, `sellados`): antes se tomaba el mayor de los dos contadores
 * sueltos, y con un combate de cada tipo daba 1 de 2.
 *
 * El `total > 0` es el guardarraíl del 0 >= 0: una velada sin cartel cargado no
 * está "completa", está vacía.
 */
export function cartelSellado(total: number, resueltos: number): boolean {
  return total > 0 && resueltos >= total;
}

/**
 * [n-7] Una duración en cristiano y TRUNCADA (`Math.floor`), como el resto de
 * `decidir()` y el `hace()` del despacho: 286 s son «4 min 46 s».
 */
export function duracion(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

/** El apellido de un luchador para una línea corta: todo menos el nombre de pila. */
export function apellido(nombre: string | null): string {
  if (!nombre) return "?";
  const partes = nombre.trim().split(/\s+/);
  return partes.length > 1 ? partes.slice(1).join(" ") : partes[0];
}

/** «Combate 3 · Andrusca vs Osmanli». */
export function etiquetaCombate(numero: number | null, rojo: string | null, azul: string | null): string {
  const quien = `${apellido(rojo)} vs ${apellido(azul)}`;
  return numero != null ? `Combate ${numero} · ${quien}` : quien;
}

type FilaEspn = {
  state: string | null;
  status_name: string | null;
  status_detail: string | null;
  period: number | null;
  asaltosProgramados: number | null;
  /** ESPN's clock («4:34», «0:01», «-»). Optional: only the break reads it (enDescanso). */
  display_clock?: string | null;
};

/**
 * [n-7] ¿ESPN está en el «End R» del ÚLTIMO asalto programado? Es la espera de
 * la decisión: el combate ha terminado pero el «Final» aún no ha llegado.
 * Un «End R2» de un combate a tres asaltos es el descanso, no la espera. Sin
 * saber a cuántos asaltos es, no se inventa: no.
 */
export function esFinDelUltimoAsalto(f: FilaEspn): boolean {
  if (f.state !== "in" || f.period == null || f.period < 1) return false;
  if (f.asaltosProgramados == null || f.asaltosProgramados < 1) return false;
  if (!esFinDeAsalto(f) || f.period < f.asaltosProgramados) return false;
  // [directo-fase] Like the despacho (comun.py, 9bafe10): with a status_name the
  // round decides; in an old row without one, the round in the text must too.
  if (f.status_name != null) return true;
  const m = /^End (?:of )?R(?:ound)?\s*(\d+)$/i.exec((f.status_detail ?? "").trim());
  return m != null && Number(m[1]) >= f.asaltosProgramados;
}

/**
 * ESPN da «End R{n}». Si no es el último asalto, suele ser el minuto de
 * descanso; pero un KO también se queda en «End R2» hasta el «Final» (1105,
 * combate 6: 17:13:56Z → 17:17:29Z). En el pulso, un hueco tras esto es
 * «esperando el resultado», no un bucle caído.
 *
 * Y STATUS_END_OF_FIGHT con `state='in'` (detalle «Final») cuenta igual: es el
 * paso de ESPN entre el «End R» y el STATUS_FINAL (1105, combates 9 y 10: 43 s
 * los dos; 19 casos en toda la base a 6-dic, ninguno de más de 68 s).
 */
function esFinDeAsalto(f: Pick<FilaEspn, "state" | "status_name" | "status_detail">): boolean {
  if (f.state !== "in") return false;
  if (esFinDelCombate(f)) return true;
  // [directo-fase] Like the despacho (comun.py, 9bafe10): with a status_name it
  // decides; the text («End R3», «End of Round 3») only in old rows without one.
  if (f.status_name != null) return f.status_name === "STATUS_END_OF_ROUND";
  return /^End (of )?R(ound)?\s*\d/i.test((f.status_detail ?? "").trim());
}

/** ESPN ya da el combate por acabado (STATUS_END_OF_FIGHT) pero aún no el STATUS_FINAL. */
function esFinDelCombate(f: Pick<FilaEspn, "state" | "status_name">): boolean {
  return f.state === "in" && f.status_name === "STATUS_END_OF_FIGHT";
}

/**
 * [b-ko-rojo] ¿Qué se espera de ESPN con este combate parado? EL MISMO
 * CRITERIO QUE EL PULSO (`construirPulso`), para que el veredicto y el dibujo
 * no se contradigan:
 *
 *   «End R» del último asalto ....... la decisión, dure lo que dure (el ámbar
 *                                      de los 15 min lo pone `decidir`)
 *   STATUS_END_OF_FIGHT intermedio ... el resultado (ESPN ya dio el combate
 *                                      por acabado), sin techo, como el pulso
 *   otro «End R» intermedio .......... el resultado, pero solo si ya dura más
 *                                      que el descanso (DESCANSO_S) y no más que
 *                                      RESULTADO_MAX_MINUTOS; puede ser también
 *                                      un descanso que se alarga (ver DESCANSO_S)
 *
 * El descanso es un asalto más (`null`, ver `enDescanso`): el escritor vuelve a grabar
 * con el siguiente. Pasado el techo tampoco es espera (`null`): es un hueco de
 * verdad y `decidir` vuelve a exigir dato, como el pulso pasa a «sin muestras».
 * Sin saber cuánto dura, no se inventa: `null`.
 *
 * [directo-fase] R4, the same rule as the despacho (comun.py): past DESCANSO_S
 * that intermediate «End R» is the result only with the clock run out (R1) or a
 * held stop (R2, `sostenida`: see `paradaSostenida`). 12872's false «End R2»
 * with the clock still running down (they kept fighting) is no wait. Without a
 * clock (the pulse, old rows) it counts as run out, as before.
 */
export function queSeEspera(f: FilaEspn, esperaSegundos: number | null, sostenida = false): Espera | null {
  if (esFinDelUltimoAsalto(f)) return "decision";
  if (!esFinDeAsalto(f) || f.period == null || f.period < 1) return null;
  if (esFinDelCombate(f)) return "resultado";
  if (esperaSegundos == null) return null;
  if (esperaSegundos <= DESCANSO_S || esperaSegundos > RESULTADO_MAX_S) return null;
  return relojAgotado(f.display_clock) || (sostenida && relojConTiempo(f.display_clock)) ? "resultado" : null;
}

/**
 * [e-umbral] ¿El descanso entre dos asaltos? Un «End R» que no es el del último
 * asalto ni STATUS_END_OF_FIGHT, que dura DESCANSO_S como mucho. Sin saber
 * cuánto dura, no; con una duración negativa, tampoco.
 *
 * [directo-fase] Y solo con el reloj agotado (≤ 0:01) o vacío («-», sin reloj):
 * las 54 «End» falsas medidas (12872: «End R2 · 4:34» y el reloj siguió
 * bajando) tenían tiempo en el reloj, y una campana de verdad no. La misma
 * regla que el despacho (comun.py).
 */
export function enDescanso(f: FilaEspn, esperaSegundos: number | null): boolean {
  if (esperaSegundos == null || esperaSegundos < 0 || f.period == null || f.period < 1) return false;
  if (!esFinDeAsalto(f) || esFinDelCombate(f) || esFinDelUltimoAsalto(f)) return false;
  if (!relojAgotado(f.display_clock)) return false;
  return esperaSegundos <= DESCANSO_S;
}

/**
 * [directo-fase] The other side of `enDescanso`: an «End R» that is not the last
 * one nor STATUS_END_OF_FIGHT, with time on the clock (the KO: «End R2 · 0:59»),
 * up to DESCANSO_S (from there `queSeEspera` already waits for the result).
 * ESPN freezes until the «Final» and the writer dedups, so samples go silent
 * while the writer is alive. `decidir` only spares the amber if the live row is
 * fresh too.
 *
 * [directo-fase] Codex review (R3, 3rd pass): and only if the stop is HELD
 * (`sostenida`, see `paradaSostenida`). 12872's false «End R2» (4:34 → 3:33 →
 * 3:02, they kept fighting) had samples coming in and a fresh row: it is no stop.
 */
export function enParadaConReloj(f: FilaEspn, esperaSegundos: number | null, sostenida: boolean): boolean {
  if (!sostenida) return false;
  if (esperaSegundos == null || esperaSegundos < 0 || f.period == null || f.period < 1) return false;
  if (!esFinDeAsalto(f) || esFinDelCombate(f) || esFinDelUltimoAsalto(f)) return false;
  if (!relojConTiempo(f.display_clock)) return false;
  return esperaSegundos <= DESCANSO_S;
}

/**
 * [directo-fase] R2, the same rule as the despacho (comun.py): an «End R» with
 * time on the clock is a held stop (a KO waiting for the «Final», no amber) only
 * if NO new sample of that fight has come in for PARADA_SOSTENIDA_S and the live
 * row is fresh (the writer rewrites `updated_at` on every pass even when nothing
 * changes). The hold is measured up to min(now, last pass), as `heldUntil` /
 * `stoppageHeld` in lib/live-event.ts: if the writer goes quiet, no held stop,
 * the amber shows. Without either timestamp, no.
 */
export function paradaSostenida(
  ahoraMs: number,
  ultimaMuestraIso: string | null,
  ultimaPasadaIso: string | null,
): boolean {
  if (ultimaMuestraIso == null || ultimaPasadaIso == null) return false;
  const muestra = Date.parse(ultimaMuestraIso);
  const pasada = Date.parse(ultimaPasadaIso);
  if (Number.isNaN(muestra) || Number.isNaN(pasada)) return false;
  if (ahoraMs - pasada > SILENCIO_RARO_S * 1000) return false;
  return Math.min(ahoraMs, pasada) - muestra >= PARADA_SOSTENIDA_S * 1000;
}

/**
 * [directo-fase] R1, the same rule as the despacho (comun.py): ESPN's clock has
 * run out when it is empty/None, «-», or a readable m:ss at 0:01 or less. An
 * UNREADABLE clock («N/A», «--:--») has not: it counts as time left, so odd
 * data never switches the amber off.
 */
function relojAgotado(reloj: string | null | undefined): boolean {
  const r = reloj?.trim() ?? "";
  if (r === "" || r === "-") return true;
  const m = /^(\d+):(\d\d)$/.exec(r);
  return m != null && Number(m[1]) * 60 + Number(m[2]) <= 1;
}

/**
 * [directo-fase] R2, as the despacho's parada_sostenida (comun.py): a stop needs a
 * READABLE m:ss above 0:01. An unreadable clock («N/A», «--:--») is neither run
 * out (R1) nor a stop: no wait and no stop, so the amber shows.
 */
function relojConTiempo(reloj: string | null | undefined): boolean {
  const m = /^(\d+):(\d\d)$/.exec(reloj?.trim() ?? "");
  return m != null && Number(m[1]) * 60 + Number(m[2]) > 1;
}

/** [n-7] El cuadro de «La noche» de un combate. */
export function estadoCombate(f: FilaEspn & { resuelto: boolean }): EstadoCombate {
  if (f.resuelto || f.state === "post") return "fin";
  if (esFinDelUltimoAsalto(f) || esFinDelCombate(f)) return "wait";
  if (f.state === "in" && (f.period ?? 0) >= 1) return "live";
  return "pend";
}

/**
 * Cuánto llevaba rodando el R1 según el reloj de ESPN («R1, 4:44» = 16 s; los
 * asaltos son de 5 min). Sin reloj legible («R1, -»), 0: no se inventa.
 */
function segundosDelR1(detalle: string | null): number {
  const m = /^R1,\s*(\d+):(\d{2})/.exec(detalle ?? "");
  if (!m) return 0;
  return Math.max(0, 300 - (Number(m[1]) * 60 + Number(m[2])));
}

// Un hueco son tres minutos seguidos sin muestras: el descanso entre asaltos
// (1 min) puede dejar un minuto vacío suelto y eso no es ningún hueco.
const HUECO_MIN_MINUTOS = 3;

// [Codex 7-dic] Lo más que se rotula «esperando el resultado» tras un «End R»
// que no es el último. Medido en toda la base el 7-dic (716 «End R»
// intermedios de 253 combates): hasta la muestra siguiente, nunca más de
// 250 s (13328, KO en el R1). Si el grabador se cae en un descanso, el hueco
// entero no puede pasar por la espera de un KO: pasado el techo, «sin muestras».
const RESULTADO_MAX_MINUTOS = 5;
const RESULTADO_MAX_S = RESULTADO_MAX_MINUTOS * 60;

// [b-ko-rojo] El dueño eligió el minuto del reglamento: un «End R» intermedio
// de hasta 60 s era el descanso y el combate seguía; lo que durara más contaba
// como espera. 🪤 El descanso que VE ESPN dura más: medido el 7-dic, 226 de 307
// (74 %) pasan de 60 s, mediana 73 s, 27 pasan de 2 min. [e-umbral] (el dueño,
// 7-dic): 140 s. Lo mismo en el despacho y el vigía (comun.py, DESCANSO_S). El
// parte de la espera sigue sin dar el KO por hecho («o el descanso se alarga»).
const DESCANSO_S = 140;

/**
 * [n-7] EL PULSO: una barra por minuto de la última hora, con los huecos
 * rotulados por lo que había justo antes. Tras un «Final» es «entre combates»;
 * tras el «End R» del último asalto, «esperando la decisión»; tras otro «End
 * R», «esperando el resultado» (un KO se queda ahí hasta el Final; como mucho
 * RESULTADO_MAX_MINUTOS, y el resto es «sin muestras»); tras cualquier
 * otra cosa (un asalto rodando) es un hueco de verdad, «sin muestras», y no se
 * disfraza de pausa. El hueco del principio de la hora no se rotula: no se
 * sabe qué había antes.
 */
export function construirPulso(
  filas: FilaPulso[],
  ahoraMs: number,
  numeroDe: Map<number, number>,
  programados: Map<number, number | null>,
): Pulso {
  const desdeMs = ahoraMs - 60 * 60_000;
  const barras = new Array<number>(60).fill(0);
  const ultimaDelMinuto = new Array<FilaPulso | null>(60).fill(null);
  const marcas: { min: number; etiqueta: string }[] = [];
  const marcados = new Set<number>();

  const ordenadas = [...filas].sort(
    (a, b) => new Date(a.sampled_at).getTime() - new Date(b.sampled_at).getTime(),
  );
  for (const f of ordenadas) {
    const t = new Date(f.sampled_at).getTime();
    const i = Math.floor((t - desdeMs) / 60_000);
    if (i < 0 || i > 59) continue;
    barras[i] += 1;
    ultimaDelMinuto[i] = f;
    // La marca va en la primera muestra del combate dentro de la hora, pero
    // SOLO si ahí empieza de verdad: un R1 cuyo reloj dice que arrancó dentro
    // de la hora. Un combate que ya iba rodando al abrirse la hora (escena B:
    // el combate 1 estaba en «R3, 1:02» a las 15:10Z) no lleva marca en el
    // minuto 0, que diría que empezó ahí.
    if (f.state === "in" && !marcados.has(f.fight_id)) {
      marcados.add(f.fight_id);
      const n = numeroDe.get(f.fight_id);
      if (n != null && f.period === 1 && t - segundosDelR1(f.status_detail) * 1000 >= desdeMs) {
        marcas.push({ min: i, etiqueta: `C${n}` });
      }
    }
  }

  const zonas: ZonaPulso[] = [];
  let i = 0;
  while (i < 60) {
    if (barras[i] > 0) { i += 1; continue; }
    let j = i;
    while (j < 60 && barras[j] === 0) j += 1;
    const antes = i > 0 ? ultimaDelMinuto[i - 1] : null;
    if (antes && j - i >= HUECO_MIN_MINUTOS) {
      const tipo: ZonaPulso["tipo"] =
        antes.state === "post" ? "entre"
        : esFinDelUltimoAsalto({ ...antes, asaltosProgramados: programados.get(antes.fight_id) ?? null })
          ? "decision"
          : esFinDeAsalto(antes) ? "resultado"
          : "sin-muestras";
      // Tras un «End R» intermedio (no END_OF_FIGHT) la espera del resultado
      // tiene techo: lo que pase de ahí es un hueco de verdad.
      const tope = i + RESULTADO_MAX_MINUTOS;
      if (tipo === "resultado" && !esFinDelCombate(antes) && j > tope) {
        zonas.push({ desde: i, hasta: tope, tipo }, { desde: tope, hasta: j, tipo: "sin-muestras" });
      } else {
        zonas.push({ desde: i, hasta: j, tipo });
      }
    }
    i = j;
  }

  return {
    desdeUtc: new Date(desdeMs).toISOString(),
    hastaUtc: new Date(ahoraMs).toISOString(),
    barras, zonas, marcas,
  };
}

// Al final del fichero: DESCANSO_S y RESULTADO_MAX_S se declaran junto al pulso.
export const UMBRALES = {
  SILENCIO_RARO_S, SILENCIO_MALO_S, MUESTRAS_EXITO, MUESTRAS_PERDIDA,
  PAUSA_ESPERADA_MAX_S, GRACIA_ARRANQUE_S, ESPERA_DECISION_MAX_S,
  DESCANSO_S, RESULTADO_MAX_S, PARADA_SOSTENIDA_S,
};
