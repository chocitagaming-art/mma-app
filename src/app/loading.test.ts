import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import RootLoading from "@/app/loading";

// [d-9] The ROOT loading.tsx is the first Suspense fallback of EVERY route:
// Next 16 sends it as the first boundary of <main> even on routes that have
// their own loading.tsx, and React 19.2 holds a fallback on screen up to
// 300 ms before revealing what streamed in. While it was the home's skeleton,
// /fights/[id], /en-vivo or /enfrentamiento opened cold showed «Cargando la
// portada…» for 300-500 ms. Now it names no page and draws no other page's
// shapes: the home's skeleton lives in app/(portada)/loading.tsx.
describe("el loading.tsx raíz: un respaldo neutro para todas las rutas", () => {
  const html = renderToStaticMarkup(createElement(RootLoading));
  const text = html.replace(/<[^>]+>/g, "");

  it("anuncia la carga de forma genérica, con role=status y aria-busy", () => {
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/<[^>]+role="status"[^>]*>Cargando…</);
    expect(text).toBe("Cargando…");
  });

  it("no es el esqueleto de ninguna página: ni la portada ni sus formas", () => {
    expect(text.toLowerCase()).not.toContain("portada");
    expect(html).not.toContain("pcarga");
    expect(html).not.toMatch(/class="[^"]*\bsk\b/);
    expect(html).not.toMatch(/<h[1-6][\s>]/);
    expect(html).not.toMatch(/<(ol|ul|li|table|a|img)[\s>]/);
  });

  // Without a height, <main> (flex-1) collapses around it and the footer rises
  // into view, then drops when the page arrives. It covers the screen on the
  // house's dark background instead.
  it("ocupa la pantalla sobre el fondo de la casa, para que el pie no suba y baje", () => {
    const root = /^<div class="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(root.split(" ")).toEqual(expect.arrayContaining(["bg-background", "min-h-screen"]));
  });
});
