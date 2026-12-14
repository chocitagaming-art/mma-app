import { expect, test as base, type Browser, type Locator, type Page } from "@playwright/test";

import { aislarDeTerceros, esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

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

test("el mismo enlace del índice dos veces: vuelve a bajar", async ({ page }) => {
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
