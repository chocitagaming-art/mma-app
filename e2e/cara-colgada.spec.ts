import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type BrowserType, type Page } from "@playwright/test";

import { esperarHidratacion, fakeYouTubeEmbeds } from "./helpers";

// base-7: con la foto rechazada salía la silueta; con la petición COLGADA no hay
// ni `load` ni `error`, y se quedaba el hueco para siempre. Aquí se cuelga de
// verdad. Salió de buscar el «se borra una de las cabezas» del dueño (31-dic-2026),
// pero no lo curó: el 2-ene seguía, por dos filtros anidados (plate-face.test.ts).
//
// La 1097 (12-dic-2026) es fija: si no sale Pavlovich, ROJO.

const FOTO = readFileSync(path.join(__dirname, "fixtures", "careo-headshot.png"));
const PAVLOVICH = /\/players\/full\/4217395\.png/;

/** Every outside photo answers at once, except Pavlovich's, which `answers` decides. */
async function abrir(page: Page, own: string, answers: (url: string) => boolean) {
  const pedidas: string[] = [];
  await fakeYouTubeEmbeds(page);
  await page.route(
    (url) => url.hostname !== own && /\.(png|jpe?g|webp)/i.test(url.pathname),
    async (route) => {
      const url = route.request().url();
      if (PAVLOVICH.test(url)) {
        pedidas.push(url);
        if (!answers(url)) return; // hangs: neither fulfilled nor aborted
      }
      await route.fulfill({ contentType: "image/png", body: FOTO });
    },
  );
  await page.goto("/eventos/1097", { waitUntil: "domcontentloaded" });
  await esperarHidratacion(page);
  const placa = page
    .locator(".pf", { has: page.locator('img[alt="Foto de Sergei Pavlovich"]') })
    .locator("visible=true")
    .first();
  await placa.scrollIntoViewIfNeeded();
  return { placa, foto: placa.locator('img[alt="Foto de Sergei Pavlovich"]'), pedidas };
}

const ancho = (img: HTMLImageElement) => img.naturalWidth;

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== "escritorio-dark", "cada test fija su motor y su tamaño: basta un proyecto");
});

for (const motor of ["chromium", "webkit"] as const) {
  // WebKit is launched by hand: every project of playwright.config.ts is Chromium.
  const enMovil = async (
    tipo: BrowserType,
    baseURL: string,
    prueba: (page: Page, own: string) => Promise<void>,
  ) => {
    const navegador = await tipo.launch();
    try {
      const contexto = await navegador.newContext({
        baseURL,
        viewport: { width: 390, height: 844 },
        serviceWorkers: "block",
      });
      await prueba(await contexto.newPage(), new URL(baseURL).hostname);
    } finally {
      await navegador.close();
    }
  };

  test(`${motor}: la foto que no contesta deja la silueta, y la cara sale al volver a pedirla`, async ({
    playwright,
    baseURL,
  }) => {
    await enMovil(playwright[motor], baseURL!, async (page, own) => {
      const { placa, foto, pedidas } = await abrir(page, own, (url) => url.includes("reintento="));
      const silueta = placa.locator("img[data-stand-in]");

      await expect(silueta, "la placa se queda vacía").toBeVisible({ timeout: 9_000 });
      await expect.poll(() => silueta.evaluate(ancho)).toBeGreaterThan(0);

      await expect(silueta, "la foto no se vuelve a pedir").toHaveCount(0, { timeout: 15_000 });
      expect(await foto.evaluate(ancho)).toBeGreaterThan(0);
      await expect(foto).toHaveCSS("opacity", "1");
      expect(pedidas.some((url) => url.includes("reintento=1"))).toBe(true);
    });
  });

  test(`${motor}: la foto que llega bien no se pide dos veces ni enseña la silueta`, async ({ playwright, baseURL }) => {
    await enMovil(playwright[motor], baseURL!, async (page, own) => {
      const { placa, foto, pedidas } = await abrir(page, own, () => true);
      // Watched all along, past the silhouette and the first retry: at the end it
      // would be gone again.
      const salioSilueta = await placa.evaluate(
        (el) =>
          new Promise<boolean>((resolve) => {
            const hay = () => el.querySelector("img[data-stand-in]") != null;
            if (hay()) return resolve(true);
            new MutationObserver(() => hay() && resolve(true)).observe(el, { childList: true, subtree: true });
            setTimeout(() => resolve(false), 11_000);
          }),
      );
      expect(salioSilueta, "salió la silueta con la foto ya puesta").toBe(false);
      expect(await foto.evaluate(ancho)).toBeGreaterThan(0);
      expect(pedidas.filter((url) => url.includes("reintento="))).toEqual([]);
    });
  });
}
