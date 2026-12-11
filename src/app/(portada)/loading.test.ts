import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import HomeLoading from "@/app/(portada)/loading";

// The home's skeleton (d-1, final/v2/carga.html?vista=portada): the new home's
// first screen in its order — ticker, C header over the arena, tape,
// Resultados — drawn with the system's .sk shapes, and a stage as tall as the
// real one (.cara--portada), so nothing jumps when the page swaps in.
describe("/: el esqueleto de carga de la portada", () => {
  const html = renderToStaticMarkup(createElement(HomeLoading));

  // Painted, but NOT an <h1>: while the page swaps in, the skeleton and the
  // real page live together for a moment, and two h1 broke the e2e that
  // measures the home header in production (and a screen reader would hear two
  // main headings). The real h1 is the page's.
  it("dice que carga y pinta el titular fijo de la portada, sin ser un h1", () => {
    expect(html).toMatch(/^<div class="pcarga" aria-busy="true">/);
    expect(html).toContain('role="status"');
    expect(html).toContain("Cargando la portada…");
    expect(html).not.toMatch(/<h1[\s>]/);
    const titular = html.match(/<p class="pcarga__h"[^>]*>[\s\S]*?<\/p>/)?.[0] ?? "";
    // Each <br> is a line break: read as spaces, the three lines make the sentence.
    expect(titular.match(/<br\/?>/g) ?? []).toHaveLength(2);
    expect(titular.replace(/<br\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()).toBe(
      "Estadísticas y predicciones de cada combate de la UFC",
    );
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

  // [d-9] The home's skeleton is the (portada) group's, not the root's: the
  // root loading.tsx is the fallback of EVERY route, and React 19.2 holds it on
  // screen up to 300 ms, so /fights or /en-vivo opened cold showed the home.
  it("vive en el route group (portada), junto a la portada, y no en la raíz", () => {
    const app = join(process.cwd(), "src/app");
    expect(existsSync(join(app, "(portada)/page.tsx")), "la portada no está en (portada)").toBe(true);
    expect(existsSync(join(app, "page.tsx")), "queda una portada en la raíz").toBe(false);
    expect(readFileSync(join(app, "loading.tsx"), "utf8")).not.toContain("pcarga");
  });

  it("la cabecera mide lo mismo que la real (--stage de .cara--portada)", () => {
    const css = readFileSync(join(process.cwd(), "src/app/retransmision.css"), "utf8");
    const stage = /\.cara--portada\{--stage:([^}]+)\}/.exec(css)?.[1];
    expect(stage, "la portada real ya no declara su --stage").toBeTruthy();
    expect(css).toContain(`.pcarga__cx{--stage:${stage};`);
    expect(css).toMatch(/\.pcarga__stage\{[^}]*height:var\(--stage\)/);
  });
});
