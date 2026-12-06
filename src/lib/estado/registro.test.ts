import { describe, expect, it } from "vitest";

import { agruparPorDia, fechaCortaMadrid, horaMadrid } from "@/lib/estado/registro";

// [n-7] El registro de /estado pintaba la hora UTC sin fecha: «15:27:42»
// encima de «01:34:53», y el dueño no sabía de qué día era cada línea. Ahora va
// en hora de España y agrupado por día. Filas reales de REGISTRO_SQL, leídas el
// domingo 6-dic-2026 a las 19:56Z (las de despacho-estado.html).
const REGISTRO = [
  { ts: "2026-12-06T15:27:42.348Z", quien: "Resultados", que: "sellado · Magomed Tuchalov gana por Decision en el R3" },
  { ts: "2026-12-06T01:34:53.120Z", quien: "Bucle del directo", que: "capturando · Israel Adesanya vs Roman Kopylov · R5 5:00" },
  { ts: "2026-12-05T23:35:07.000Z", quien: "Bucle del directo", que: "capturando · Ian Machado Garry vs Yaroslav Amosov · R4 3:48" },
  { ts: "2026-12-05T21:46:23.000Z", quien: "Bucle del directo", que: "capturando · Israel Adesanya vs Roman Kopylov · R5 -" },
];

describe("[n-7] agruparPorDia · el registro en hora de España", () => {
  it("parte por días de Madrid, no de UTC: las 23:35Z del sábado ya son domingo", () => {
    const dias = agruparPorDia(REGISTRO);
    expect(dias.map((d) => d.dia)).toEqual(["Domingo 6", "Sábado 5"]);
    expect(dias[0].filas.map((f) => f.hora)).toEqual(["16:27:42", "02:34:53", "00:35:07"]);
    expect(dias[1].filas.map((f) => f.hora)).toEqual(["22:46:23"]);
  });

  it("conserva el orden en que llegan (lo más nuevo arriba) y el texto tal cual", () => {
    const filas = agruparPorDia(REGISTRO).flatMap((d) => d.filas);
    expect(filas.map((f) => f.que)).toEqual(REGISTRO.map((r) => r.que));
  });

  it("en verano España va a +2: las 21:00Z son las 23:00", () => {
    expect(horaMadrid("2026-08-08T21:00:00Z")).toBe("23:00:00");
  });

  it("sin filas, sin días", () => {
    expect(agruparPorDia([])).toEqual([]);
  });
});

describe("[n-7 rev] fechaCortaMadrid · la fecha de una velada como en la maqueta", () => {
  it("la 1105 (18:00Z del sábado) es «sáb 5-dic»", () => {
    expect(fechaCortaMadrid("2026-12-05T18:00:00.000Z")).toBe("sáb 5-dic");
  });

  it("en hora de España: las 01:30Z del domingo son «dom 16-ago», no el día UTC", () => {
    expect(fechaCortaMadrid("2026-08-16T01:30:00.000Z")).toBe("dom 16-ago");
    expect(fechaCortaMadrid("2026-12-05T23:30:00.000Z")).toBe("dom 6-dic");
  });
});
