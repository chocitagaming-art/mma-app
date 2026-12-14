import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── /eventos/[id] pasado: «El estelar, en cifras» y «La noche, en 4 cifras» ──
// t1/estelar-cifras, maqueta A3 del 6-dic-2026 (la que eligió el dueño). Bajo
// el titular («Kopylov gana a Adesanya a los puntos») había un hueco de
// ~600 px. Ahora:
//   · desde 1248: el estelar en la PRIMERA columna, bajo el titular; la foto
//     del ganador acaba donde acaba el estelar, y la noche es una FILA a todo
//     lo ancho debajo de las tres columnas, con sus 4 cajas en una fila;
//   · de 901 a 1247: la noche, en 2 × 2, debajo de las casas y el póster (y
//     del ganador), y el estelar baja a su lado: a todo lo ancho dejaba
//     380-510 px vacíos bajo el póster;
//   · a 390: estelar bajo la foto del ganador y antes de «Favorito de las
//     casas»; la noche, la última, después del póster, en 2 columnas.
// Y en todos los anchos: las columnas acaban más o menos igual y nada se sale
// de la pantalla ni de su panel. Desde 1248 la caja de las casas mide lo que su
// contenido (juez-11, 14-dic-2026; antes se alargaba con ~175 px vacíos) y el
// póster acaba con el estelar (≤ 8 px de diferencia); de 901 a 1247 el
// salto de anchos deja hasta ~180 px bajo el estelar (< 200).
// Sin cifras del estelar (1042, 1043, 1094 a 6-dic) la cabecera lleva
// `res-top--sin-estelar` y la noche vuelve bajo el titular, 2 × 2: con la
// colocación A3 quedaban ~720 px vacíos bajo el titular.
// /eventos/1105 (Adesanya vs. Kopylov, 5-dic-2026) tiene la muestra del
// directo del estelar y 14 combates con resultado (base, 6-dic). Si en la base
// que haya delante le falta alguno de los dos bloques, el test SE SALTA (un
// cambio de datos no pone rojo el megatest, como e2e/botones.spec.ts): que el
// código pinta los bloques lo vigila event-figures-page.test.ts, sin base.

const EVENTO = "/eventos/1105";
/** Mayor diferencia admitida entre el final de las columnas (A3: «que no queden huecos»), de 901 a 1247. */
const HUECO_MAX = 200;
/** Desde 1248, con la caja de las casas y el póster al pie: las tres columnas acaban igual. */
const HUECO_FILA_ANCHA = 8;
/** Un evento pasado sin cifras del estelar (sin fight_stats ni muestra del directo; base, 6-dic). */
const SIN_ESTELAR = "/eventos/1094";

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

/**
 * Until React reveals the streamed page, loading.tsx (`.evd.carga`) is on
 * screen and the page sits in a hidden <div>: its sections already COUNT (the
 * skips below) and its classes already match, but nothing has a box. The
 * megatest of t1/integra-1206 measured there once (1094, «.res-top > .titular
 * sin caja», «Cargando el evento…» in the snapshot).
 */
async function sinEsqueleto(page: Page): Promise<void> {
  await expect(page.locator(".evd.carga"), "loading.tsx sigue en pantalla").toHaveCount(0);
}

async function abrir(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(EVENTO);
  await page.locator("main").first().waitFor();
  await sinEsqueleto(page);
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
        if (el.closest(".afiche")) continue; // el busto sale de su caja a propósito y ella lo recorta
        if (r.left < s.left - 1 || r.right > s.right + 1) {
          fuera.push(`${sel} > ${el.className || el.tagName}: ${r.left.toFixed(0)}-${r.right.toFixed(0)} en ${s.left.toFixed(0)}-${s.right.toFixed(0)}`);
        }
      }
    }
    // Las barras del estelar: la más larga (la de quien se lleva la cifra) y
    // el carril, que no se ve (una barra a 0 es «sin barra»).
    const rellenos = [...document.querySelectorAll(".ecf .mir__bar i")].map((el) => el.getBoundingClientRect().width);
    const carril = getComputedStyle(document.querySelector(".ecf .mir__bar")!).backgroundColor;
    // Las cajas de la noche: cuántas filas y cuántas por fila.
    const filas = new Map<number, number>();
    for (const el of document.querySelectorAll(".ncf__box")) {
      const top = Math.round(el.getBoundingClientRect().top);
      filas.set(top, (filas.get(top) ?? 0) + 1);
    }
    return {
      barraMax: Math.max(...rellenos),
      carril,
      cajasPorFila: [...filas.values()],
      titular: caja(".res-top > .titular"),
      ganador: caja(".rh__win"),
      pie: caja(".rh__win figcaption"),
      estelar: caja(".ecf"),
      noche: caja(".ncf"),
      casas: caja(".acierto"),
      finCasas: caja(".acierto > :last-child"),
      lado: caja(".res-side"),
      poster: caja(".ev-poster"),
      fuera,
    };
  }) as Promise<
    Record<"titular" | "ganador" | "pie" | "estelar" | "noche" | "casas" | "finCasas" | "lado" | "poster", Caja> & {
      fuera: string[];
      barraMax: number;
      carril: string;
      cajasPorFila: number[];
    }
  >;
}

type Medidas = Awaited<ReturnType<typeof cajas>>;

/** Cuánto acaba antes la columna más corta que la más larga, en px. */
function hueco(c: Medidas, filaAncha: boolean): number {
  // El póster, no .res-side: desde 1248 la columna se estira (acabaría igual
  // aunque su contenido no llegara).
  const finales = filaAncha
    ? [c.estelar.bottom, c.ganador.bottom, c.poster.bottom] // las tres columnas, sobre la noche
    : [c.estelar.bottom, c.noche.bottom]; // el estelar a la izquierda; ganador, casas y noche a la derecha
  return Math.max(...finales) - Math.min(...finales);
}

test(`${EVENTO} a 1440: el estelar bajo el titular y la noche, una fila a todo lo ancho`, async ({ page }) => {
  await abrir(page, 1440, 1000);
  const c = await cajas(page);
  expect(c.estelar.top, "el estelar empieza debajo del titular").toBeGreaterThanOrEqual(c.titular.bottom);
  expect(c.estelar.top - c.titular.bottom, "y pegado a él, sin el hueco de antes").toBeLessThan(80);
  expect(Math.abs(c.estelar.left - c.titular.left), "en la columna del titular").toBeLessThanOrEqual(1);
  expect(c.estelar.right, "a la izquierda de la foto del ganador").toBeLessThanOrEqual(c.ganador.left + 1);
  // A3: la foto baja hasta acabar con el estelar.
  expect(Math.abs(c.ganador.bottom - c.estelar.bottom), "la foto acaba donde acaba el estelar").toBeLessThanOrEqual(2);
  // La noche: debajo de las TRES columnas, de borde a borde, y sus 4 cajas en una fila.
  expect(c.noche.top, "la noche, debajo de las tres columnas").toBeGreaterThan(
    Math.max(c.estelar.bottom, c.ganador.bottom, c.lado.bottom, c.pie.bottom),
  );
  expect(Math.abs(c.noche.left - c.titular.left), "desde el borde izquierdo").toBeLessThanOrEqual(1);
  expect(Math.abs(c.noche.right - c.lado.right), "hasta el borde derecho").toBeLessThanOrEqual(1);
  expect(c.cajasPorFila, "las cajas de la noche, en una fila").toEqual([4]);
  // [juez-11] La caja de las casas acaba con su última línea, sin hueco dentro, y el póster acaba con el estelar.
  expect(c.casas.bottom - c.finCasas.bottom, "la caja de las casas, sin hueco al pie").toBeLessThanOrEqual(32);
  expect(hueco(c, true), "las tres columnas acaban igual").toBeLessThanOrEqual(HUECO_FILA_ANCHA);
  expect(c.fuera).toEqual([]);
  expect(c.barraMax, "las barras, como la maqueta (110 px), no recortadas").toBeGreaterThanOrEqual(100);
  expect(c.carril, "sin carril gris: una barra a 0 no se ve").toBe("rgba(0, 0, 0, 0)");
  await expectNoHorizontalOverflow(page, `${EVENTO} a 1440`);
});

test(`${EVENTO} a 390: el estelar entre la foto y «Favorito de las casas»; la noche, la última`, async ({ page }) => {
  await abrir(page, 390, 844);
  const c = await cajas(page);
  expect(c.estelar.top, "debajo de la foto del ganador").toBeGreaterThan(c.ganador.top);
  expect(c.estelar.bottom, "y antes de «Favorito de las casas»").toBeLessThanOrEqual(c.casas.top);
  expect(c.noche.top, "la noche, después del póster").toBeGreaterThanOrEqual(c.poster.bottom);
  expect(c.cajasPorFila, "en 2 columnas").toEqual([2, 2]);
  expect(c.fuera).toEqual([]);
  // Maqueta del móvil: la etiqueta encima y las barras en el centro (~100 px), no de 26 px.
  expect(c.barraMax, "las barras se leen en el móvil").toBeGreaterThanOrEqual(80);
  expect(c.carril, "sin carril gris").toBe("rgba(0, 0, 0, 0)");
  // La versión corta de cada caja (maqueta del móvil), no la larga.
  await expect(page.locator(".ncf__short").first()).toBeVisible();
  await expect(page.locator(".ncf__long").first()).toBeHidden();
  await expectNoHorizontalOverflow(page, `${EVENTO} a 390`);
});

test(`${EVENTO}: las cifras con dueño llevan su cartel, recortado por la caja y sin pisar las palabras`, async ({ page }) => {
  await abrir(page, 1440, 1000);
  for (const width of [1440, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await relayout(page);
    await page.locator(".ncf").scrollIntoViewIfNeeded();
    await expect
      .poll(
        () =>
          page
            .locator(".ncf .afiche img")
            // decode() and not naturalWidth: the filler is 1 px wide, and with the HD
            // srcset (500w at 263px) its natural width is 0.5, which reads as 0
            .evaluateAll(async (imgs) => {
              const good = await Promise.all(
                imgs.map((i) =>
                  (i as HTMLImageElement).decode().then(
                    () => true,
                    () => false,
                  ),
                ),
              );
              return good.filter(Boolean).length;
            }),
        { message: `a ${width}: las dos fotos cargan` },
      )
      .toBe(2);
    const cajas = await page.locator(".ncf__box").evaluateAll((els) =>
      els.map((el) => {
        const cartel = el.querySelector(".afiche");
        const texto = [...el.querySelectorAll(".ncf__long, .ncf__short")].find((t) => t.getClientRects().length > 0)!;
        const r = document.createRange();
        r.selectNodeContents(texto);
        return {
          cifra: el.getAttribute("data-cifra"),
          cartel: cartel ? cartel.getAttribute("class") : null,
          recorta: getComputedStyle(el).overflow,
          aire: cartel ? cartel.getBoundingClientRect().left - r.getBoundingClientRect().right : 0,
          foto: cartel ? (cartel.querySelector("img")?.getBoundingClientRect().height ?? 0) : 0,
        };
      }),
    );
    for (const c of cajas) {
      const conDueno = c.cifra === "fastest" || c.cifra === "upset";
      expect.soft(c.cartel != null, `a ${width}: ${c.cifra}`).toBe(conDueno);
      if (!conDueno) continue;
      expect.soft(c.cartel, `a ${width}: ${c.cifra}, con el color de su esquina`).toMatch(/afiche--(red|blue)/);
      expect.soft(c.recorta, `a ${width}: ${c.cifra}`).toBe("hidden");
      expect.soft(c.aire, `a ${width}: ${c.cifra}, el texto acaba antes del cartel`).toBeGreaterThanOrEqual(0);
      expect.soft(c.foto, `a ${width}: ${c.cifra}, el busto se ve`).toBeGreaterThan(60);
    }
  }
});

test(`${EVENTO} entre 901 y 1366: sin huecos grandes y nada se sale de su panel`, async ({ page }) => {
  await abrir(page, 1024, 900);
  for (const width of [901, 1024, 1180, 1181, 1247, 1248, 1280, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))));
    const c = await cajas(page);
    const filaAncha = width >= 1248;
    expect.soft(c.fuera, `a ${width}`).toEqual([]);
    expect.soft(c.estelar.top, `a ${width}: debajo del titular`).toBeGreaterThanOrEqual(c.titular.bottom);
    // Y pegado a él: a 1024-1180 empezaba bajo la foto del ganador, ~350 px más abajo.
    expect.soft(c.estelar.top - c.titular.bottom, `a ${width}: sin hueco bajo el titular`).toBeLessThan(80);
    // El pie del ganador («Gana · Roman Kopylov · Decisión») no se mete bajo el panel del estelar.
    expect.soft(c.pie.left, `a ${width}: el pie del ganador, fuera del estelar`).toBeGreaterThanOrEqual(c.estelar.right - 1);
    if (filaAncha) {
      expect.soft(c.noche.top, `a ${width}: la noche, debajo de las tres columnas`).toBeGreaterThan(
        Math.max(c.estelar.bottom, c.ganador.bottom, c.lado.bottom),
      );
      expect.soft(c.cajasPorFila, `a ${width}: las cajas, en una fila`).toEqual([4]);
    } else {
      expect.soft(c.noche.top, `a ${width}: la noche, después del póster`).toBeGreaterThanOrEqual(c.poster.bottom);
      expect.soft(c.noche.top, `a ${width}: y del ganador`).toBeGreaterThanOrEqual(c.pie.bottom);
      expect.soft(c.noche.left, `a ${width}: a la derecha del estelar`).toBeGreaterThanOrEqual(c.estelar.right);
      expect.soft(c.cajasPorFila, `a ${width}: en 2 × 2`).toEqual([2, 2]);
    }
    if (filaAncha) {
      expect.soft(hueco(c, true), `a ${width}: las tres columnas acaban igual`).toBeLessThanOrEqual(HUECO_FILA_ANCHA);
    } else {
      expect.soft(hueco(c, false), `a ${width}: las columnas acaban más o menos igual`).toBeLessThan(HUECO_MAX);
    }
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);
  }
});

// ── Sin cifras del estelar, y sin ganador ──
// Lo que miden: dónde acaba cada columna y que la noche no se salga.

type Columnas = {
  titular: Caja;
  ganador: Caja | null;
  noche: Caja;
  /** Lo último de la columna de la derecha (el póster, o la caja de las casas si no hay póster). */
  finLado: Caja | null;
  lado: Caja;
  estelar: Caja | null;
  cajasPorFila: number[];
  fuera: string[];
};

async function columnas(page: Page): Promise<Columnas> {
  return page.evaluate(() => {
    const caja = (sel: string) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0) throw new Error(`${sel} sin caja`);
      return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right };
    };
    const seguro = (sel: string) => {
      const c = caja(sel);
      if (!c) throw new Error(`no encuentro ${sel}`);
      return c;
    };
    const fuera: string[] = [];
    const s = document.querySelector(".ncf")!.getBoundingClientRect();
    for (const el of document.querySelectorAll(".ncf *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || getComputedStyle(el).display === "none") continue;
      if (el.closest(".afiche")) continue;
      if (r.left < s.left - 1 || r.right > s.right + 1) fuera.push(`${el.className || el.tagName}`);
    }
    const filas = new Map<number, number>();
    for (const el of document.querySelectorAll(".ncf__box")) {
      const top = Math.round(el.getBoundingClientRect().top);
      filas.set(top, (filas.get(top) ?? 0) + 1);
    }
    return {
      titular: seguro(".res-top > .titular"),
      ganador: caja(".rh__win"),
      noche: seguro(".ncf"),
      finLado: caja(".res-side > :last-child"),
      lado: seguro(".res-side"),
      estelar: caja(".ecf"),
      cajasPorFila: [...filas.values()],
      fuera,
    };
  });
}

const relayout = (page: Page) =>
  page.evaluate(() => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))));

/**
 * Simula otro evento sobre el 1105: quita `quitar` y pone `clase` a la
 * cabecera, y lo MANTIENE. React vuelve a montar la cabecera cuando quiere
 * (medido: tras un cambio de ancho, a veces a 901 y a veces a 1024, el bloque
 * había vuelto), así que un observador lo reaplica a cada cambio del DOM, y
 * se espera a verlo aplicado antes de medir.
 */
async function simular(page: Page, quitar: string, clase: string): Promise<void> {
  await page.evaluate(
    ([sel, cls]) => {
      const aplicar = () => {
        document.querySelector(sel)?.remove();
        const top = document.querySelector(".res-top");
        if (top && !top.classList.contains(cls)) top.classList.add(cls);
      };
      aplicar();
      new MutationObserver(aplicar).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    },
    [quitar, clase] as const,
  );
}

async function esperarSimulado(page: Page, quitar: string, clase: string): Promise<void> {
  await relayout(page);
  await expect
    .poll(() =>
      page.evaluate(
        ([sel, cls]) => document.querySelector(sel) == null && document.querySelector(".res-top")!.classList.contains(cls),
        [quitar, clase] as const,
      ),
    )
    .toBe(true);
  await relayout(page);
}

/** La noche bajo el titular y las columnas acabando más o menos igual. */
function comprobarSinEstelar(c: Columnas, donde: string, huecoMax: number) {
  expect.soft(c.estelar, `${donde}: sin bloque del estelar`).toBeNull();
  expect.soft(c.noche.top - c.titular.bottom, `${donde}: la noche, pegada bajo el titular`).toBeLessThan(80);
  expect.soft(Math.abs(c.noche.left - c.titular.left), `${donde}: en la columna del titular`).toBeLessThanOrEqual(1);
  if (c.ganador) {
    expect.soft(c.noche.right, `${donde}: a la izquierda del ganador`).toBeLessThanOrEqual(c.ganador.left + 1);
  }
  expect.soft(Math.max(...c.cajasPorFila), `${donde}: 2 por fila (2 × 2)`).toBe(2);
  expect.soft(c.fuera, `${donde}: nada se sale de la noche`).toEqual([]);
  // Sin casas ni póster (1094) la columna de la derecha está vacía: no cuenta.
  const finales = [c.noche, c.finLado, c.ganador].filter((x): x is Caja => x != null).map((x) => x.bottom);
  expect
    .soft(Math.max(...finales) - Math.min(...finales), `${donde}: las columnas acaban más o menos igual`)
    .toBeLessThan(huecoMax);
}

test(`${EVENTO} sin el bloque del estelar (simulado): la noche vuelve bajo el titular`, async ({ page }) => {
  // El HTML de un evento sin cifras del estelar es el del 1105 sin .ecf y con
  // la clase que pone page.tsx (event-figures-page.test.ts lo vigila): así se
  // mide siempre, con la base que haya.
  await abrir(page, 1024, 900);
  await simular(page, ".ecf", "res-top--sin-estelar");
  for (const width of [901, 1024, 1180, 1248, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await esperarSimulado(page, ".ecf", "res-top--sin-estelar");
    comprobarSinEstelar(await columnas(page), `a ${width}`, 200);
    await expectNoHorizontalOverflow(page, `${EVENTO} sin estelar a ${width}`);
  }
});

test(`${SIN_ESTELAR}, de verdad sin cifras del estelar: la noche bajo el titular`, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(SIN_ESTELAR);
  await page.locator("main").first().waitFor();
  await sinEsqueleto(page);
  test.skip(
    (await page.locator("section.ecf").count()) > 0 || (await page.locator("section.ncf").count()) === 0,
    `${SIN_ESTELAR} ya tiene cifras del estelar, o no tiene resultados, en esta base`,
  );
  await expect(page.locator(".res-top")).toHaveClass(/res-top--sin-estelar/);
  // The class is there while the streamed page still sits in React's hidden
  // <div> and loading.tsx is on screen: the counts and the class above match
  // it there (megatest of t1/integra-1206, «.res-top > .titular sin caja»,
  // with «Cargando el evento…» in the snapshot). Measure once it is shown.
  await expect(page.locator(".res-top > .titular")).toBeVisible();
  await expect(page.locator(".ncf")).toBeVisible();
  await esperarHidratacion(page);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await relayout(page);
    comprobarSinEstelar(await columnas(page), `${SIN_ESTELAR} a ${width}`, 200);
    await expectNoHorizontalOverflow(page, `${SIN_ESTELAR} a ${width}`);
  }
});

test(`${EVENTO} sin ganador (simulado): la noche a todo lo ancho, también de 901 a 1247`, async ({ page }) => {
  // Un empate o un sin resultado en el estelar: no hay foto (res-top--nowin).
  // De 901 a 1247 la noche se apretaba en la columna de 300 px.
  await abrir(page, 1024, 900);
  await simular(page, ".rh__win", "res-top--nowin");
  for (const width of [901, 1024, 1180, 1247, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await esperarSimulado(page, ".rh__win", "res-top--nowin");
    const c = await columnas(page);
    const estelar = c.estelar!;
    expect.soft(c.noche.top, `a ${width}: la noche, debajo del estelar y del póster`).toBeGreaterThan(
      Math.max(estelar.bottom, c.finLado!.bottom),
    );
    expect.soft(Math.abs(c.noche.left - c.titular.left), `a ${width}: desde el borde izquierdo`).toBeLessThanOrEqual(1);
    expect.soft(Math.abs(c.noche.right - c.lado.right), `a ${width}: hasta el borde derecho`).toBeLessThanOrEqual(1);
    expect.soft(c.fuera, `a ${width}: nada se sale de la noche`).toEqual([]);
    expect
      .soft(Math.abs(estelar.bottom - c.finLado!.bottom), `a ${width}: el póster acaba con el estelar`)
      .toBeLessThanOrEqual(HUECO_FILA_ANCHA);
    await expectNoHorizontalOverflow(page, `${EVENTO} sin ganador a ${width}`);
  }
});
