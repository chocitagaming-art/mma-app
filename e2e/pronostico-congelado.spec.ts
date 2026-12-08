import { expect, test, type Page } from "@playwright/test";

// [prox-1] (owner, 4-dic-2026): «Casas y modelo» was EMPTY until «Ver desglose
// completo» was pressed, while the model's forecast of the 14 fights of the 1105
// was frozen in fight_forecasts on 4-dic at 16:47 UTC. Now the fight page reads
// it and draws it by itself, saying it is the stored one.
//
// 22315, Adesanya vs Kopylov (1105, main event), frozen and immutable: the model
// gave Adesanya 43 % (Kopylov 57 %), the odds Adesanya 60 %; Kopylov won. Its
// forecast is not low confidence. 21248 (Chokheli vs Dulatov) is.
// Checked on 7-dic-2026 with a read-only query.

async function abrir(page: Page, url: string): Promise<void> {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  // Nothing on this page may ask the model: what is drawn is the frozen one.
  await page.route("**/api/predict", (route) => route.fulfill({ status: 500, json: { error: "no se debe llamar" } }));
  await page.goto(url);
  await expect(page.locator("main h1")).toBeVisible();
}

test.beforeEach(({}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith("escritorio"), "cada test pone su ancho: basta escritorio");
});

for (const ancho of [1440, 390]) {
  test(`combate de la 1105 (22315) a ${ancho}: «¿Lo vimos venir?» sale sola con la predicción guardada antes del combate`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: ancho, height: 900 });
    const pedidas: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/predict")) pedidas.push(r.url());
    });
    await abrir(page, "/fights/22315");

    const banda = page.locator("#prediccion");
    await expect(banda).toHaveCount(1);
    await expect(banda.getByRole("heading", { name: "¿Lo vimos venir?" })).toBeVisible();
    await expect(banda).toContainText("Guardada antes del combate");
    await expect(banda).toContainText("vie 4 dic, 17:47");
    // [pc-pronostico] One bar, two needles (maqueta A): its name says both, the model's first.
    const tablero = banda.locator("[data-forecast-meter]");
    await expect(tablero).toHaveAttribute("aria-label", /^El modelo da a Israel Adesanya un 43 % y a Roman Kopylov un 57 %\. Las casas de apuestas dan a Israel Adesanya un 60 %/);
    await expect(banda.locator(".fb-verdict--ok")).toBeVisible();
    await expect(banda).toContainText("El modelo discrepaba de las casas");
    const aciertos = banda.locator("[data-forecast-hits]");
    await expect(aciertos).toContainText(/Modelo\s*Acertó/);
    await expect(aciertos).toContainText(/Casas\s*Falló/);
    await expect(banda.getByText("Lo que más pesó")).toBeVisible();
    // It takes the place of the odds line: the odds are not said twice.
    await expect(page.locator("#cuotas")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("aún no se guarda");
    expect(pedidas, "la página no llama al modelo").toEqual([]);
  });
}

test("combate de la 1105 con baja confianza (21248): lo dice y no da veredicto frente a las casas", async ({ page }) => {
  await abrir(page, "/fights/21248");
  const banda = page.locator("#prediccion");
  await expect(banda).toContainText("Baja confianza");
  await expect(banda).not.toContainText(/coincidían|discrepaba/);
});

test("combate sin pronóstico guardado (14232): sigue con su línea de cuotas, sin la banda", async ({ page }) => {
  await abrir(page, "/fights/14232");
  await expect(page.locator("#prediccion")).toHaveCount(0);
  await expect(page.locator("#cuotas")).toHaveCount(1);
});
