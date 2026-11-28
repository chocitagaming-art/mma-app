import { describe, expect, it } from "vitest";

import { contadorMensaje, erroresDeCampos, LIMITES, validarContacto } from "@/lib/contacto";

// La puerta de verdad del formulario. La validación del navegador es una
// comodidad que cualquiera se salta con `curl`, así que todo lo que importa se
// prueba aquí.

const VALIDO = {
  nombre: "Ana",
  email: "ana@ejemplo.com",
  mensaje: "El récord de Charles Oliveira está mal en su ficha.",
  web: "",
};

describe("validarContacto", () => {
  it("acepta un mensaje normal", () => {
    const r = validarContacto(VALIDO);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos.email).toBe("ana@ejemplo.com");
      expect(r.datos.nombre).toBe("Ana");
    }
  });

  it("el nombre es opcional y vacío se guarda como NULL, no como cadena vacía", () => {
    // Una cadena vacía obliga a comprobar dos cosas distintas al leer la bandeja.
    for (const nombre of ["", "   ", undefined]) {
      const r = validarContacto({ ...VALIDO, nombre });
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.datos.nombre).toBeNull();
    }
  });

  it("recorta los espacios de los tres campos", () => {
    const r = validarContacto({
      ...VALIDO,
      nombre: "  Ana  ",
      email: "  ana@ejemplo.com  ",
      mensaje: `   ${VALIDO.mensaje}   `,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos.nombre).toBe("Ana");
      expect(r.datos.email).toBe("ana@ejemplo.com");
      expect(r.datos.mensaje).toBe(VALIDO.mensaje);
    }
  });

  // ── La trampa para robots ────────────────────────────────────────────────
  it("un campo trampa relleno es spam, y NO se distingue de un envío bueno", () => {
    const r = validarContacto({ ...VALIDO, web: "http://spam.example" });
    expect(r.ok).toBe(false);
    // El motivo va aparte de "invalido" a propósito: la ruta contesta 200 al
    // robot para no enseñarle cuál es el campo que le delata.
    if (!r.ok) expect(r.motivo).toBe("spam");
  });

  it("el campo trampa vacío NO es spam", () => {
    expect(validarContacto({ ...VALIDO, web: "" }).ok).toBe(true);
    expect(validarContacto({ ...VALIDO, web: "   " }).ok).toBe(true);
  });

  // ── Correo ───────────────────────────────────────────────────────────────
  it("rechaza correos que no lo parecen", () => {
    for (const email of ["", "ana", "ana@", "@ejemplo.com", "ana@ejemplo", "a b@c.es"]) {
      const r = validarContacto({ ...VALIDO, email });
      expect(r.ok, `deberia rechazar ${JSON.stringify(email)}`).toBe(false);
      if (!r.ok) expect(r.motivo).toBe("invalido");
    }
  });

  it("acepta correos raros pero válidos, que una regex estricta tumbaría", () => {
    for (const email of [
      "ana+mma@ejemplo.com",
      "a@b.co",
      "nombre.apellido@sub.dominio.museum",
      "ñoño@ejemplo.es",
    ]) {
      expect(validarContacto({ ...VALIDO, email }).ok, email).toBe(true);
    }
  });

  // ── Topes, los mismos que los CHECK de la migración 025 ──────────────────
  it("respeta los topes de longitud por los dos extremos", () => {
    expect(validarContacto({ ...VALIDO, mensaje: "corto" }).ok).toBe(false);
    expect(
      validarContacto({ ...VALIDO, mensaje: "x".repeat(LIMITES.mensajeMin) }).ok,
    ).toBe(true);
    expect(
      validarContacto({ ...VALIDO, mensaje: "x".repeat(LIMITES.mensajeMax) }).ok,
    ).toBe(true);
    expect(
      validarContacto({ ...VALIDO, mensaje: "x".repeat(LIMITES.mensajeMax + 1) }).ok,
    ).toBe(false);
    expect(
      validarContacto({ ...VALIDO, nombre: "x".repeat(LIMITES.nombreMax + 1) }).ok,
    ).toBe(false);
    expect(
      validarContacto({
        ...VALIDO,
        email: `${"x".repeat(LIMITES.emailMax)}@ejemplo.com`,
      }).ok,
    ).toBe(false);
  });

  it("no revienta con basura en vez de un objeto", () => {
    for (const basura of [null, undefined, "texto", 42, []]) {
      const r = validarContacto(basura);
      expect(r.ok, String(basura)).toBe(false);
    }
  });

  it("ignora los campos que no espera en vez de guardarlos", () => {
    const r = validarContacto({ ...VALIDO, handled: true, id: 99, otro: "x" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(Object.keys(r.datos).sort()).toEqual(["email", "mensaje", "nombre"]);
  });
});

// The comfort check of the form (Remodelación s22, final/contacto.html «error»):
// one message per field, next to the field, so that the visitor fixes both at
// once. It agrees with validarContacto on what is valid; it is not the gate.
describe("erroresDeCampos", () => {
  it("nothing to say about a valid message", () => {
    expect(erroresDeCampos(VALIDO)).toEqual({});
  });

  it("a mail without a dot after the @ and a short message: both at once", () => {
    expect(erroresDeCampos({ email: "carlos@correo", mensaje: "hola" })).toEqual({
      email: "Escribe un correo válido.",
      mensaje: `El mensaje necesita al menos ${LIMITES.mensajeMin} caracteres.`,
    });
  });

  it("measures the trimmed text, like the gate", () => {
    expect(erroresDeCampos({ email: "  ana@ejemplo.com  ", mensaje: "   corto   " })).toEqual({
      mensaje: `El mensaje necesita al menos ${LIMITES.mensajeMin} caracteres.`,
    });
  });

  it("agrees with validarContacto: whatever it lets through, the gate accepts", () => {
    const casos = [
      { email: "a@b.co", mensaje: "x".repeat(LIMITES.mensajeMin) },
      { email: "a+b@sub.dominio.es", mensaje: "Un mensaje normal." },
      { email: "a@b", mensaje: "Un mensaje normal." },
      { email: "", mensaje: "" },
      { email: "x".repeat(LIMITES.emailMax) + "@a.es", mensaje: "Un mensaje normal." },
    ];
    for (const c of casos) {
      const campos = erroresDeCampos(c);
      expect(Object.keys(campos).length === 0, JSON.stringify(c)).toBe(validarContacto({ ...c, web: "" }).ok);
    }
  });
});

describe("contadorMensaje", () => {
  it("writes the thousands with a dot, as the mock-up («0 / 2.000»)", () => {
    expect(contadorMensaje(0)).toBe("0 / 2.000");
    expect(contadorMensaje(1234)).toBe("1.234 / 2.000");
    expect(contadorMensaje(999)).toBe("999 / 2.000");
  });
});
