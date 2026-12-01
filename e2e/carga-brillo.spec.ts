import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// Remodelación s22, «carga-brillo» (final/v2/carga.html, approved 28-nov): the
// grey blocks of every loading.tsx carry a soft band of light that crosses
// them in a loop (a ::after moved only with transform: translateX). With
// prefers-reduced-motion: reduce the band does not move and the blocks stand
// still.
//
// The skeleton is caught for real: a client navigation from a calm page to
// the route, holding the route's RSC answer (not its prefetch, which brings
// loading.tsx) until the skeleton has been measured. Two routes, /fighters
// and /eventos: both wear the system's own `.sk` since r-15 (1-dic-2026;
// /eventos used shadcn's <Skeleton>, `data-slot="skeleton"`, the old template).

const RUTAS = [
  { ruta: "/fighters", bloque: '[aria-busy="true"] .sk', nombre: "luchadores (.sk)" },
  { ruta: "/eventos", bloque: '[aria-busy="true"] .sk', nombre: "eventos (.sk)" },
] as const;

type NextWindow = { next: { router: { prefetch(href: string): void; push(href: string): void } } };

const visible = (selector: string) => `${selector} >> visible=true`;

type Brillo = {
  animacion: string;
  duracion: string;
  iteraciones: string;
  opacidad: string;
  animacionBloque: string;
  posicionBloque: string;
  overflowBloque: string;
};

async function abrirEsqueleto(page: Page, ruta: string, bloque: string): Promise<() => void> {
  await page.goto("/privacidad");
  await esperarHidratacion(page);
  let soltar = () => {};
  const suelta = new Promise<void>((ok) => {
    soltar = ok;
  });
  await page.route(`**${ruta}*`, async (route) => {
    const cabeceras = route.request().headers();
    if (cabeceras["rsc"] && !cabeceras["next-router-prefetch"]) await suelta;
    return route.continue();
  });
  // The header links to these routes sit in a dropdown or the closed mobile
  // menu, so nothing prefetches them by itself (only links in view are). The
  // app router does it by hand: the prefetch brings loading.tsx, the push is
  // the navigation whose answer stays held.
  await page.evaluate((r) => (window as unknown as NextWindow).next.router.prefetch(r), ruta);
  await page.waitForTimeout(1200);
  await page.evaluate((r) => (window as unknown as NextWindow).next.router.push(r), ruta);
  await expect(page.locator(visible(bloque)).first(), `${ruta}: no sale el esqueleto`).toBeVisible();
  return soltar;
}

function leerBrillo(page: Page, bloque: string): Promise<Brillo> {
  return page.locator(visible(bloque)).first().evaluate((el) => {
    const tras = getComputedStyle(el, "::after");
    const propio = getComputedStyle(el);
    return {
      animacion: tras.animationName,
      duracion: tras.animationDuration,
      iteraciones: tras.animationIterationCount,
      opacidad: tras.opacity,
      animacionBloque: propio.animationName,
      posicionBloque: propio.position,
      overflowBloque: propio.overflow,
    };
  });
}

for (const { ruta, bloque, nombre } of RUTAS) {
  test(`el esqueleto de ${nombre} lleva el brillo en bucle`, async ({ page }) => {
    const soltar = await abrirEsqueleto(page, ruta, bloque);
    const brillo = await leerBrillo(page, bloque);
    // The band moves: it is mid-sweep, so its transform is not the start one.
    const recorrido = await page.locator(visible(bloque)).first().evaluate(async (el) => {
      const x = () => new DOMMatrix(getComputedStyle(el, "::after").transform).m41;
      const a = x();
      await new Promise((r) => setTimeout(r, 300));
      return { a, b: x(), ancho: el.getBoundingClientRect().width };
    });
    soltar();
    console.log(`${ruta}: ${JSON.stringify({ ...brillo, recorrido })}`);
    expect(brillo.animacion).toBe("sk-shine");
    expect(brillo.duracion).toBe("1.4s");
    expect(brillo.iteraciones).toBe("infinite");
    expect(Number(brillo.opacidad)).toBeGreaterThan(0);
    expect(brillo.posicionBloque, "el bloque recorta su brillo").not.toBe("static");
    expect(brillo.overflowBloque).toBe("hidden");
    if (recorrido.ancho > 4) expect(recorrido.b).not.toBe(recorrido.a);
  });

  test(`con movimiento reducido el esqueleto de ${nombre} se queda quieto`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const soltar = await abrirEsqueleto(page, ruta, bloque);
    const brillo = await leerBrillo(page, bloque);
    soltar();
    console.log(`${ruta} (reduce): ${JSON.stringify(brillo)}`);
    expect(brillo.animacion).toBe("none");
    expect(Number(brillo.opacidad)).toBe(0);
    expect(brillo.animacionBloque, "el bloque no late").toBe("none");
  });
}
