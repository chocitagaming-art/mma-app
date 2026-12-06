import {
  construirPulso, decidir, etiquetaCombate, estadoCombate, queSeEspera,
  type CombateNoche, type Directo, type EstadoCombate, type FilaPulso,
} from "@/lib/directo/consulta";
import type { Estado } from "@/lib/estado/consulta";
import { textoSellado } from "@/lib/estado/registro";

import { MUESTRAS_A, MUESTRAS_B, MUESTRAS_D_PREVIAS, type MuestraCruda } from "./muestras-1105";

// [n-7] Las tres escenas de despacho.md con los datos REALES de la 1105, para
// probar y comparar con la maqueta el panel nuevo sin una velada en marcha.
// Las cifras salen de SELECTs del 6-dic-2026 (las mismas de la maqueta):
//   A · sáb 17:35Z, combate 7 en el R2: 213 muestras, 9 en 5 min, la última
//       hace 10 s, 7 peleas con película, 6/14 sellados.
//   B · sáb 16:10Z, combate 3 esperando la decisión: 124 muestras, 1 en 5 min,
//       la última a las 16:05:13Z, 3 peleas con película, 2/14 sellados.
//   C · dom 19:56Z, la velada grabada: 421 muestras, 14/14.
//   D · sáb 17:17:20Z [b-ko-rojo], combate 6 parado en «End R2» tras el KO
//       (17:13:56Z → Final 17:17:29Z): 196 muestras, 5 en 5 min, la última
//       hace 203 s, 6 peleas con película, 5/14 sellados.
// El veredicto NO se escribe a mano: sale de `decidir()`, igual que en la web.

/** Los 14 combates activos en el orden de la noche (bout_order de 14 a 1). */
const CARTEL: [number, string, string, number][] = [
  [22143, "Anvarbek Daniyalbekov", "Robert Bryczek", 44],
  [21253, "Marco Tulio", "JunYong Park", 42],
  [21254, "Pavel Andrusca", "Mehemmedeli Osmanli", 43],
  [21251, "Bruno Silva", "Jafel Filho", 10],
  [21255, "Modestino Rodrigues", "Matthieu Duclos", 41],
  [21792, "Mateusz Rebecki", "Elves Brener", 22],
  [21256, "Abdul Hussein", "Hecher Sosa", 38],
  [21252, "Uran Satybaldiev", "Ivan Gnizditskiy", 18],
  [21250, "Magomed Tuchalov", "Ion Cutelaba", 30],
  [21249, "Mairon Santos", "Akbar Abdullaev", 11],
  [21248, "Levan Chokheli", "Islam Dulatov", 26],
  [21785, "Luke Riley", "Gabriel Santos", 25],
  [21246, "Ian Machado Garry", "Yaroslav Amosov", 30],
  [22315, "Israel Adesanya", "Roman Kopylov", 41],
];
const ESTELAR_5 = new Set([21246, 22315]);

const EVENTO = {
  id: 1105,
  nombre: "UFC Fight Night: Adesanya vs. Kopylov",
  primerCombateUtc: "2026-12-05T15:00:00.000Z",
  estelarUtc: "2026-12-05T18:00:00.000Z",
};

const numeroDe = new Map(CARTEL.map(([id], i) => [id, i + 1]));
const programados = new Map(CARTEL.map(([id]) => [id, ESTELAR_5.has(id) ? 5 : 3]));

function filas(m: MuestraCruda[]): FilaPulso[] {
  return m.map(([fight_id, sampled_at, state, status_name, status_detail, period]) => ({
    fight_id, sampled_at, state, status_name, status_detail, period,
  }));
}

function noche(estados: EstadoCombate[], muestras: number[]): CombateNoche[] {
  return CARTEL.map(([fightId, rojo, azul], i) => ({
    numero: i + 1, fightId, rojo, azul, estado: estados[i], muestras: muestras[i],
  }));
}

const segundos = (desde: string, hasta: string) =>
  Math.floor((Date.parse(hasta) - Date.parse(desde)) / 1000);

export function escenaA(): Directo {
  const ahora = "2026-12-05T17:35:00.000Z";
  const silencio = segundos("2026-12-05T17:34:49.795Z", ahora);
  const estados: EstadoCombate[] = [
    ...Array<EstadoCombate>(6).fill("fin"),
    estadoCombate({ resuelto: false, state: "in", status_name: "STATUS_IN_PROGRESS_2", status_detail: "R2, 3:01", period: 2, asaltosProgramados: 3 }),
    ...Array<EstadoCombate>(7).fill("pend"),
  ];
  const { nivel, parte } = decidir({
    ventanaAbierta: true, yaTermino: false, muestras: 213, ritmo: 9, silencioSegundos: silencio,
    faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora), asaltoRodando: true,
    silencioVivasSegundos: silencio, combatesTotales: 14, combatesResueltos: 6,
  });
  return {
    nivel, parte, generadoUtc: ahora, ventanaAbierta: true, asaltoRodando: true,
    evento: { ...EVENTO, faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora) },
    grabacion: {
      muestras: 213, peleasConPelicula: 7, filasVivas: 7,
      ultimaEscrituraUtc: "2026-12-05T17:34:49.795Z", silencioSegundos: silencio, ritmo5min: 9,
    },
    enCurso: {
      rojo: "Abdul Hussein", azul: "Hecher Sosa", detalle: "R2, 3:01", asalto: 2, reloj: "3:01",
      estado: "in", numero: 7,
    },
    resultados: { total: 14, conGanador: 6, conMetodo: 6, sellados: 6 },
    terminada: false, decision: null,
    noche: noche(estados, [44, 41, 42, 9, 40, 21, 16, 0, 0, 0, 0, 0, 0, 0]),
    pulso: construirPulso(filas(MUESTRAS_A), Date.parse(ahora), numeroDe, programados),
  };
}

export function escenaB(ahora = "2026-12-05T16:10:00.000Z"): Directo {
  const finR3 = "2026-12-05T16:05:13.568Z";
  const silencio = segundos(finR3, ahora);
  const decision = {
    numero: 3, rojo: "Pavel Andrusca", azul: "Mehemmedeli Osmanli", asalto: 3, asaltosProgramados: 3,
    desdeUtc: finR3, esperaSegundos: silencio, espera: "decision" as const,
  };
  const { nivel, parte } = decidir({
    ventanaAbierta: true, yaTermino: false, muestras: 124,
    ritmo: silencio <= 300 ? 1 : 0, silencioSegundos: silencio,
    faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora), asaltoRodando: true,
    silencioVivasSegundos: silencio, combatesTotales: 14, combatesResueltos: 2,
    decision: {
      esperaSegundos: silencio, etiqueta: etiquetaCombate(3, decision.rojo, decision.azul),
      asalto: 3, asaltosProgramados: 3, espera: "decision",
    },
  });
  const estados: EstadoCombate[] = ["fin", "fin", "wait", ...Array<EstadoCombate>(11).fill("pend")];
  return {
    nivel, parte, generadoUtc: ahora, ventanaAbierta: true, asaltoRodando: true,
    evento: { ...EVENTO, faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora) },
    grabacion: {
      muestras: 124, peleasConPelicula: 3, filasVivas: 3,
      ultimaEscrituraUtc: finR3, silencioSegundos: silencio, ritmo5min: silencio <= 300 ? 1 : 0,
    },
    enCurso: {
      rojo: decision.rojo, azul: decision.azul, detalle: "End R3", asalto: 3, reloj: "-",
      estado: "in", numero: 3,
    },
    resultados: { total: 14, conGanador: 2, conMetodo: 2, sellados: 2 },
    terminada: false, decision,
    noche: noche(estados, [43, 41, 40, ...Array<number>(11).fill(0)]),
    pulso: construirPulso(filas(MUESTRAS_B), Date.parse(ahora), numeroDe, programados),
  };
}

export function escenaC(): Directo {
  const ahora = "2026-12-06T19:56:00.000Z";
  const ultima = "2026-12-06T01:34:53.232Z";
  const silencio = segundos(ultima, ahora);
  const { nivel, parte } = decidir({
    ventanaAbierta: false, yaTermino: true, muestras: 421, ritmo: 0, silencioSegundos: silencio,
    combatesTotales: 14, combatesResueltos: 14,
  });
  return {
    nivel, parte, generadoUtc: ahora, ventanaAbierta: false, asaltoRodando: false,
    evento: { ...EVENTO, faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora) },
    grabacion: {
      muestras: 421, peleasConPelicula: 14, filasVivas: 14,
      ultimaEscrituraUtc: ultima, silencioSegundos: silencio, ritmo5min: 0,
    },
    enCurso: {
      rojo: "Ian Machado Garry", azul: "Yaroslav Amosov", detalle: "Final", asalto: 4, reloj: "3:48",
      estado: "post", numero: 13,
    },
    resultados: { total: 14, conGanador: 14, conMetodo: 14, sellados: 14 },
    terminada: true, decision: null,
    noche: noche(Array<EstadoCombate>(14).fill("fin"), CARTEL.map(([, , , m]) => m)),
    pulso: null,
  };
}

/**
 * [b-ko-rojo] Sáb 17:17:20Z: el combate 6 (Rebecki vs Brener) acabó por KO en
 * el R2 y ESPN lleva 203 s en «End R2». Antes, a partir de los 180 s, el panel
 * decía SE ESTÁ PERDIENDO (hasta el Final de las 17:17:29Z, ~33 s de rojo).
 */
export function escenaD(ahora = "2026-12-05T17:17:20.000Z"): Directo {
  const finR2 = "2026-12-05T17:13:56.531Z";
  const silencio = segundos(finR2, ahora);
  const espera = queSeEspera(
    { state: "in", status_name: "STATUS_END_OF_ROUND", status_detail: "End R2", period: 2, asaltosProgramados: 3 },
    silencio,
  );
  const decision = espera
    ? {
        numero: 6, rojo: "Mateusz Rebecki", azul: "Elves Brener", asalto: 2, asaltosProgramados: 3,
        desdeUtc: finR2, esperaSegundos: silencio, espera,
      }
    : null;
  const ritmo = 5;
  const { nivel, parte } = decidir({
    ventanaAbierta: true, yaTermino: false, muestras: 196, ritmo, silencioSegundos: silencio,
    faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora), asaltoRodando: true,
    silencioVivasSegundos: 10, combatesTotales: 14, combatesResueltos: 5,
    decision: decision
      ? {
          esperaSegundos: silencio, etiqueta: etiquetaCombate(6, decision.rojo, decision.azul),
          asalto: 2, asaltosProgramados: 3, espera: decision.espera,
        }
      : null,
  });
  const estados: EstadoCombate[] = [
    ...Array<EstadoCombate>(5).fill("fin"), decision ? "wait" : "live", ...Array<EstadoCombate>(8).fill("pend"),
  ];
  const hasta = Date.parse(ahora);
  return {
    nivel, parte, generadoUtc: ahora, ventanaAbierta: true, asaltoRodando: true,
    evento: { ...EVENTO, faltanSegundos: -segundos(EVENTO.primerCombateUtc, ahora) },
    grabacion: {
      muestras: 196, peleasConPelicula: 6, filasVivas: 6,
      ultimaEscrituraUtc: finR2, silencioSegundos: silencio, ritmo5min: ritmo,
    },
    enCurso: {
      rojo: "Mateusz Rebecki", azul: "Elves Brener", detalle: "End R2", asalto: 2, reloj: "0:59",
      estado: "in", numero: 6,
    },
    resultados: { total: 14, conGanador: 5, conMetodo: 5, sellados: 5 },
    terminada: false, decision,
    noche: noche(estados, [44, 41, 42, 9, 40, 20, 0, 0, 0, 0, 0, 0, 0, 0]),
    pulso: construirPulso(
      filas([...MUESTRAS_D_PREVIAS, ...MUESTRAS_A]).filter((f) => Date.parse(String(f.sampled_at)) <= hasta),
      hasta, numeroDe, programados,
    ),
  };
}

/** /estado tal y como salía el domingo 6-dic a las 19:56Z (despacho-estado.html). */
export function estadoDomingo(): Estado {
  const ok = "ok" as const;
  return {
    nivel: "mal",
    generadoUtc: "2026-12-06T19:56:20.000Z",
    veladaEnMarcha: false,
    bloques: [
      {
        titulo: "La última velada", subtitulo: "UFC Fight Night: Adesanya vs. Kopylov · sáb 5-dic",
        comprobaciones: [
          { titulo: "Resultados", valor: "14/14", nivel: ok },
          { titulo: "Película del combate", valor: "421 muestras", nivel: ok },
          { titulo: "Estadísticas por asalto", valor: "todavía no", nivel: "mal", detalle: "Ya deberían estar. Mirar «Consolidate results (post-event)»." },
          { titulo: "Pesajes", valor: "28/28", nivel: ok },
          { titulo: "Vídeo del careo", valor: "sí", nivel: ok },
        ],
      },
      {
        titulo: "La próxima velada", subtitulo: "UFC 335: Oliveira vs. Lopes · faltan 6 días",
        comprobaciones: [
          { titulo: "Cartelera", valor: "10 combates", nivel: ok },
          { titulo: "Hora del estelar", valor: "sí", nivel: ok },
          { titulo: "Hora de los preliminares", valor: "sí", nivel: ok },
          { titulo: "Luchadores con ficha", valor: "20/20", nivel: ok },
          { titulo: "Fotos de los que pelean", valor: "20/20", nivel: ok },
          { titulo: "Pesajes", valor: "aún no toca", nivel: ok, detalle: "El artículo de ufc.com se publica la víspera; antes es normal que no esté." },
          { titulo: "Vídeo del careo", valor: "aún no toca", nivel: ok, detalle: "La UFC lo sube la noche de la víspera; antes no existe." },
        ],
      },
      {
        titulo: "El turno de guardia", subtitulo: "Los tres que trabajan cuando no hay nadie delante",
        comprobaciones: [
          { titulo: "Centinela · abre la sala (live-sentinel)", valor: "sáb, 22:45", nivel: ok, detalle: "Despierta cada hora. Cuando falten 15 min lanzará el bucle y la captura, sin que nadie haga nada." },
          { titulo: "Vigilante · comprueba que se graba (live-watchdog)", valor: "en reposo", nivel: ok, detalle: "Cada hora comprueba si hay velada sin grabar. Si la hay, relanza el bucle él solo." },
          { titulo: "Cámara · graba el combate (live-event-loop)", valor: "en reposo", nivel: ok, detalle: "No hay ninguna velada en marcha. El contador parado es lo normal aquí." },
          { titulo: "Guardián · avisa si algo se cae (estado-guardian)", valor: "activo", nivel: ok, detalle: "Lee este mismo panel cada hora. Si algo sale en rojo, falla a propósito para que GitHub mande el correo." },
          { titulo: "El resto de la plantilla", valor: "27 de 38", nivel: ok, detalle: "Automatismos con horario propio, de un total de 38. Los otros son herramientas de rescate." },
        ],
      },
      {
        titulo: "¿Siguen entrando datos?", subtitulo: "Se mide el dato, no si el cron dijo que había terminado bien",
        comprobaciones: [
          { titulo: "Noticias", valor: "hace minutos", nivel: ok },
          { titulo: "Fichas de luchadores", valor: "hace 3 h", nivel: ok },
          { titulo: "Combates", valor: "hace 4 h", nivel: ok },
          { titulo: "Servicio de predicción", valor: "hace 7 h", nivel: "aviso", detalle: "Puede ser solo un retraso del planificador de GitHub, que se salta pings a menudo." },
        ],
      },
      {
        titulo: "El catálogo", subtitulo: "Nada urge hoy, pero es lo que se ve a medias en las fichas",
        comprobaciones: [
          { titulo: "Fichas sin foto de cuerpo entero", valor: "914 (31 %)", nivel: ok },
          { titulo: "Fichas sin foto de cara", valor: "558 (19 %)", nivel: ok },
          { titulo: "Compiten pronto y no tienen NINGUNA foto", valor: "0", nivel: ok },
          { titulo: "Compiten pronto y se les ve a medias", valor: "0", nivel: ok },
          { titulo: "Eventos pasados sin resultados completos", valor: "0", nivel: ok },
        ],
      },
    ],
    registro: [
      // [b-metodos] Con el método en español, como sale ahora de obtenerEstado.
      ...([
        ["Magomed Tuchalov", "S-DEC", 3], ["Abdul Hussein", "U-DEC", 3],
        ["Jafel Filho", "SUB - Triangle Choke", 1], ["Ian Machado Garry", "KO/TKO - Punches", 4],
        ["Levan Chokheli", "S-DEC", 3], ["Uran Satybaldiev", "KO/TKO - Punches", 2],
        ["Mairon Santos", "KO/TKO - Kick", 2], ["Elves Brener", "KO/TKO - Punches", 2],
      ] as const).map(([ganador, metodo, asalto]) => ({
        hora: "15:27:42", ts: "2026-12-06T15:27:42.348Z", quien: "Resultados", que: textoSellado(ganador, metodo, asalto),
      })),
      { hora: "01:34:53", ts: "2026-12-06T01:34:53.232Z", quien: "Bucle del directo", que: "capturando · Israel Adesanya vs Roman Kopylov · R5 5:00" },
      { hora: "23:35:07", ts: "2026-12-05T23:35:07.463Z", quien: "Bucle del directo", que: "capturando · Ian Machado Garry vs Yaroslav Amosov · R4 3:48" },
      { hora: "23:35:07", ts: "2026-12-05T23:35:07.150Z", quien: "Bucle del directo", que: "capturando · Luke Riley vs Gabriel Santos · R3 5:00" },
      { hora: "21:46:23", ts: "2026-12-05T21:46:23.000Z", quien: "Bucle del directo", que: "capturando · Israel Adesanya vs Roman Kopylov · R5 -" },
    ],
  };
}
