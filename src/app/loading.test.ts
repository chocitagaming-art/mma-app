import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import HomeLoading from "@/app/loading";

// The home's skeleton (d-1, final/v2/carga.html?vista=portada): the new home's
// first screen in its order — ticker, C header over the arena, tape,
// Resultados — drawn with the system's .sk shapes, and a stage as tall as the
// real one (.cara--portada), so nothing jumps when the page swaps in.
describe("/: el esqueleto de carga de la portada", () => {
  const html = renderToStaticMarkup(createElement(HomeLoading));

  it("dice que carga y pinta de verdad el h1 fijo de la portada", () => {
    expect(html).toMatch(/^<div class="pcarga" aria-busy="true">/);
    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando la portada…");
    const h1s = html.match(/<h1[\s>][\s\S]*?<\/h1>/g) ?? [];
    expect(h1s).toHaveLength(1);
    expect((h1s[0] ?? "").replace(/<[^>]+>/g, "")).toBe("Inteligenciade combate");
  });

  it("va en el orden de la portada nueva: cinta, cabecera C, comparativa y Resultados", () => {
    const at = (needle: string) => {
      const i = html.indexOf(needle);
      expect(i, `falta ${needle}`).toBeGreaterThanOrEqual(0);
      return i;
    };
    const order = [
      at('class="pcarga__tk"'),
      at('class="pcarga__cx air dark"'),
      at("Próxima velada"),
      at('class="pcarga__tape"'),
      at(">Resultados</h2>"),
      at('class="board pcarga__board"'),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.match(/<span class="sk sk--t"><\/span><span class="sk sk--t"><\/span><span class="sk sk--t"><\/span>/g)).toHaveLength(7);
    expect(html.match(/class="fr"/g)).toHaveLength(5);
  });

  it("sin listas de verdad ni el <Skeleton> de shadcn: solo las formas del sistema", () => {
    expect(html).not.toMatch(/<(ol|ul|li|table)[\s>]/);
    expect(html).not.toContain('data-slot="skeleton"');
    expect(html).toContain('class="sk ');
  });

  it("la cabecera mide lo mismo que la real (--stage de .cara--portada)", () => {
    const css = readFileSync(join(process.cwd(), "src/app/retransmision.css"), "utf8");
    const stage = /\.cara--portada\{--stage:([^}]+)\}/.exec(css)?.[1];
    expect(stage, "la portada real ya no declara su --stage").toBeTruthy();
    expect(css).toContain(`.pcarga__cx{--stage:${stage};`);
    expect(css).toMatch(/\.pcarga__stage\{[^}]*height:var\(--stage\)/);
  });
});
