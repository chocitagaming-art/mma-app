import { expect, test, webkit, type Browser, type Page } from "@playwright/test";

import { combateAnunciado } from "./combate-anunciado";

// s22, tanda 4 · «cara-a-cara-unico», review of 29-nov: cara-a-cara.spec.ts
// runs only in the desktop projects, and every project here is Chromium, so
// the lazy photos of the fighter page's face-off were never tested in WebKit
// (Safari, the iPhone). This spec opens a WebKit browser of its own at the
// iPhone's 390 px and checks what the reviewer checked by hand: on the fighter
// page the two photos do not load until they are scrolled to; on the fight
// page, where the face-off is the first screen, they are not lazy.

const IPHONE = { width: 390, height: 844 };

let browser: Browser;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "movil-light", "abre su propio WebKit: basta un proyecto");
});

test.beforeAll(async ({}, testInfo) => {
  if (testInfo.project.name !== "movil-light") return;
  browser = await webkit.launch();
});

test.afterAll(async () => {
  await browser?.close();
});

async function abrir(page: Page, url: string): Promise<void> {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.route("**/api/predict", (route) => route.abort());
  await page.goto(url);
  await expect(page.locator("main h1").first()).toBeVisible();
}

const cargadas = (page: Page, variante: string) =>
  page
    .locator(`[data-face-off="${variante}"] img[data-testid="face-off-photo"]`)
    .evaluateAll((fotos) => fotos.map((f) => (f as HTMLImageElement).complete));

test("WebKit a 390: las fotos del cara a cara de la ficha esperan al scroll; en la pelea, no", async ({}, testInfo) => {
  const a = await combateAnunciado();
  const context = await browser.newContext({ viewport: IPHONE, baseURL: testInfo.project.use.baseURL });
  try {
    const page = await context.newPage();
    await abrir(page, `/fighters/${a.redId}`);
    const fotos = page.locator('[data-face-off="ficha"] img[data-testid="face-off-photo"]');
    await expect(fotos).toHaveCount(2);
    for (const foto of await fotos.all()) await expect(foto).toHaveAttribute("loading", "lazy");
    // ~1.900 px below the top: nothing has been asked for yet.
    expect(await cargadas(page, "ficha"), "las fotos cargaron sin llegar a ellas").toEqual([false, false]);

    await page.locator("section.cara#proximo").scrollIntoViewIfNeeded();
    await expect.poll(() => cargadas(page, "ficha"), { message: "las fotos no cargan al llegar a ellas" }).toEqual([
      true,
      true,
    ]);

    await abrir(page, `/fights/${a.fightId}`);
    const arriba = page.locator('[data-face-off="fight"] img[data-testid="face-off-photo"]');
    await expect(arriba).toHaveCount(2);
    for (const foto of await arriba.all()) await expect(foto).not.toHaveAttribute("loading", "lazy");
    await expect.poll(() => cargadas(page, "fight")).toEqual([true, true]);
  } finally {
    await context.close();
  }
});
