import { expect, test } from "@playwright/test";

import { combateAnunciadoCuotas } from "./combate-anunciado";

// [prox-1] (8-dic-2026) An upcoming bout with odds, nothing frozen yet and
// this morning's PROVISIONAL forecast (fight_previews, migration 037): «Casas y
// modelo» and the face-off's centre panel draw the model's % by themselves,
// labelled «Calculada hoy · HH:MM», without anyone pressing anything, and no
// call to the model.
//
// The base the e2e reads may have no previews (the table may not even exist),
// so the preview is CANNED, and it wins over a real one: the `previa_fixture=1` cookie, honoured only by a
// server started with EN_VIVO_FIXTURE=1 (playwright.config.ts and the megatest
// set it) and never in production (src/lib/previews.ts, readPreviewFixture).
// The canned model gives the red corner 62 %. The bout is real, read at run
// time: the first upcoming one with odds and without a frozen forecast.

test.beforeEach(({}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("escritorio"), "cada test pone su ancho: basta escritorio");
});

for (const ancho of [1440, 390]) {
  test(`combate próximo con previa y sin congelada a ${ancho}: el % del modelo sale solo y la página no baja`, async ({
    page,
    context,
    baseURL,
  }) => {
    const id = await combateAnunciadoCuotas(true);
    // Rare (no bout with odds this week, or all frozen): it says so.
    test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas y sin pronóstico congelado");

    await context.addCookies([{ name: "previa_fixture", value: "1", url: baseURL! }]);
    await page.setViewportSize({ width: ancho, height: 900 });
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
    await page.route("**/api/fighters/search*", (route) => route.abort());
    // Nothing here may ask the model: what is drawn is the preview.
    const pedidas: string[] = [];
    await page.route("**/api/predict", (route) => {
      pedidas.push(route.request().url());
      return route.fulfill({ status: 500, json: { error: "no se debe llamar" } });
    });

    await page.goto(`/fights/${id}`);
    await expect(page.locator("main h1")).toBeVisible();

    const panel = page.locator("section.cara [data-model-panel]");
    await expect(
      panel.locator('.pred__bar[aria-label^="El modelo da a "]'),
      "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1) o no sirvió la previa: esta prueba no mediría nada",
    ).toHaveCount(1);
    await expect(panel.locator('.pred__bar[aria-label*=" un 62 % y a "]')).toHaveCount(1);
    await expect(panel).toContainText(/Calculada hoy · \d{2}:\d{2}/);
    await expect(panel.getByRole("button", { name: "Predecir con el modelo" })).toHaveCount(0);

    const banda = page.locator("#prediccion");
    await expect(banda.getByRole("heading", { name: "Quién gana" })).toBeAttached();
    await expect(banda).toContainText(/Calculada hoy · \d{2}:\d{2}/);
    await expect(banda).toContainText("Lo que más pesó");
    await expect(banda.locator("[data-forecast-meter]")).toHaveAttribute("aria-label", /El modelo da a .* un 62 % y a /);
    await expect(banda).toContainText("tras el pesaje del viernes");
    await expect(banda).not.toContainText("Ver desglose completo");
    await expect(banda).not.toContainText("Guardada antes del combate");

    // The page stays where it was opened. A smoke check, not the guard of the
    // 7-dic regression (review of 8-dic): with a preview there is no button,
    // so nothing live can arrive to take the focus whatever shouldFocusAnswer
    // says; that rule is pinned by its unit tests.
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => window.scrollY), "la página no baja sola").toBe(0);
    await expect(page.locator("[data-model-result]")).not.toBeFocused();
    expect(pedidas, "la página no llama al modelo").toEqual([]);
  });
}
