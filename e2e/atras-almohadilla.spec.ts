import { expect, test as base, type Browser, type Locator, type Page } from "@playwright/test";

import { aislarDeTerceros, esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";
import { esperarPie } from "./pie-asentado";

// ── «Atrás» after a link to a spot of the page (#…) [p-5] ──
//
// THE BUG (review of 14-dic-2026, Chromium and WebKit at 390): on
// /como-predecimos, a tap on the index («8 Lo que sabemos de su nivel»), then
// another page, then Back: the address changed and the page did NOT: it stayed
// on Eventos. The same with the chip «Predicciones pasadas» of an event, and
// with every plain <a href="#…"> of the site.
//
// WHY: the history entry of a native jump has no state, and Next's router
// ignores a «popstate» without its own mark (app-router.js, onPopState). The
// fix, for all of them: src/components/hash-history.tsx.
// WebKit is launched by hand, as in vuelta-tras-recargar.spec.ts.

const test = base.extend<object, { abrirWebkit: () => Promise<Browser> }>({
  abrirWebkit: [
    async ({ playwright }, ofrecer) => {
      const lanzado: { webkit: Browser | null } = { webkit: null };
      await ofrecer(async () => {
        lanzado.webkit ??= await playwright.webkit.launch().catch((error: unknown) => {
          throw new Error(`No arranca WebKit: instálalo con «npx playwright install webkit». (${String(error)})`);
        });
        return lanzado.webkit;
      });
      await lanzado.webkit?.close();
    },
    { scope: "worker" },
  ],
});

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada prueba fija su motor y su tamaño: basta un proyecto");
});

type Caso = {
  que: string;
  ruta: string;
  /** The link to the spot of the page. */
  enlace: (page: Page) => Locator;
  hash: string;
  /** Where it goes next, by a link of the footer, and that page's own root. */
  otra: string;
};

const CASOS: Caso[] = [
  {
    que: "el índice de «Cómo predecimos»",
    ruta: "/como-predecimos",
    enlace: (page) => page.getByRole("navigation", { name: "Contenido" }).getByRole("link", { name: "Lo que sabemos de su nivel" }),
    hash: "#punto-8",
    otra: "/eventos",
  },
  {
    que: "«Para los curiosos»",
    ruta: "/como-predecimos",
    enlace: (page) => page.locator("main .cp-solo a"),
    hash: "#para-los-curiosos",
    otra: "/eventos",
  },
  {
    que: "el chip «Predicciones pasadas» de una velada",
    ruta: "/eventos/1105",
    enlace: (page) => page.getByRole("link", { name: "Predicciones pasadas" }),
    hash: "#historial",
    otra: "/como-predecimos",
  },
  {
    que: "«Volver arriba», en el pie de todas las páginas",
    ruta: "/contacto",
    enlace: (page) => page.locator("footer .p3__up"),
    hash: "#main-content",
    otra: "/eventos",
  },
];

for (const motor of ["chromium", "webkit"] as const) {
  for (const caso of CASOS) {
    test(`${motor} 390: ${caso.que}, otra página y Atrás: vuelve a verse la página`, async ({ browser, abrirWebkit, baseURL }) => {
      const navegador = motor === "webkit" ? await abrirWebkit() : browser;
      const contexto = await navegador.newContext({
        baseURL,
        viewport: { width: 390, height: 844 },
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      try {
        const page = await contexto.newPage();
        await aislarDeTerceros(page, baseURL);
        await fakeYouTubeEmbeds(page);
        await page.goto(caso.ruta);
        await esperarHidratacion(page);
        // The folded footer band only leaves «unknown» once React has hydrated.
        await page.waitForFunction(() => Object.keys(document.querySelector("footer") ?? {}).some((k) => k.startsWith("__react")));
        // And its words push «Volver arriba» down: a click that began on it ended
        // on the headline (WebKit, 3 of 8, 14-dic).
        await esperarPie(page);
        const h1 = ((await page.locator("main h1").first().textContent()) ?? "").replace(/\s+/g, " ").trim();
        expect(h1).not.toBe("");

        await caso.enlace(page).click();
        await expect(page).toHaveURL(new RegExp(`${caso.ruta}${caso.hash}$`));
        await expect(page.locator(caso.hash)).toBeInViewport();

        await page.locator(`footer nav a[href="${caso.otra}"]`).click();
        await page.waitForURL((url) => url.pathname === caso.otra);
        const otroH1 = page.locator("main h1").first();
        await expect(otroH1).not.toHaveText(h1);

        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`${caso.ruta}${caso.hash}$`));
        await expect(page.locator("main h1").first(), "la dirección ha cambiado y la página no").toHaveText(h1);
        await expect(page.locator(caso.hash)).toBeAttached();

        // And on to the entry before the jump, and forward again: the same page.
        await page.goBack();
        await expect(page).toHaveURL(new RegExp(`${caso.ruta}$`));
        await expect(page.locator("main h1").first()).toHaveText(h1);
        await page.goForward();
        await page.goForward();
        await page.waitForURL((url) => url.pathname === caso.otra);
        await expect(page.locator("main h1").first()).not.toHaveText(h1);
      } finally {
        await contexto.close();
      }
    });
  }
}

// The entry of the jump carries a copy of the state of the one before it (hash-history.tsx):
// each must still keep its own place.
for (const motor of ["chromium", "webkit"] as const) {
  test(`${motor} 390: Atrás y Adelante entre el índice y su punto: cada uno, donde estaba`, async ({ browser, abrirWebkit, baseURL }) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    const contexto = await navegador.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    try {
      const page = await contexto.newPage();
      await aislarDeTerceros(page, baseURL);
      await page.goto("/como-predecimos");
      await esperarHidratacion(page);
      const enlace = page.getByRole("navigation", { name: "Contenido" }).getByRole("link", { name: "Lo que sabemos de su nivel" });
      const y = () => page.evaluate(() => Math.round(window.scrollY));
      await enlace.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const indice = await y();
      await enlace.click();
      await expect(page.locator("#punto-8-h")).toBeInViewport();
      const punto = await y();
      expect(punto, "el salto no movió la página").toBeGreaterThan(indice + 844);

      await page.goBack();
      await expect(page).toHaveURL(/\/como-predecimos$/);
      await expect.poll(y, "Atrás no volvió al índice").toBe(indice);
      await page.goForward();
      await expect(page).toHaveURL(/#punto-8$/);
      await expect.poll(y, "Adelante no volvió al punto").toBe(punto);
    } finally {
      await contexto.close();
    }
  });
}

test("el mismo enlace del índice dos veces: vuelve a bajar",async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/como-predecimos");
  await esperarHidratacion(page);
  const enlace = page.getByRole("navigation", { name: "Contenido" }).getByRole("link", { name: "Lo que sabemos de su nivel" });
  for (let i = 0; i < 2; i++) {
    await enlace.click();
    await expect(page.locator("#punto-8-h"), `vez ${i + 1}`).toBeInViewport();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(page.locator("#punto-8-h")).not.toBeInViewport();
  }
});

// Review of 14-dic [p-5]: /eventos/N#historial goes down to the history by
// itself when the page arrives (arrive-at-hash.tsx). It did so after Back and
// after a reload too: a reader who had gone up to the first screen was dragged
// down again, although the browser had just given him his place back.
// In Chromium, Back went down too with no code of ours: for it the hash of the
// address weighs more than the place. Hence the two ways of going up: by hand
// (the hash goes, arrive-at-hash.tsx) and with no gesture the page can see
// (find in page), where the hash stays and only the reload is ours to get right.
// And that one in Chromium alone: WebKit, reloading with a hash, goes to it by
// itself when the page is whole before «load» (9 of 18, none of them ours).
const ARRIBA = 300;
const ALTO = 844;

for (const motor of ["chromium", "webkit"] as const) {
  for (const entrada of ["la dirección con #historial", "el chip «Predicciones pasadas»"] as const) {
    test(`${motor} 390: entrar por ${entrada}, subir, otra página y Atrás: donde se dejó; y al recargar, también`, async ({
      browser,
      abrirWebkit,
      baseURL,
    }) => {
      const navegador = motor === "webkit" ? await abrirWebkit() : browser;
      const contexto = await navegador.newContext({
        baseURL,
        viewport: { width: 390, height: ALTO },
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      try {
        const page = await contexto.newPage();
        await aislarDeTerceros(page, baseURL);
        await fakeYouTubeEmbeds(page);
        const directa = entrada.startsWith("la dirección");
        await page.goto(directa ? "/eventos/1105#historial" : "/eventos/1105");
        await esperarHidratacion(page);
        const titulo = page.locator("#historial").getByRole("heading", { level: 2, name: "Historial de aciertos" });
        const chip = page.getByRole("link", { name: "Predicciones pasadas" });
        if (!directa) await chip.click();
        await expect(titulo).toBeInViewport();

        const y = () => page.evaluate(() => Math.round(window.scrollY));
        /** Where he left it, and it stays: the jump came a moment after the page. */
        const enSuSitio = async (cuando: string, sitio: number) => {
          await page.waitForURL((url) => url.pathname === "/eventos/1105");
          await expect(titulo).toBeAttached();
          await expect.poll(y, cuando).toBe(sitio);
          await page.waitForTimeout(1_500);
          expect(await y(), cuando).toBe(sitio);
        };
        await page.mouse.move(195, 500);
        await page.mouse.wheel(0, ARRIBA - (await y()));
        await expect.poll(y, "la rueda no lo subió a la primera pantalla").toBeLessThan(ALTO);
        await page.waitForTimeout(300);
        const dejado = await y();
        expect(dejado).toBeGreaterThan(0);

        // The header is sticky: its logo is at hand without moving the page.
        await page.locator("header a.logo[href='/']").first().click();
        await page.waitForURL((url) => url.pathname === "/");
        await expect(page.locator("main h1").first()).not.toContainText("UFC Fight Night");
        await page.goBack();
        await enSuSitio("Atrás lo volvió a bajar al historial", dejado);
        await page.reload();
        await esperarHidratacion(page);
        await enSuSitio("recargar lo volvió a bajar al historial", dejado);

        // The link takes him down again whenever he asks.
        await chip.click();
        await expect(titulo).toBeInViewport();
        await expect(page).toHaveURL(/\/eventos\/1105#historial$/);
        if (motor === "webkit") return;
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), ARRIBA);
        await expect.poll(y).toBe(ARRIBA);
        // The browser writes down the place a moment later.
        await page.waitForTimeout(600);
        await page.reload();
        await esperarHidratacion(page);
        await expect(page).toHaveURL(/\/eventos\/1105#historial$/);
        await enSuSitio("recargar con #historial en la dirección lo volvió a bajar", ARRIBA);
      } finally {
        await contexto.close();
      }
    });
  }
}
