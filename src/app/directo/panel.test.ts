import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// El botón de refresco usa el router de Next; aquí no hay router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { escenaA, escenaB, escenaC } from "@/app/directo/__fixtures__/escenas-1105";
import { PanelDirecto } from "@/app/directo/panel";

// [n-7] /directo con el diseño nuevo («Marcador + Pulso»), pintado con las tres
// escenas REALES de la 1105 (despacho.md). Lo que se fija: el estado nuevo
// «Esperando la decisión» en lugar del rojo falso, y que no se pierde NADA de
// lo que enseñaba el panel viejo.

const pintar = (d: ReturnType<typeof escenaA>) => renderToStaticMarkup(h(PanelDirecto, { d, clave: "k-de-prueba" }));
const texto = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** React #418: un bloque dentro de un <p> rompe la hidratación. */
function bloquesDentroDeP(html: string): string[] {
  return [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => m[1])
    .filter((dentro) => /<(div|section|ul|ol|li|p|h\d)\b/.test(dentro));
}

describe("[n-7] /directo · escena B, 16:10Z: el combate 3 esperando la decisión", () => {
  const html = pintar(escenaB());
  const t = texto(html);

  it("NO dice SE ESTÁ PERDIENDO: dice Esperando la decisión, en la placa blanca", () => {
    expect(html).toContain('data-nivel="decision"');
    expect(t).toContain("Esperando la decisión");
    expect(t).not.toMatch(/se está perdiendo/i);
    expect(html).not.toContain("dp-ver--mal");
  });

  it("dice a qué hora acabó el asalto (hora de España) y que no hay nada que hacer", () => {
    expect(t).toContain("El último asalto acabó a las 17:05");
    expect(t).toContain("Es normal: no hay nada que hacer.");
    expect(t).toContain("Combate 3 · Andrusca vs Osmanli: fin del R3 de 3 hace 4 min 46 s.");
  });

  it("«Ahora mismo» y «La noche» lo cuentan igual: el 3, esperando", () => {
    expect(t).toContain("combate 3 de 14 · fin del R3 · esperando la decisión");
    expect(t).toContain("2 de 14 terminados · el 3 esperando la decisión");
    expect(html).toMatch(/class="dp-nd dp-nd--wait" title="3\. Pavel Andrusca vs Mehemmedeli Osmanli"/);
  });

  it("el pulso rotula el hueco final como «esperando la decisión»", () => {
    expect(html).toMatch(/class="dp-zona dp-zona--ojo"[^>]*><span>esperando la decisión<\/span>/);
  });

  it("las cifras del contador parado van apagadas, no en rojo", () => {
    expect(t).toContain("esperando la decisión: el contador se para");
    expect(html).not.toMatch(/dp-fig mal|dp-led--mal/);
  });
});

describe("[n-7] /directo · escena A, 17:35Z: grabando el combate 7", () => {
  const html = pintar(escenaA());
  const t = texto(html);

  it("Grabando, con el marcador de tres cifras: 9 · 10 s · 213", () => {
    expect(html).toContain('data-nivel="grabando"');
    expect(t).toMatch(/Ritmo 9 muestras en 5 min Última 10 s desde la última escritura Muestras 213/);
  });

  it("combate 7 de 14 en el R2, y el 7 en rojo en «La noche»", () => {
    expect(t).toContain("combate 7 de 14 · R2 · 3:01");
    expect(t).toContain("6 de 14 terminados · en curso el 7");
    expect(html).toMatch(/class="dp-nd dp-nd--live" title="7\. Abdul Hussein vs Hecher Sosa"/);
  });

  it("el pulso de la última hora: 60 barras y la marca de cada combate", () => {
    const barras = html.match(/<div class="dp-bars">([\s\S]*?)<\/div><div class="dp-eje">/)?.[1] ?? "";
    expect((barras.match(/<i\b/g) ?? []).length).toBe(60);
    expect(t).toContain("C7");
    expect(t).toContain("16:35Z");
    expect(t).toContain("ahora · 17:35Z");
  });

  it("el KO del combate 6 (End R2 → Final en 3 min) no sale como «sin muestras»", () => {
    expect(t).toContain("esperando el resultado");
    expect(t).not.toContain("sin muestras");
    expect(html).not.toContain("dp-zona--mal");
  });
});

describe("[n-7] /directo · escena C, domingo: la velada grabada", () => {
  const html = pintar(escenaC());
  const t = texto(html);

  it("Grabada, «Nada en curso» y la película combate a combate", () => {
    expect(html).toContain('data-nivel="grabada"');
    expect(t).toContain("Nada en curso");
    expect(t).not.toContain("Machado Garry vs Yaroslav Amosov · Final");
    expect(t).toContain("La película · muestras por combate · 421 en total");
    expect(html).not.toContain("dp-bars");
  });

  it("la velada de otro día lleva el día delante de la hora", () => {
    expect(t).toMatch(/Primer combate sáb 16:00/);
  });
});

describe("[n-7] /directo · no se pierde nada de lo de antes", () => {
  for (const [nombre, escena] of [["A", escenaA], ["B", escenaB], ["C", escenaC]] as const) {
    const html = pintar(escena());
    const t = texto(html);

    it(`escena ${nombre}: los tres puestos con todas sus filas`, () => {
      for (const fila of [
        "En antena", "Evento", "Primer combate", "Cartelera principal", "Ahora mismo",
        "La grabación", "Ritmo", "Última escritura", "Muestras", "Peleas con película", "Filas vivas",
        "Resultados", "Combates sellados", "250+ es éxito", "lo que pinta /en-vivo",
      ]) expect(t).toContain(fila);
      expect(t).not.toContain("Estelar");
    });

    it(`escena ${nombre}: la puerta a /estado con la clave, la nota de lo que no ve y la hora`, () => {
      expect(html).toContain('href="/estado?k=k-de-prueba"');
      expect(t).toContain("no prueba nada");
      expect(t).toContain("Projects/despacho");
      expect(t).toMatch(/Medido \d\d:\d\d · \d\d:\d\dZ/);
    });

    it(`escena ${nombre}: nada de bloques dentro de un <p> (React #418)`, () => {
      expect(bloquesDentroDeP(html)).toEqual([]);
    });

    it(`escena ${nombre}: un solo h1`, () => {
      expect(html.match(/<h1\b/g)).toHaveLength(1);
    });
  }
});
