import { describe, expect, it } from "vitest";

import {
  ageFromBirthDate,
  cleanNationality,
  formatControlTime,
  formatCount,
  formatDate,
  formatHeight,
  formatMethod,
  formatMethodCategory,
  isDecisionMethod,
  formatModelDate,
  formatNewsCategory,
  formatReach,
  formatRelativeDate,
  formatStance,
  formatWeight,
} from "@/lib/format";

describe("ageFromBirthDate", () => {
  const ref = new Date("2026-07-04T00:00:00Z");

  it("computes completed years relative to the reference date", () => {
    // Cumpleaños ya pasado este año.
    expect(ageFromBirthDate("1988-07-01", ref)).toBe(38);
    // Cumpleaños aún no cumplido este año.
    expect(ageFromBirthDate("1988-07-05", ref)).toBe(37);
    // Cumpleaños exactamente hoy: ya cuenta el año.
    expect(ageFromBirthDate("1988-07-04", ref)).toBe(38);
  });

  it("accepts full ISO datetimes and ignores the time part", () => {
    expect(ageFromBirthDate("1990-01-15T00:00:00.000Z", ref)).toBe(36);
  });

  it("returns null for missing or unparsable values", () => {
    expect(ageFromBirthDate(null, ref)).toBeNull();
    expect(ageFromBirthDate(undefined, ref)).toBeNull();
    expect(ageFromBirthDate("", ref)).toBeNull();
    expect(ageFromBirthDate("no-date", ref)).toBeNull();
  });

  it("returns null for implausible ages (future or >120 years)", () => {
    expect(ageFromBirthDate("2030-01-01", ref)).toBeNull();
    expect(ageFromBirthDate("1880-01-01", ref)).toBeNull();
  });
});

describe("formatCount", () => {
  it("pone el punto de miles también con cuatro cifras (es-ES no lo hace por defecto)", () => {
    // The trap: Intl es-ES with the default grouping prints 2892 as "2892"
    // (CLDR's minimumGroupingDigits 2). Not asserted here: that would test
    // the platform's ICU data, not our code.
    expect(formatCount(2892)).toBe("2.892");
    expect(formatCount(8974)).toBe("8.974");
  });

  it("agrupa igual los números grandes y deja los pequeños tal cual", () => {
    expect(formatCount(17784)).toBe("17.784");
    expect(formatCount(1234567)).toBe("1.234.567");
    expect(formatCount(800)).toBe("800");
    expect(formatCount(0)).toBe("0");
  });

  it("nunca usa la coma inglesa ni decimales", () => {
    expect(formatCount(2892)).not.toContain(",");
    expect(formatCount(2892.6)).toBe("2.893");
  });
});

describe("formatHeight", () => {
  it("formats centimetres as an integer with the cm suffix", () => {
    expect(formatHeight(196)).toBe("196 cm");
    expect(formatHeight(180.4)).toBe("180 cm");
    expect(formatHeight(180.6)).toBe("181 cm");
  });

  it("returns the placeholder for null/zero (missing data)", () => {
    expect(formatHeight(null)).toBe("—");
    expect(formatHeight(0)).toBe("—");
  });
});

describe("formatReach", () => {
  it("formats centimetres as an integer with the cm suffix", () => {
    expect(formatReach(193)).toBe("193 cm");
    expect(formatReach(190.5)).toBe("191 cm");
  });

  it("returns the placeholder for null/zero (missing data)", () => {
    expect(formatReach(null)).toBe("—");
    expect(formatReach(0)).toBe("—");
  });
});

describe("formatWeight", () => {
  // 29-nov: a Spanish decimal comma («70,3 kg», as in the mock-ups). Until
  // then it measured «70.3 kg», with the English point.
  it("formats grams as kilograms with one decimal and a decimal comma", () => {
    expect(formatWeight(70300)).toBe("70,3 kg");
    expect(formatWeight(120000)).toBe("120,0 kg");
  });

  it("returns the placeholder for null/zero (missing data)", () => {
    expect(formatWeight(null)).toBe("—");
    expect(formatWeight(0)).toBe("—");
  });
});

describe("formatStance", () => {
  it("translates known stances to Spanish (case-insensitive)", () => {
    expect(formatStance("Orthodox")).toBe("Ortodoxa");
    expect(formatStance("southpaw")).toBe("Zurda");
    expect(formatStance("Switch")).toBe("Cambiante");
  });

  it("returns a placeholder for null/empty and echoes unknown values", () => {
    expect(formatStance(null)).toBe("—");
    expect(formatStance(undefined)).toBe("—");
    expect(formatStance("Karate")).toBe("Karate");
  });
});

describe("formatNewsCategory", () => {
  it("translates the known backend category slugs to Spanish", () => {
    expect(formatNewsCategory("fight_announcement")).toBe("Anuncio de pelea");
    expect(formatNewsCategory("fight_result")).toBe("Resultado de pelea");
    expect(formatNewsCategory("injury")).toBe("Lesión");
    expect(formatNewsCategory("ranking_change")).toBe("Cambio de ranking");
    expect(formatNewsCategory("transfer")).toBe("Fichaje");
    expect(formatNewsCategory("interview")).toBe("Entrevista");
    expect(formatNewsCategory("other")).toBe("General");
  });

  it("falls back to 'General' for null/empty", () => {
    expect(formatNewsCategory(null)).toBe("General");
    expect(formatNewsCategory("")).toBe("General");
  });

  it("title-cases an unexpected slug instead of showing raw snake_case", () => {
    expect(formatNewsCategory("press_conference")).toBe("Press conference");
  });
});

describe("formatModelDate", () => {
  it("formats an ISO date as a long Spanish date", () => {
    expect(formatModelDate("2026-06-25")).toBe("25 de junio de 2026");
    expect(formatModelDate("2026-01-02")).toBe("2 de enero de 2026");
  });

  it("accepts a full ISO datetime and uses only the date part (UTC, no TZ drift)", () => {
    expect(formatModelDate("2026-06-25T23:59:00Z")).toBe("25 de junio de 2026");
  });

  it("returns the raw value when it is not a parseable date", () => {
    expect(formatModelDate("not-a-date")).toBe("not-a-date");
  });
});

describe("formatRelativeDate", () => {
  const ref = new Date("2026-07-05T10:00:00Z");

  it("formats recent past dates in days ('hace N días', 'ayer', 'hoy')", () => {
    expect(formatRelativeDate("2026-06-29", ref)).toBe("hace 6 días");
    expect(formatRelativeDate("2026-07-04", ref)).toBe("ayer");
    expect(formatRelativeDate("2026-07-05", ref)).toBe("hoy");
  });

  it("switches to weeks and months for older dates", () => {
    expect(formatRelativeDate("2026-06-14", ref)).toBe("hace 3 semanas");
    expect(formatRelativeDate("2026-04-05", ref)).toBe("hace 3 meses");
  });

  it("accepts a full ISO datetime and uses only the date part", () => {
    expect(formatRelativeDate("2026-06-29T23:59:00Z", ref)).toBe("hace 6 días");
  });

  it("returns null for missing or unparsable values", () => {
    expect(formatRelativeDate(null, ref)).toBeNull();
    expect(formatRelativeDate("no-date", ref)).toBeNull();
  });
});

describe("formatMethod", () => {
  it("traduce los códigos canónicos cortos de ufcstats (S3-G)", () => {
    // Antes se pintaban crudos: METHOD_ES no tenía las claves y ningún regex
    // de fallback captura "u-dec"/"cnc" (hallazgo de la revisión adversarial).
    expect(formatMethod("U-DEC")).toBe("Decisión unánime");
    expect(formatMethod("S-DEC")).toBe("Decisión dividida");
    expect(formatMethod("M-DEC")).toBe("Decisión mayoritaria");
    expect(formatMethod("CNC")).toBe("Sin resultado");
  });

  it("traduce el 'NC' provisional que escribe el directo de ESPN (x-i8)", () => {
    // espn_live_results writes 'NC' for a no contest on fight night, until
    // ufcstats replaces it with CNC/Overturned. Before x-i8 it leaked raw.
    expect(formatMethod("NC")).toBe("Sin resultado");
    expect(formatMethod("nc")).toBe("Sin resultado");
  });

  it("conserva los formatos largos y compuestos", () => {
    expect(formatMethod("KO/TKO - Punches")).toBe("KO/TKO (golpes)");
    expect(formatMethod("SUB - Anaconda Choke")).toBe("Sumisión (anaconda)");
    expect(formatMethod("Decision - Unanimous")).toBe("Decisión unánime");
    expect(formatMethod("DQ")).toBe("Descalificación");
    expect(formatMethod("Overturned")).toBe("Resultado anulado");
  });

  it("cae al valor crudo para métodos desconocidos y a guion sin método", () => {
    expect(formatMethod("Something Odd")).toBe("Something Odd");
    expect(formatMethod(null)).toBe("—");
  });
});

describe("formatMethod · el detalle en español [e-metodos]", () => {
  // The database keeps the ufcstats code plus its detail («KO/TKO - Punches»,
  // «SUB - Rear Naked Choke»); the web used to drop the detail or, for the
  // words its regex missed («SUB - Heel Hook»), paint it raw.
  it.each([
    ["KO/TKO - Punches", "KO/TKO (golpes)"],
    ["KO/TKO - Punch", "KO/TKO (golpe)"],
    ["KO/TKO - Kick", "KO/TKO (patada)"],
    ["KO/TKO - Kicks", "KO/TKO (patadas)"],
    ["KO/TKO - Knee", "KO/TKO (rodillazo)"],
    ["KO/TKO - Knees", "KO/TKO (rodillazos)"],
    ["KO/TKO - Elbows", "KO/TKO (codazos)"],
    ["KO/TKO - Slam", "KO/TKO (proyección)"],
    ["KO/TKO - Spinning Back Kick", "KO/TKO (patada giratoria)"],
    ["KO/TKO - Spinning Back Fist", "KO/TKO (puño giratorio)"],
    ["KO/TKO - Spinning Back Elbow", "KO/TKO (codazo giratorio)"],
    ["KO/TKO - Head Kick", "KO/TKO (patada a la cabeza)"],
    ["KO/TKO - Flying Knee", "KO/TKO (rodillazo en salto)"],
    ["TKO - Doctor Stoppage", "KO/TKO (parada médica)"],
    ["TKO - Doctor's Stoppage", "KO/TKO (parada médica)"],
    ["KO/TKO - Doctors Stoppage", "KO/TKO (parada médica)"],
    ["TKO (punches)", "KO/TKO (golpes)"],
    ["SUB - Rear Naked Choke", "Sumisión (mataleón)"],
    ["Submission (Rear-Naked Choke)", "Sumisión (mataleón)"],
    ["SUB - Guillotine Choke", "Sumisión (guillotina)"],
    ["SUB - Guillotine", "Sumisión (guillotina)"],
    ["SUB - Triangle Choke", "Sumisión (triángulo)"],
    ["SUB - Inverted Triangle", "Sumisión (triángulo invertido)"],
    ["SUB - Kimura", "Sumisión (kimura)"],
    ["SUB - Armbar", "Sumisión (palanca de brazo)"],
    ["SUB - Straight Armbar", "Sumisión (palanca de brazo)"],
    ["SUB - Arm Triangle", "Sumisión (triángulo de brazo)"],
    ["SUB - D'Arce Choke", "Sumisión (d'arce)"],
    ["SUB - Anaconda Choke", "Sumisión (anaconda)"],
    ["SUB - Heel Hook", "Sumisión (llave de talón)"],
    ["SUB - Kneebar", "Sumisión (palanca de rodilla)"],
    ["SUB - Ankle Lock", "Sumisión (llave de tobillo)"],
    ["SUB - Neck Crank", "Sumisión (palanca de cuello)"],
    ["SUB - Keylock", "Sumisión (americana)"],
    ["SUB - Other - Choke", "Sumisión (estrangulación)"],
    ["SUB - Other - Lock", "Sumisión (llave)"],
    ["SUB - Injury", "Sumisión (lesión)"],
    ["DQ - Knee", "Descalificación (rodillazo)"],
    ["DQ (illegal knee)", "Descalificación (rodillazo ilegal)"],
  ])("«%s» → «%s»", (raw, label) => {
    expect(formatMethod(raw)).toBe(label);
  });

  it("sin detalle, o con un detalle vacío u «Other», queda la categoría sola", () => {
    expect(formatMethod("KO/TKO")).toBe("KO/TKO");
    expect(formatMethod("SUB")).toBe("Sumisión");
    expect(formatMethod("Submission")).toBe("Sumisión");
    expect(formatMethod("SUB - Other")).toBe("Sumisión");
    expect(formatMethod("KO/TKO - ")).toBe("KO/TKO");
    expect(formatMethod("DQ")).toBe("Descalificación");
  });

  it("un detalle que no conocemos se queda tal cual tras la categoría, nunca vacío", () => {
    expect(formatMethod("SUB - Suloev Stretch")).toBe("Sumisión (Suloev Stretch)");
    expect(formatMethod("KO/TKO - Something New")).toBe("KO/TKO (Something New)");
    expect(formatMethod("SUB - Twister")).not.toMatch(/undefined|\(\)/u);
  });

  // Codex review (R3): a compound detail of known pieces is translated piece by piece. In the base
  // (fight_history_espn, 7-dic): «Knees and Punches» ×31, «Ground and Pound» ×22, «Punch to the Body» ×1.
  it("e-metodos: un detalle compuesto con «and» / «&» / «to» de piezas conocidas se traduce uniéndolas", () => {
    expect(formatMethod("KO/TKO - Punches and Elbows")).toBe("KO/TKO (golpes y codazos)");
    expect(formatMethod("KO/TKO - Knees and Punches")).toBe("KO/TKO (rodillazos y golpes)");
    expect(formatMethod("KO/TKO - Punches & Elbows")).toBe("KO/TKO (golpes y codazos)");
    expect(formatMethod("KO/TKO - Elbows to Head")).toBe("KO/TKO (codazos a la cabeza)");
    expect(formatMethod("SUB - Punch to the Body")).toBe("Sumisión (golpe al cuerpo)");
    expect(formatMethod("KO/TKO - Knees and Punches to Head")).toBe("KO/TKO (rodillazos y golpes a la cabeza)");
    // [e-metodos] Codex review (R3, 2nd pass): «Ground and Pound» (×22) is one strike, not two pieces. This
    // line fixed it in English; changed on purpose.
    expect(formatMethod("KO/TKO - Ground and Pound")).toBe("KO/TKO (golpes en el suelo)");
    expect(formatMethod("KO/TKO - Ground & Pound")).toBe("KO/TKO (golpes en el suelo)");
    // Any unknown piece: as today, the detail as written.
    expect(formatMethod("KO/TKO - Punches and Something")).toBe("KO/TKO (Punches and Something)");
    expect(formatMethod("KO/TKO - Punches to Somewhere")).toBe("KO/TKO (Punches to Somewhere)");
    expect(formatMethod("KO/TKO - Punches and")).toBe("KO/TKO (Punches and)");
  });

  it("la categoría manda la cabeza, no las palabras del detalle", () => {
    // Before, «DQ - Rear Naked Choke» and «Overturned - Rear Naked Choke» read
    // «Sumisión» because the keyword regex saw «rear naked choke».
    expect(formatMethod("DQ - Rear Naked Choke")).toBe("Descalificación (mataleón)");
    expect(formatMethod("Overturned - Rear Naked Choke")).toBe("Resultado anulado");
    expect(formatMethod("Overturned - Punch")).toBe("Resultado anulado");
  });

  it("las decisiones, empates y nulos no cambian", () => {
    expect(formatMethod("U-DEC")).toBe("Decisión unánime");
    expect(formatMethod("Decision - Split")).toBe("Decisión dividida");
    expect(formatMethod("Decision - Majority")).toBe("Decisión mayoritaria");
    expect(formatMethod("Decision")).toBe("Decisión");
    expect(formatMethod("CNC")).toBe("Sin resultado");
    expect(formatMethod("No Contest")).toBe("Sin resultado");
    expect(formatMethod("Draw")).toBe("Empate");
    expect(formatMethod("Could Not Continue")).toBe("No pudo continuar");
  });
});

describe("formatMethodCategory · la familia sin detalle [e-metodos]", () => {
  it("da la categoría en español, sin el paréntesis", () => {
    expect(formatMethodCategory("KO/TKO - Punches")).toBe("KO/TKO");
    expect(formatMethodCategory("SUB - Heel Hook")).toBe("Sumisión");
    expect(formatMethodCategory("U-DEC")).toBe("Decisión unánime");
    expect(formatMethodCategory("DQ - Knee")).toBe("Descalificación");
    expect(formatMethodCategory(null)).toBe("—");
  });
});

describe("cleanNationality", () => {
  it("returns a real nationality untouched (trimmed)", () => {
    expect(cleanNationality("Brazil")).toBe("Brazil");
    expect(cleanNationality("  United States  ")).toBe("United States");
  });

  it("treats null, empty and the literal 'Unknown' as no data (null)", () => {
    expect(cleanNationality(null)).toBeNull();
    expect(cleanNationality(undefined)).toBeNull();
    expect(cleanNationality("")).toBeNull();
    expect(cleanNationality("Unknown")).toBeNull();
    expect(cleanNationality("unknown")).toBeNull();
  });
});

// ── formatDate y el huso del proceso (arreglo del 2-ago) ────────────────────
describe("formatDate y la zona horaria", () => {
  it("un día civil NO se corre por el huso del proceso", () => {
    // Sin `timeZone: "UTC"`, "2026-08-08" se parsea como medianoche UTC y se
    // formatea con el reloj del proceso: al oeste de Greenwich retrocedía al 7.
    // El megatest corre en Europe/Madrid y Vercel en UTC, así que el portátil y
    // producción podían imprimir días distintos para el mismo dato.
    expect(formatDate("2026-08-08")).toBe("8 ago 2026");
    expect(formatDate("2026-01-01")).toBe("1 ene 2026");
    expect(formatDate("2026-12-31")).toBe("31 dic 2026");
  });

  it("un timestamptz se fecha por su día UTC, no por el del proceso", () => {
    expect(formatDate("2026-08-09 00:00:00+00")).toBe("9 ago 2026");
    expect(formatDate("2026-08-08 23:30:00+00")).toBe("8 ago 2026");
  });

  it("sin fecha lo dice en vez de romper", () => {
    expect(formatDate(null)).toBe("Por definir");
  });
});

describe("isDecisionMethod · qué combate es un empate", () => {
  // POR QUÉ EXISTE: un combate que llegó a las tarjetas y no tiene ganador es
  // un EMPATE, y la web no lo decía en ninguna parte. 59 fichas rotulaban
  // "Decisión mayoritaria", no marcaban ganador en ninguna esquina, y dejaban
  // al lector deducirlo. Esta función decide qué se rotula "Empate".

  it("las tres decisiones cuentan, en abreviatura y en texto", () => {
    for (const m of ["U-DEC", "M-DEC", "S-DEC", "u-dec", "Decision - Unanimous", "Decision"]) {
      expect(isDecisionMethod(m)).toBe(true);
    }
  });

  it("un resultado anulado NO es un empate: ya se explica solo", () => {
    // Los 23 'Overturned' de la base tampoco tienen ganador, pero su método se
    // traduce a "Resultado anulado", que se entiende sin ayuda. Llamarlos
    // empate sería inventar un desenlace que no ocurrió.
    expect(isDecisionMethod("Overturned")).toBe(false);
    expect(isDecisionMethod("CNC")).toBe(false);
    expect(isDecisionMethod("NC")).toBe(false);
  });

  it("un final antes del límite tampoco", () => {
    for (const m of ["KO/TKO", "SUB - Rear Naked Choke", "DQ", "Could Not Continue"]) {
      expect(isDecisionMethod(m)).toBe(false);
    }
  });

  it("sin método no se afirma nada", () => {
    expect(isDecisionMethod(null)).toBe(false);
    expect(isDecisionMethod("")).toBe(false);
  });
});

describe("formatControlTime y el hueco del acta", () => {
  it("sin dato escribe «—» y no «0:00»", () => {
    // Había DOS funciones con este nombre, una que aceptaba null y otra que no.
    // Importar la de al lado bastaba para que media ficha dijera "—" y la otra
    // mitad "0:00" sobre el mismo combate. Ahora hay una sola.
    expect(formatControlTime(null)).toBe("—");
    expect(formatControlTime(undefined)).toBe("—");
    expect(formatControlTime(-1)).toBe("—");
  });

  it("un cero MEDIDO sigue siendo 0:00", () => {
    // La otra mitad del contrato: no todo cero es un hueco. 167 combates tienen
    // una esquina que de verdad no sujetó ni un segundo.
    expect(formatControlTime(0)).toBe("0:00");
    expect(formatControlTime(61)).toBe("1:01");
    expect(formatControlTime(600)).toBe("10:00");
  });
});

describe("formatCount", () => {
  it("groups thousands with a dot, four-digit numbers included", () => {
    // Plain es-ES would print "2892" here: this is the case that bites.
    expect(formatCount(2892)).toBe("2.892");
    expect(formatCount(1000)).toBe("1.000");
    expect(formatCount(17758)).toBe("17.758");
    expect(formatCount(1234567)).toBe("1.234.567");
  });

  it("leaves small numbers alone", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(12)).toBe("12");
    expect(formatCount(999)).toBe("999");
  });
});
