import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// [n-7] /directo y /estado con el diseño nuevo, en el servidor de verdad y con
// la base de verdad. Solo corre si se le da la clave (E2E_ESTADO_KEY, la misma
// que el servidor tiene en ESTADO_KEY): sin ella las dos rutas dan 404 a
// propósito y esto no mediría nada. El 404 sin clave ya lo mide routes.spec.ts.
// El megatest se la da: arranca su servidor con una clave al azar en ESTADO_KEY
// y pasa la misma en E2E_ESTADO_KEY (despachosKeyEnv, scripts/megatest-lib.mjs).
//
// Lo que fija: que las dos páginas pintan el panel nuevo (placa del veredicto,
// un solo h1), van con noindex, no desbordan en el móvil, no sueltan errores de
// consola (React #418 incluido) y la puerta entre las dos lleva la clave.

const CLAVE = process.env.E2E_ESTADO_KEY;
const PROJECTS = new Set(["escritorio-dark", "movil-dark"]);
const NIVELES_DIRECTO = ["sin-velada", "esperando", "grabando", "pausa", "grabada", "decision", "atencion", "perdiendose"];

test.beforeEach(({}, testInfo) => {
  test.skip(!CLAVE, "despachos: sin E2E_ESTADO_KEY no hay puerta que abrir");
  test.skip(!PROJECTS.has(testInfo.project.name), "despachos: escritorio-dark y movil-dark bastan");
});

function erroresDeConsola(page: Page): string[] {
  const errores: string[] = [];
  page.on("pageerror", (e) => errores.push(String(e)));
  // Vercel's analytics script (/_vercel/insights/script.js) only exists on Vercel:
  // on the local build it 404s and the browser refuses its HTML. Not ours to fix.
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (/\/_vercel\//.test(m.location().url) || /\/_vercel\//.test(m.text())) return;
    errores.push(m.text());
  });
  return errores;
}

test("/directo pinta el control del directo nuevo y lleva a /estado con la clave", async ({ page }) => {
  const errores = erroresDeConsola(page);
  const r = await page.goto(`/directo?k=${encodeURIComponent(CLAVE!)}`);
  expect(r?.status()).toBe(200);

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator(".dp h1")).toHaveText("Control del directo");
  const nivel = await page.locator(".dp-ver").getAttribute("data-nivel");
  expect(NIVELES_DIRECTO).toContain(nivel);
  await expect(page.locator(".dp-ver__w")).toBeVisible();
  // The three stations exist only with an event in view. Between events (Monday
  // after a night, 7-dic) the panel is «Sin velada» and says when it comes back:
  // the test runs whatever the day, so it checks the state it finds.
  if (nivel === "sin-velada") {
    await expect(page.locator(".dp-puesto__t", { hasText: "En antena" })).toHaveCount(0);
    await expect(page.locator(".dp-ver")).toContainText("Sin velada");
  } else {
    for (const puesto of ["En antena", "La grabación", "Resultados"]) {
      await expect(page.locator(".dp-puesto__t", { hasText: puesto })).toHaveCount(1);
    }
    await expect(page.getByText("Cartelera principal")).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "Actualizar ahora" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "/directo");
  // [n-7 rev] Nada pisa a nada: el valor de una fila no se monta sobre su nota
  // («hace 4 min 46 s» sobre «esperando la decisión…») y el rótulo de un hueco
  // del pulso no se sale de su hueco (se montaba sobre el de al lado).
  const pisados = await page.evaluate(() => {
    const cruza = (a: DOMRect, b: DOMRect) =>
      a.right > b.left + 0.5 && a.left < b.right - 0.5 && a.bottom > b.top + 0.5 && a.top < b.bottom - 0.5;
    const fuera = (a: DOMRect, b: DOMRect) =>
      a.left < b.left - 0.5 || a.right > b.right + 0.5;
    const malos: string[] = [];
    document.querySelectorAll(".dp-row").forEach((r) => {
      const v = r.querySelector(".dp-row__v");
      const n = r.querySelector(".dp-row__n");
      if (v && n && cruza(v.getBoundingClientRect(), n.getBoundingClientRect())) malos.push(`fila: ${r.textContent}`);
    });
    document.querySelectorAll(".dp-zona").forEach((z) => {
      const s = z.querySelector("span");
      if (s && getComputedStyle(s).display !== "none" && fuera(s.getBoundingClientRect(), z.getBoundingClientRect())) {
        malos.push(`hueco: ${s.textContent}`);
      }
    });
    return malos;
  });
  expect(pisados).toEqual([]);

  await page.locator(`a[href="/estado?k=${encodeURIComponent(CLAVE!)}"]`).click();
  await expect(page).toHaveURL(/\/estado\?k=/);
  await expect(page.locator(".dp h1")).toHaveText("Estado del sistema");
  expect(errores).toEqual([]);
});

test("/estado pinta primero lo que falla, los bloques plegados y el registro por días", async ({ page }) => {
  const errores = erroresDeConsola(page);
  const r = await page.goto(`/estado?k=${encodeURIComponent(CLAVE!)}`);
  expect(r?.status()).toBe(200);

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const nivel = await page.locator(".dp-ver").getAttribute("data-nivel");
  expect(["ok", "aviso", "mal"]).toContain(nivel);
  await expect(page.locator("details.dp-bq")).toHaveCount(5);
  // Lo que falla, arriba; y su bloque, abierto.
  const fallan = await page.locator(".dp-mirar .dp-chk").count();
  if (nivel === "ok") expect(fallan).toBe(0);
  else expect(fallan).toBeGreaterThan(0);
  const abiertos = await page.locator("details.dp-bq[open]").count();
  expect(abiertos > 0).toBe(nivel !== "ok");
  // Los plegados se abren sin JavaScript propio: es un <details>.
  // Por posición: un `:not([open])` dejaría de apuntar a él en cuanto se abre.
  const i = await page.locator("details.dp-bq").evaluateAll((ds) => ds.findIndex((d) => !d.hasAttribute("open")));
  if (i >= 0) {
    const plegado = page.locator("details.dp-bq").nth(i);
    await plegado.locator("summary").click();
    await expect(plegado).toHaveAttribute("open", "");
  }
  await expect(page.getByText("hora de España", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page, "/estado");

  // [sola-5] The strip «Alarmas de GitHub» (option B): its own section between
  // the plate and the verdict. It reads the REAL GitHub, so it accepts what it
  // finds: sounding, quiet, or «No se pudo comprobar» — never an empty strip.
  const franja = page.locator('section.dp-al[aria-label="Alarmas de GitHub"]');
  await expect(franja).toHaveCount(1);
  await expect(franja.locator("h2")).toHaveText("Alarmas de GitHub");
  await expect(franja.locator(".dp-al__h .plate")).toHaveText(/^(\d+ sonando|Ninguna sonando|No se pudo comprobar)$/);
  const [yChapa, yFranja, yVer] = await Promise.all(
    [".dp-chapa", "section.dp-al", ".dp-ver"].map((s) => page.locator(s).evaluate((el) => el.getBoundingClientRect().top)),
  );
  expect(yChapa).toBeLessThan(yFranja);
  expect(yFranja).toBeLessThan(yVer);
  for (const enlace of await franja.locator("a.dp-ir").all()) {
    await expect(enlace).toHaveAttribute("href", /^https:\/\/github\.com\/chocitagaming-art\//);
    await expect(enlace).toHaveAttribute("target", "_blank");
    expect((await enlace.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  await page.locator(`a[href="/directo?k=${encodeURIComponent(CLAVE!)}"]`).click();
  await expect(page.locator(".dp h1")).toHaveText("Control del directo");
  expect(errores).toEqual([]);
});
