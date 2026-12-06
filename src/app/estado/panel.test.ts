import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { estadoDomingo } from "@/app/directo/__fixtures__/escenas-1105";
import { PanelEstado } from "@/app/estado/panel";

// [n-7] /estado con el diseño nuevo, opción 2 «Primero lo que falla», con el
// panel real del domingo 6-dic a las 19:56Z: HAY ALGO ROTO (estadísticas por
// asalto de la 1105, rojo) y el servicio de predicción en ámbar.

const html = renderToStaticMarkup(h(PanelEstado, { estado: estadoDomingo(), clave: "k-de-prueba" }));
const texto = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const t = texto(html);
const NBSP = String.fromCharCode(160);

describe("[n-7] /estado · primero lo que falla", () => {
  it("el veredicto en la placa roja, con la cuenta de lo que no pasa", () => {
    expect(html).toContain('data-nivel="mal"');
    expect(html).toContain("dp-ver--mal");
    expect(t).toContain("Hay algo roto");
    // Con espacio duro: «1 roja» no se parte en dos líneas.
    expect(html).toContain("2 comprobaciones sin pasar · 1" + NBSP + "roja · 1" + NBSP + "ámbar");
  });

  it("«Lo que hay que mirar» trae SOLO las dos que fallan, con su bloque y qué hacer", () => {
    const mirar = html.match(/<section class="dp-mirar"[\s\S]*?<\/section>/)?.[0] ?? "";
    const m = texto(mirar);
    expect((mirar.match(/class="dp-chk /g) ?? []).length).toBe(2);
    expect(m).toContain("La última velada Estadísticas por asalto todavía no");
    expect(m).toContain("Mirar «Consolidate results (post-event)»");
    expect(m).toContain("¿Siguen entrando datos? Servicio de predicción hace 7 h");
  });

  it("los cinco bloques plegados; abiertos solo los dos que tienen algo mal", () => {
    const det = [...html.matchAll(/<details class="dp-bq"( open="")?>/g)];
    expect(det).toHaveLength(5);
    expect(det.filter((d) => d[1]).length).toBe(2);
    expect(t).toContain("1 roja · 4 de 5 bien");
    expect(t).toContain("1 ámbar · 3 de 4 bien");
    expect(t).toContain("7 de 7 bien");
  });

  it("no se pierde ninguna comprobación: las 26 siguen dentro de sus bloques", () => {
    const enBloques = html.split("dp-bqs")[1] ?? "";
    expect((enBloques.match(/class="dp-chk[ "]/g) ?? []).length).toBe(26);
  });

  it("el registro por días y en hora de España", () => {
    expect(t).toContain("Lo último que ha pasado");
    expect(t).toContain("hora de España");
    expect(t).toMatch(/Domingo 6 16:27:42 Resultados sellado · Magomed Tuchalov/);
    expect(t).toMatch(/02:34:53 Bucle del directo/);
    expect(t).toMatch(/Sábado 5 22:46:23 Bucle del directo/);
  });

  it("la puerta a /directo con la clave y la hora de la consulta", () => {
    expect(html).toContain('href="/directo?k=k-de-prueba"');
    expect(t).toContain("Consultado domingo 6-dic · 20:56 · 19:56Z");
  });

  it("nada de bloques dentro de un <p> (React #418) y un solo h1", () => {
    const malos = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
      .filter((m) => /<(div|section|ul|ol|li|p|h\d)\b/.test(m[1]));
    expect(malos).toEqual([]);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
  });
});
