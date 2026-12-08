import { expect, test, type Page } from "@playwright/test";

import { combateAnunciadoCuotas, sinPrevia } from "./combate-anunciado";

// s22, tanda 4 · the fight page in the order of final/pelea.html.
//   · «pelea-pasada»: in a finished fight the result (winner, method, round,
//     time) is the top and the odds go to the BOTTOM, in one line (§6). Until
//     29-nov the big «Favorito del mercado» card sat right under the result.
//     In an upcoming bout, the odds-vs-model block and «Predecir» stay on top.
//   · «rotulo-casas»: every % bar from the odds says «Favorito de las casas»;
//     «Predicción del modelo» only for the figure that comes from /api/predict.
//   · 6.1: the back link names its card («Cartelera · UFC …») and is ≥ 44 px
//     tall on the phone.
// Fixed ids (checked on 29-nov): 14232 Sousa vs Miranda (finished, with odds,
// the favourite won) · 3821 Dvalishvili vs O'Malley (finished, no odds). The
// upcoming bouts are read from the database at run time.

const PREDICCION_FALSA = {
  redProbability: 0.42,
  blueProbability: 0.58,
  lowConfidence: false,
  topFeatures: [{ name: "age_diff", value: 5, contribution: -0.2, direction: "blue" }],
  methodPrediction: null,
  featureContributions: null,
  featureValues: {},
  context: { matchupDate: "2026-12-05", weightClass: null },
};

async function abrir(page: Page, url: string): Promise<void> {
  // [prox-1] These specs measure «Predecir con el modelo»: the morning preview would hide it.
  await sinPrevia(page);
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.route("**/api/fighters/search*", (route) => route.abort());
  await page.route("**/api/predict", (route) => route.fulfill({ status: 200, json: PREDICCION_FALSA }));
  await page.goto(url);
  await expect(page.locator("main h1")).toBeVisible();
}

/** The ids of main's top-level sections, in DOM order (the face-off as «cara»). */
function ordenDeSecciones(page: Page): Promise<string[]> {
  return page.locator("main section").evaluateAll((secciones) =>
    secciones
      .filter((s) => !s.parentElement?.closest("main section"))
      .map((s) => (s.classList.contains("cara") ? "cara" : s.id || "?")),
  );
}

test.beforeEach(({}, testInfo) => {
  test.skip(
    !testInfo.project.name.startsWith("escritorio"),
    "cada test pone sus anchos: basta el proyecto de escritorio, en claro y en oscuro",
  );
});

test("pelea terminada (14232): el resultado arriba y la línea de cuotas al final, «Favorito de las casas»", async ({
  page,
}) => {
  await abrir(page, "/fights/14232");
  const orden = await ordenDeSecciones(page);
  expect(orden[0], "lo primero es el cara a cara con el resultado").toBe("cara");
  // pc-orden (8-dic-2026): the odds line, then the close with its ways on (slot 10).
  expect(orden.at(-1), `el cierre es lo último (orden: ${orden.join(", ")})`).toBe("cierre");
  expect(orden.at(-2), `la línea de cuotas va justo antes del cierre (orden: ${orden.join(", ")})`).toBe("cuotas");
  expect(orden.indexOf("estadisticas"), "las estadísticas van antes que las cuotas").toBeGreaterThan(0);
  // pc-orden (option A, 8-dic-2026): the radar (slot 7) rises above the full
  // figures (slot 8: round by round, then the stats). Without a film the grip
  // is no longer a band of its own at the top: it goes into the figures.
  // Review of 8-dic-2026: the silhouette (slot 6) is measured too, before the radar.
  const b = ["silueta", "radar", "asaltos", "estadisticas"].map((id) => orden.indexOf(id));
  expect(b.every((i) => i > 0), `faltan bandas (orden: ${orden.join(", ")})`).toBe(true);
  expect([...b].sort((x, y) => x - y), `orden: ${orden.join(", ")}`).toEqual(b);

  const cuotas = page.locator("#cuotas");
  await expect(cuotas.getByRole("heading", { level: 2, name: "Favorito de las casas" })).toBeVisible();
  await expect(cuotas).toContainText("Acertó el favorito");
  await expect(cuotas).toContainText(/cuota \d+,\d{2}/);
  // Nothing from the odds calls itself the market's or the model's any more.
  await expect(page.locator("main")).not.toContainText(/Favorito del mercado|Mercado vs Modelo|Predicción del modelo/);
  await expect(page.locator("#prediccion")).toHaveCount(0);
});

test("pelea terminada sin cuotas (3821): no hay línea de cuotas", async ({ page }) => {
  await abrir(page, "/fights/3821");
  await expect(page.locator("#cuotas")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Favorito de las casas");
});

// Review of 29-nov (final/pelea.html «futura»: «Las cuotas y el botón Predecir
// están en el centro del cara a cara»). Until then the bars and the button
// lived in the band #prediccion, and this test looked for them THERE: measured
// on /fights/21245, the button started at y=1418 px at 1440×900 and at y=1617
// at 390×900. Now they are looked for in the face-off's centre panel, and the
// band keeps the long reading (factors).
test("pelea por disputar con cuotas: casas y «Predecir» en el centro del cara a cara, y cada barra con su rótulo", async ({
  page,
}) => {
  const id = await combateAnunciadoCuotas(true);
  test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas");
  await abrir(page, `/fights/${id}`);

  const orden = await ordenDeSecciones(page);
  // Integration of option A: «La clave» (slot 2) sits between them when it has something to say.
  expect(orden.filter((id) => id !== "clave").slice(0, 2), `orden: ${orden.join(", ")}`).toEqual(["cara", "prediccion"]);
  await expect(page.locator("#cuotas"), "en una previa no hay línea de cuotas abajo").toHaveCount(0);

  const bloque = page.locator("section.cara .cara__mid [data-model-panel]");
  await expect(bloque).toHaveCount(1);
  // The label of every block that draws a % bar (the model's waits for its
  // button with its label and no bar, as in final/pelea.html).
  const rotulos = () =>
    bloque.locator(".pred", { has: page.locator(".pred__bar") }).locator(".pred__h .lbl:first-child").allTextContents();
  expect(await rotulos()).toEqual(["Favorito de las casas"]);
  await expect(page.locator("main .pred__bar"), "una sola barra de cuotas en la página").toHaveCount(1);

  await bloque.getByRole("button", { name: "Predecir con el modelo" }).click();
  await expect(bloque.locator('.pred__bar[aria-label^="El modelo da a "]')).toHaveCount(1);
  expect(await rotulos()).toEqual(["Favorito de las casas", "Predicción del modelo"]);
  await expect(bloque.locator('.pred__bar[aria-label^="Las casas de apuestas dan a "]')).toHaveCount(1);
  // The long reading stays in the band right under the face-off.
  await expect(page.locator("#prediccion").getByText("Lo que más pesó")).toBeVisible();
});

for (const ancho of [1440, 390]) {
  test(`pelea por disputar con cuotas: a ${ancho} «Predecir con el modelo» está dentro del cara a cara y arriba`, async ({
    page,
  }) => {
    const id = await combateAnunciadoCuotas(true);
    test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas");
    await page.setViewportSize({ width: ancho, height: 900 });
    await abrir(page, `/fights/${id}`);
    const boton = page.getByRole("button", { name: "Predecir con el modelo" });
    await expect(boton).toHaveCount(1);
    await expect(page.locator("section.cara").getByRole("button", { name: "Predecir con el modelo" })).toHaveCount(1);
    const caja = (await boton.boundingBox())!;
    const pantallas = ancho === 1440 ? 1 : 2;
    // At 1440 it is in the first screen; at 390 the two photos go first, as in
    // the mock-up, and it still has to be within the second screen (it was at
    // 1617 px under the face-off's whole tape).
    expect(caja.y + caja.height, `el botón acaba en y=${Math.round(caja.y + caja.height)}`).toBeLessThanOrEqual(900 * pantallas);
  });
}

// Review of 29-nov: with the keyboard, Enter on the button sent the focus to
// <body> (the button went `disabled`, then away), also when the service is down.
test("pelea por disputar con cuotas: con el teclado el foco pasa a la respuesta, y con el servicio caído se queda en «Reintentar»", async ({
  page,
}) => {
  const id = await combateAnunciadoCuotas(true);
  test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas");
  await abrir(page, `/fights/${id}`);
  const boton = page.getByRole("button", { name: "Predecir con el modelo" });
  await boton.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-model-result]")).toBeFocused();

  await page.unroute("**/api/predict");
  await page.route("**/api/predict", (route) => route.fulfill({ status: 503, json: { error: "no disponible" } }));
  await page.reload();
  const otraVez = page.getByRole("button", { name: "Predecir con el modelo" });
  await otraVez.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("Modelo no disponible");
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeFocused();
  // One live announcement, not two: no aria-live wrapping the role=status.
  await expect(page.locator("[data-model-panel] [aria-live], [data-model-panel][aria-live]")).toHaveCount(0);
});

test("pelea por disputar sin cuotas: «Predecir esta pelea» va arriba, en el cara a cara", async ({ page }) => {
  const id = await combateAnunciadoCuotas(false);
  test.skip(id == null, "hoy no hay ningún combate anunciado sin cuotas");
  await abrir(page, `/fights/${id}`);
  const boton = page.locator("section.cara").getByRole("link", { name: /^Predecir esta pelea/ });
  await expect(boton).toBeVisible();
  await expect(boton).toHaveAttribute("href", /^\/enfrentamiento\?red=\d+&blue=\d+$/);
  await expect(page.locator("#prediccion")).toHaveCount(0);
});

test("volver: «Cartelera · <evento>» encima del título y de 44 px o más a 390", async ({ page }) => {
  await abrir(page, "/fights/14232");
  await page.setViewportSize({ width: 390, height: 844 });
  const volver = page.getByRole("link", { name: /^Volver a / });
  await expect(volver).toHaveCount(1);
  // Review of 29-nov: this asserted «Cartelera · UFC Fight Night», the same for
  // every Fight Night. Now a numbered card says its number and any other its
  // city (14232 is a Fight Night).
  await expect(volver).toHaveText(/^Cartelera · UFC \S/);
  await expect(volver).not.toHaveText(/Fight Night/);
  const caja = await volver.boundingBox();
  const titulo = await page.locator("main h1").boundingBox();
  expect(caja!.height, "el volver mide menos de 44 px a 390").toBeGreaterThanOrEqual(44);
  expect(caja!.y, "el volver no está encima del título").toBeLessThan(titulo!.y);
});

// Review of 29-nov (2): every card at the Apex read «Cartelera · UFC Las
// Vegas». 18659 (Allen vs Duncan, Meta APEX, 10-oct-2026) carries its date.
test("volver de una cartelera del Apex (18659): «Cartelera · UFC Las Vegas · 10 oct»", async ({ page }) => {
  await abrir(page, "/fights/18659");
  await expect(page.getByRole("link", { name: /^Volver a / })).toHaveText("Cartelera · UFC Las Vegas · 10 oct");
});

// Review of 29-nov (2): 18726 (Albazi vs Costa, Doha) has odds 1,92 / 1,91.
// The line read «50 % · 50 %», bolded Costa as the favourite and, as Albazi
// won, said «Sorpresa». An even line names no favourite and no surprise.
test("cuotas igualadas (18726, 1,92 / 1,91): sin favorito en negrita ni «Sorpresa», «Igualada»", async ({ page }) => {
  await abrir(page, "/fights/18726");
  const cuotas = page.locator("#cuotas");
  await expect(cuotas).toContainText("50 % · cuota 1,92");
  await expect(cuotas).toContainText("50 % · cuota 1,91");
  await expect(cuotas.locator(".fav")).toHaveCount(0);
  await expect(cuotas).not.toContainText(/Sorpresa|Acertó/);
  await expect(cuotas).toContainText("Igualada");
});
