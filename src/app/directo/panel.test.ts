import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// El botón de refresco usa el router de Next; aquí no hay router.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { escenaA, escenaB, escenaC, escenaD } from "@/app/directo/__fixtures__/escenas-1105";
import { PanelDirecto, rotuloCabe } from "@/app/directo/panel";
import { decidir } from "@/lib/directo/consulta";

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
    // [n-7 rev] Son 4 min: el rótulo no cabe dentro del hueco y va en la
    // leyenda, que también sale en el ordenador (ver el bloque «n-7 rev»).
    expect(html).toMatch(/class="dp-zona dp-zona--ojo"[^>]*><\/div>/);
    expect(html).toMatch(/<div class="dp-pulso__k">(<span[^>]*><i><\/i>[^<]*<\/span>)*<span class="ojo"><i><\/i>esperando la decisión<\/span>/);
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

// [n-7 rev] En el ordenador los rótulos de los huecos se montaban unos sobre
// otros: «ESPERANDO EL RESULTADO» (~187 px, sin partir) dentro del hueco de
// 3 min del KO del combate 6 (~32 px a 1440) tapaba el «ENTRE COMBATES» de al
// lado, y la leyenda iba oculta. Ahora el rótulo va dentro del hueco solo si
// cabe en el pulso más estrecho del ordenador (~390 px); si no, a la leyenda,
// que en el ordenador sale con los que no caben.
const zonasConRotulo = (html: string) =>
  [...html.matchAll(/<div class="dp-zona[^"]*"[^>]*>(<span>[^<]*<\/span>)?<\/div>/g)].map((m) => m[1] ?? null);
const leyenda = (html: string) => html.match(/<div class="dp-pulso__k[^"]*">[\s\S]*?<\/div>/)?.[0] ?? "";

describe("[n-7 rev] el pulso · los rótulos que no caben en su hueco van a la leyenda", () => {
  it("escena A (1440): ni el KO de 3 min ni los huecos de 5 y 9 min llevan rótulo dentro", () => {
    const html = pintar(escenaA());
    expect(zonasConRotulo(html)).toEqual([null, null, null]);
    const k = leyenda(html);
    expect(k).toMatch(/^<div class="dp-pulso__k">/); // también en el ordenador
    expect(k).toContain("esperando el resultado");
    expect(k).toContain("hueco: entre combates");
    expect(k).not.toContain("dp-k-movil");
  });

  it("escena B (16:10Z): los 4 min de espera van en la leyenda, en ámbar", () => {
    const html = pintar(escenaB());
    expect(html).toMatch(/class="dp-zona dp-zona--ojo"[^>]*><\/div>/);
    expect(leyenda(html)).toMatch(/<span class="ojo"><i><\/i>esperando la decisión<\/span>/);
  });

  it("un hueco ancho (30 min entre combates) sí lleva su rótulo dentro, y la leyenda queda solo para el móvil", () => {
    const d = escenaB();
    d.pulso = { ...d.pulso!, zonas: [{ desde: 20, hasta: 50, tipo: "entre" }] };
    const html = pintar(d);
    expect(zonasConRotulo(html)).toEqual(["<span>entre combates</span>"]);
    expect(leyenda(html)).toMatch(/^<div class="dp-pulso__k dp-pulso__k--movil">/);
  });

  it("el umbral, por rótulo: lo que mide el texto contra el pulso más estrecho del ordenador", () => {
    const cabe = (tipo: "entre" | "decision" | "resultado" | "sin-muestras", min: number) =>
      rotuloCabe({ desde: 0, hasta: min, tipo });
    expect([cabe("resultado", 29), cabe("resultado", 30)]).toEqual([false, true]);
    expect([cabe("decision", 27), cabe("decision", 28)]).toEqual([false, true]);
    expect([cabe("entre", 19), cabe("entre", 20)]).toEqual([false, true]);
    expect([cabe("sin-muestras", 16), cabe("sin-muestras", 17)]).toEqual([false, true]);
  });
});

describe("[b-ko-rojo] /directo · escena D, 17:17:20Z: el combate 6 tras el KO", () => {
  const html = pintar(escenaD());
  const t = texto(html);

  it("NO dice SE ESTÁ PERDIENDO: dice Esperando el resultado (tras un KO no hay jueces)", () => {
    expect(html).toContain('data-nivel="decision"');
    expect(t).toContain("Esperando el resultado");
    expect(t).not.toMatch(/se está perdiendo/i);
    expect(t).not.toMatch(/esperando la decisión/i);
    expect(html).not.toContain("dp-ver--mal");
  });

  it("dice a qué hora acabó el asalto (hora de España) y cuánto lleva", () => {
    expect(t).toContain("El R2 acabó a las 18:13");
    expect(t).toContain("Combate 6 · Rebecki vs Brener: fin del R2 de 3 hace 3 min 23 s.");
  });

  it("«Ahora mismo», «La noche» y la última escritura lo cuentan igual: el 6, esperando el resultado", () => {
    expect(t).toContain("combate 6 de 14 · fin del R2 · esperando el resultado");
    expect(t).toContain("5 de 14 terminados · el 6 esperando el resultado");
    expect(t).toContain("esperando el resultado: el contador se para");
    expect(html).toMatch(/class="dp-nd dp-nd--wait" title="6\. Mateusz Rebecki vs Elves Brener"/);
  });

  it("las cifras del contador parado van apagadas, no en rojo", () => {
    expect(html).not.toMatch(/dp-fig mal|dp-led--mal/);
  });

  it("sin bloques dentro de un <p> (React #418)", () => {
    expect(bloquesDentroDeP(html)).toEqual([]);
  });

  it("pasado el techo de 5 min ya no es espera: vuelve el rojo (el mismo que el pulso, «sin muestras»)", () => {
    const tarde = pintar(escenaD("2026-12-05T17:19:30.000Z"));
    expect(tarde).toContain('data-nivel="perdiendose"');
  });
});

describe("[codex] /directo · «Combates sellados» cuenta combate a combate", () => {
  it("uno con ganador sin método y otro NC con método sin ganador: 2 / 2, en verde", () => {
    const d = { ...escenaC(), resultados: { total: 2, conGanador: 1, conMetodo: 1, sellados: 2 } };
    const html = pintar(d);
    expect(html).toMatch(/<span class="dp-led" aria-hidden="true"><\/span><span class="dp-row__e">Combates sellados<\/span><span class="dp-row__v">2 \/ 2</);
  });
});

describe("[b-ko-rojo rev] /directo · escena D: la placa no da el KO por hecho ni repite el parte", () => {
  const html = pintar(escenaD());
  const t = texto(html);

  it("la sub dice solo el hecho: qué asalto acabó, a qué hora, y que ESPN no ha dado ni el siguiente ni el resultado", () => {
    expect(t).toContain("El R2 acabó a las 18:13 y ESPN aún no ha dado ni el R3 ni el resultado.");
    expect(t).not.toMatch(/no ha seguido/i);
    expect(t).not.toMatch(/Es normal tras un KO/i);
  });

  it("la explicación sale una sola vez (en el parte), no dos seguidas", () => {
    expect(t.match(/no hay nada que hacer/gi) ?? []).toHaveLength(1);
    expect(t.match(/ha sido KO/gi) ?? []).toHaveLength(1);
  });

  it("con STATUS_END_OF_FIGHT, la sub dice que ESPN ya dio el combate por acabado", () => {
    const d = escenaD();
    const t2 = texto(pintar({ ...d, decision: d.decision ? { ...d.decision, finDelCombate: true } : null }));
    expect(t2).toContain("ESPN dio el combate por acabado en el R2 a las 18:13 y aún no el resultado.");
  });

  it("con STATUS_END_OF_FIGHT, la sub y el parte no repiten la misma frase", () => {
    // [e-umbral] 17:16:30Z (154 s) and not 17:15:11Z (74 s): up to 140 s the «End R2» is the break now
    const d = escenaD("2026-12-05T17:16:30.000Z");
    const { parte } = decidir({
      ventanaAbierta: true, yaTermino: false, muestras: 196, ritmo: 5, silencioSegundos: 74,
      asaltoRodando: true, silencioVivasSegundos: 10, combatesTotales: 14, combatesResueltos: 5,
      decision: { esperaSegundos: 74, etiqueta: "Combate 6 · Rebecki vs Brener", asalto: 2, asaltosProgramados: 3,
        espera: "resultado", finDelCombate: true },
    });
    const t2 = texto(pintar({ ...d, parte, decision: d.decision ? { ...d.decision, finDelCombate: true } : null }));
    expect(t2.match(/tras un KO/gi) ?? []).toHaveLength(1);
    expect(t2.match(/no hay nada que hacer/gi) ?? []).toHaveLength(1);
  });
});
