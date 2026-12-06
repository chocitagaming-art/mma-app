// [n-7] El registro de /estado («Lo último que ha pasado») en hora de España y
// agrupado por día. Antes pintaba la hora UTC sin fecha, y una línea de las
// 01:34 encima de otra de las 15:27 no decía de qué día era ninguna.

import { methodWords } from "@/components/live/live-stats-band";

const ZONA = "Europe/Madrid";

/**
 * [b-metodos] «sellado · Ian Machado Garry gana por KO/TKO en el R4». El
 * método va en español con la traducción en frase que ya usa /en-vivo
 * (`methodWords`, sobre `formatMethod` de las fichas). Antes REGISTRO_SQL lo
 * pegaba crudo: «por U-DEC», «por KO/TKO - Punches».
 */
export function textoSellado(ganador: string | null, metodo: string | null, asalto: number | null): string {
  const como = methodWords(metodo);
  return `sellado · ${ganador ?? "?"} gana${como ? ` por ${como}` : ""}${asalto != null ? ` en el R${asalto}` : ""}`;
}

type ApunteConHora = { ts: string; quien: string; que: string };

export type DiaDelRegistro = {
  /** «Domingo 6». */
  dia: string;
  filas: { hora: string; quien: string; que: string }[];
};

/** «16:27:42» en hora de Madrid. */
export function horaMadrid(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-ES", {
    timeZone: ZONA,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

/**
 * «sáb 5-dic»: el día de una velada en hora de Madrid, como «Consultado …» del
 * panel. Antes, «La última velada» pintaba el ISO cortado en UTC («2026-12-05»).
 */
export function fechaCortaMadrid(iso: string): string {
  const d = new Date(iso);
  const semana = d.toLocaleDateString("es-ES", { timeZone: ZONA, weekday: "short" }).replace(".", "");
  const dia = d.toLocaleDateString("es-ES", { timeZone: ZONA, day: "numeric" });
  const mes = d.toLocaleDateString("es-ES", { timeZone: ZONA, month: "short" }).replace(".", "");
  return `${semana} ${dia}-${mes}`;
}

function diaMadrid(iso: string): string {
  const d = new Date(iso);
  const semana = d.toLocaleDateString("es-ES", { timeZone: ZONA, weekday: "long" });
  const dia = d.toLocaleDateString("es-ES", { timeZone: ZONA, day: "numeric" });
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)} ${dia}`;
}

/** Agrupa por día de Madrid sin reordenar: llegan ya de lo más nuevo a lo más viejo. */
export function agruparPorDia(apuntes: ApunteConHora[]): DiaDelRegistro[] {
  const dias: DiaDelRegistro[] = [];
  for (const a of apuntes) {
    const dia = diaMadrid(a.ts);
    const ultimo = dias.at(-1);
    const fila = { hora: horaMadrid(a.ts), quien: a.quien, que: a.que };
    if (ultimo && ultimo.dia === dia) ultimo.filas.push(fila);
    else dias.push({ dia, filas: [fila] });
  }
  return dias;
}
