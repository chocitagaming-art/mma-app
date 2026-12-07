import { describe, expect, it } from "vitest";

import { agruparPorDia, fechaCortaMadrid, horaMadrid, textoSellado } from "@/lib/estado/registro";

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

describe("[b-metodos] textoSellado · la línea «sellado» en español", () => {
  it("con la traducción en frase de la web (methodWords), con su detalle [e-metodos]: KO/TKO (golpes), decisión, sumisión (triángulo)", () => {
    expect(textoSellado("Ian Machado Garry", "KO/TKO - Punches", 4)).toBe("sellado · Ian Machado Garry gana por KO/TKO (golpes) en el R4");
    expect(textoSellado("Abdul Hussein", "U-DEC", 3)).toBe("sellado · Abdul Hussein gana por decisión unánime en el R3");
    expect(textoSellado("Jafel Filho", "SUB - Triangle Choke", 1)).toBe("sellado · Jafel Filho gana por sumisión (triángulo) en el R1");
    expect(textoSellado("Mario Bautista", "SUB - Heel Hook", 2)).toBe("sellado · Mario Bautista gana por sumisión (llave de talón) en el R2");
  });

  it("sin método todavía (llega horas después) o sin asalto, no se inventa", () => {
    expect(textoSellado("Elves Brener", null, 2)).toBe("sellado · Elves Brener gana en el R2");
    expect(textoSellado("Elves Brener", "KO/TKO", null)).toBe("sellado · Elves Brener gana por KO/TKO");
    expect(textoSellado(null, null, null)).toBe("sellado · ? gana");
  });
});
