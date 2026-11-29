import { expect, test, type Page } from "@playwright/test";

import { combateAnunciadoCuotas } from "./combate-anunciado";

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
  expect(orden.at(-1), `la línea de cuotas es lo último (orden: ${orden.join(", ")})`).toBe("cuotas");
  expect(orden.indexOf("estadisticas"), "las estadísticas van antes que las cuotas").toBeGreaterThan(0);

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

test("pelea por disputar con cuotas: casas y modelo justo debajo del cara a cara, y cada barra con su rótulo", async ({
  page,
}) => {
  const id = await combateAnunciadoCuotas(true);
  test.skip(id == null, "hoy no hay ningún combate anunciado con cuotas");
  await abrir(page, `/fights/${id}`);

  const orden = await ordenDeSecciones(page);
  expect(orden.slice(0, 2), `orden: ${orden.join(", ")}`).toEqual(["cara", "prediccion"]);
  await expect(page.locator("#cuotas"), "en una previa no hay línea de cuotas abajo").toHaveCount(0);

  const bloque = page.locator("#prediccion");
  // The label of every block that draws a % bar (the model's waits for its
  // button with its label and no bar, as in final/pelea.html).
  const rotulos = () =>
    bloque.locator(".pred", { has: page.locator(".pred__bar") }).locator(".pred__h .lbl:first-child").allTextContents();
  expect(await rotulos()).toEqual(["Favorito de las casas"]);
  await expect(bloque.locator(".pred__bar")).toHaveCount(1);

  await bloque.getByRole("button", { name: "Predecir con el modelo" }).click();
  await expect(bloque.getByText("Predicción del modelo", { exact: true }).first()).toBeVisible();
  await expect(bloque.locator(".pred__bar")).toHaveCount(2);
  expect(await rotulos()).toEqual(["Favorito de las casas", "Predicción del modelo"]);
  await expect(bloque.locator('.pred__bar[aria-label^="El modelo da a "]')).toHaveCount(1);
  await expect(bloque.locator('.pred__bar[aria-label^="Las casas de apuestas dan a "]')).toHaveCount(1);
  await expect(bloque.getByText("Factores del modelo")).toBeVisible();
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
  await expect(volver).toHaveText("Cartelera · UFC Fight Night");
  const caja = await volver.boundingBox();
  const titulo = await page.locator("main h1").boundingBox();
  expect(caja!.height, "el volver mide menos de 44 px a 390").toBeGreaterThanOrEqual(44);
  expect(caja!.y, "el volver no está encima del título").toBeLessThan(titulo!.y);
});
