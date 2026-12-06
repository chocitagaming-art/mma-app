import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── /eventos/[id] pasado: «El estelar, en cifras» y «La noche, en 4 cifras» ──
// t1/estelar-cifras, maqueta A del 6-dic-2026. Bajo el titular («Kopylov gana a
// Adesanya a los puntos») había un hueco de ~600 px. Ahora:
//   · a 1440: los dos bloques van en la PRIMERA columna, debajo del titular y a
//     la izquierda de la foto del ganador;
//   · a 390: debajo de la foto del ganador y ANTES de «Favorito de las casas».
// Y en los dos anchos, nada se sale de la pantalla ni de su panel.
// /eventos/1105 (Adesanya vs. Kopylov, 5-dic-2026) tiene la muestra del
// directo del estelar y 14 combates con resultado (base, 6-dic). Si en la base
// que haya delante le falta alguno de los dos bloques, el test SE SALTA (un
// cambio de datos no pone rojo el megatest, como e2e/botones.spec.ts): que el
// código pinta los bloques lo vigila event-figures-page.test.ts, sin base.

const EVENTO = "/eventos/1105";

const PNG_RELLENO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  "base64",
);

// El service worker de la PWA sirve el CSS viejo: mediría la maquetación de antes.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark",
    "cada test fija su viewport y el tema no cambia la geometría: basta un proyecto",
  );
  await page.route("**/*", (route) => {
    const peticion = route.request();
    if (peticion.url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return peticion.resourceType() === "image"
      ? route.fulfill({ status: 200, contentType: "image/png", body: PNG_RELLENO })
      : route.abort();
  });
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
});

type Caja = { top: number; bottom: number; left: number; right: number };

async function abrir(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(EVENTO);
  await page.locator("main").first().waitFor();
  test.skip(
    (await page.locator("section.ecf").count()) === 0 || (await page.locator("section.ncf").count()) === 0,
    `${EVENTO} sin estadísticas del estelar o sin resultados en esta base`,
  );
  await expect(page.getByRole("heading", { level: 2, name: "El estelar, en cifras" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /^La noche, en \d cifras$/ })).toBeVisible();
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
}

async function cajas(page: Page) {
  return page.evaluate(() => {
    const caja = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`no encuentro ${sel}`);
      const r = el.getBoundingClientRect();
      if (r.width === 0) throw new Error(`${sel} sin caja`); // sin caja = verde falso
      return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right };
    };
    // Lo que se sale de su panel: cada hijo de las dos secciones, contra ellas.
    const fuera: string[] = [];
    for (const sel of [".ecf", ".ncf"]) {
      const sec = document.querySelector(sel)!;
      const s = sec.getBoundingClientRect();
      for (const el of sec.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || getComputedStyle(el).display === "none") continue;
        if (r.left < s.left - 1 || r.right > s.right + 1) {
          fuera.push(`${sel} > ${el.className || el.tagName}: ${r.left.toFixed(0)}-${r.right.toFixed(0)} en ${s.left.toFixed(0)}-${s.right.toFixed(0)}`);
        }
      }
    }
    // Las barras del estelar: la más larga (la de quien se lleva la cifra) y
    // el carril, que no se ve (una barra a 0 es «sin barra»).
    const rellenos = [...document.querySelectorAll(".ecf .mir__bar i")].map((el) => el.getBoundingClientRect().width);
    const carril = getComputedStyle(document.querySelector(".ecf .mir__bar")!).backgroundColor;
    return {
      barraMax: Math.max(...rellenos),
      carril,
      titular: caja(".res-top > .titular"),
      ganador: caja(".rh__win"),
      pie: caja(".rh__win figcaption"),
      cifras: caja(".res-cifras"),
      estelar: caja(".ecf"),
      noche: caja(".ncf"),
      casas: caja(".acierto"),
      fuera,
    };
  }) as Promise<
    Record<"titular" | "ganador" | "pie" | "cifras" | "estelar" | "noche" | "casas", Caja> & {
      fuera: string[];
      barraMax: number;
      carril: string;
    }
  >;
}

test(`${EVENTO} a 1440: las cifras, en la primera columna bajo el titular`, async ({ page }) => {
  await abrir(page, 1440, 1000);
  const c = await cajas(page);
  expect(c.cifras.top, "las cifras empiezan debajo del titular").toBeGreaterThanOrEqual(c.titular.bottom);
  expect(c.cifras.top - c.titular.bottom, "y pegadas a él, sin el hueco de antes").toBeLessThan(80);
  expect(Math.abs(c.cifras.left - c.titular.left), "en la columna del titular").toBeLessThanOrEqual(1);
  expect(c.cifras.right, "a la izquierda de la foto del ganador").toBeLessThanOrEqual(c.ganador.left + 1);
  expect(c.ganador.top, "la foto, arriba (como la maqueta), no al pie de las cifras").toBeLessThan(c.cifras.top);
  expect(c.noche.top, "la noche, debajo del estelar").toBeGreaterThan(c.estelar.bottom);
  expect(c.fuera).toEqual([]);
  expect(c.barraMax, "las barras, como la maqueta (110 px), no recortadas").toBeGreaterThanOrEqual(100);
  expect(c.carril, "sin carril gris: una barra a 0 no se ve").toBe("rgba(0, 0, 0, 0)");
  await expectNoHorizontalOverflow(page, `${EVENTO} a 1440`);
});

test(`${EVENTO} a 390: las cifras, entre la foto del ganador y «Favorito de las casas»`, async ({ page }) => {
  await abrir(page, 390, 844);
  const c = await cajas(page);
  expect(c.cifras.top, "debajo de la foto del ganador").toBeGreaterThan(c.ganador.top);
  expect(c.cifras.bottom, "y antes de «Favorito de las casas»").toBeLessThanOrEqual(c.casas.top);
  expect(c.noche.top, "la noche, debajo del estelar").toBeGreaterThan(c.estelar.bottom);
  expect(c.fuera).toEqual([]);
  // Maqueta del móvil: la etiqueta encima y las barras en el centro (~100 px), no de 26 px.
  expect(c.barraMax, "las barras se leen en el móvil").toBeGreaterThanOrEqual(80);
  expect(c.carril, "sin carril gris").toBe("rgba(0, 0, 0, 0)");
  // La versión corta de cada caja (maqueta del móvil), no la larga.
  await expect(page.locator(".ncf__short").first()).toBeVisible();
  await expect(page.locator(".ncf__long").first()).toBeHidden();
  await expectNoHorizontalOverflow(page, `${EVENTO} a 390`);
});

test(`${EVENTO} entre 1024 y 1366: nada se sale de su panel`, async ({ page }) => {
  await abrir(page, 1024, 900);
  for (const width of [1024, 1180, 1181, 1280, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))));
    const c = await cajas(page);
    expect.soft(c.fuera, `a ${width}`).toEqual([]);
    expect.soft(c.cifras.top, `a ${width}: debajo del titular`).toBeGreaterThanOrEqual(c.titular.bottom);
    // El pie del ganador («Gana · Roman Kopylov · Decisión») no se mete bajo el panel de las cifras.
    expect.soft(c.pie.left, `a ${width}: el pie del ganador, fuera de las cifras`).toBeGreaterThanOrEqual(c.cifras.right - 1);
    // Y pegadas a él: a 1024-1180 empezaban bajo la foto del ganador, ~350 px más abajo.
    expect.soft(c.cifras.top - c.titular.bottom, `a ${width}: sin hueco bajo el titular`).toBeLessThan(80);
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});
