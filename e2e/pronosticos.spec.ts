import { expect, test, type Page } from "@playwright/test";
import { Pool } from "pg";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── /eventos/[id] «Pronósticos de la velada» + «Historial de aciertos» ──
// [p-2] [p-5] [d-12] (maqueta final/ideas-next-fight/pronosticos-v2.html,
// aprobada el 28-nov-2026). Lo congelado en fight_forecasts antes de la
// velada, combate a combate, con su tramo de confianza y, en una velada ya
// celebrada, acierto o fallo; debajo, el historial de las veladas medidas; el
// chip «Predicciones pasadas» lleva a él; y el enlace a /como-predecimos, que
// es un BORRADOR (noindex, fuera del menú).
// /eventos/1105 (Adesanya vs. Kopylov, 5-dic-2026) es la única velada con
// pronósticos a 7-dic (14 del modelo y 14 de las casas, todos con resultado).
// Si en la base que haya delante no los tiene, el test SE SALTA (un cambio de
// datos no pone rojo el megatest, como evento-cifras.spec.ts): que el código
// pinta el bloque lo vigila src/app/eventos/[id]/pronosticos-page.test.ts.
// [codex-e2e] Pero si la base SÍ los tiene y el bloque no sale, FALLA: se
// pregunta a la base (solo lectura, la misma DATABASE_URL que el server) en
// vez de deducirlo de la página, que es justo lo que se vigila.

const EVENTO = "/eventos/1105";
/** Un evento pasado sin nada congelado (no existía la tabla): la página sale entera y sin el bloque. */
const SIN_PRONOSTICOS = "/eventos/1094";
const ANCHOS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const;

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

let memoCongelados: Promise<number> | undefined;

/** Pronósticos principales (nuestro o del modelo) congelados para la 1105 en la base real. */
function congeladosDe1105(): Promise<number> {
  memoCongelados ??= (async () => {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta DATABASE_URL: el test pregunta a la base si la 1105 tiene pronósticos.");
    const pool = new Pool({ connectionString: url, ssl: { rejectUnauthorized: true }, max: 1 });
    try {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n
           FROM fight_forecasts ff
           JOIN fights f ON f.id = ff.fight_id
          WHERE f.event_id = 1105 AND ff.source IN ('ours', 'model')`,
      );
      return rows[0]?.n ?? 0;
    } finally {
      await pool.end();
    }
  })();
  return memoCongelados;
}

async function abrir(page: Page, url: string, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height });
  const res = await page.goto(url);
  expect(res?.status(), `${url} responde`).toBe(200);
  await page.locator("main").first().waitFor();
  await expect(page.locator(".evd.carga"), "loading.tsx sigue en pantalla").toHaveCount(0);
  await esperarHidratacion(page);
}

for (const { width, height } of ANCHOS) {
  test(`1105 a ${width}: un pronóstico por combate, con su confianza y acierto o fallo`, async ({ page }) => {
    await abrir(page, EVENTO, width, height);
    const bloque = page.locator("section#pronosticos");
    const congelados = await congeladosDe1105();
    test.skip(congelados === 0, `${EVENTO} sin pronósticos congelados en esta base`);
    await expect(bloque, `la base tiene ${congelados} pronósticos de la 1105 y el bloque no sale`).toHaveCount(1);
    await bloque.scrollIntoViewIfNeeded();
    await expect(bloque.getByRole("heading", { level: 2, name: "Pronósticos de la velada" })).toBeVisible();

    const filas = bloque.locator("li.pv");
    const n = await filas.count();
    expect(n, "un pronóstico por combate de la cartelera").toBe(14);
    // Cada fila: el favorito, un tramo y, con resultado, acierto o fallo.
    await expect(bloque.locator(".pv__tr .plate")).toHaveCount(n);
    await expect(bloque.locator("[data-verdict]")).toHaveCount(n);
    const tramos = await bloque.locator(".pv__tr .plate").allInnerTexts();
    for (const t of tramos) expect(t.trim().toLowerCase()).toMatch(/^(confianza alta|confianza media|pareja)$/);
    // El titular cuenta los aciertos de esta noche, sobre los combates decididos.
    await expect(bloque.locator(".titular")).toContainText(/acertó \d+ de \d+/);
    // Ningún relleno rojo en el bloque (regla 3 de DESIGN.md).
    await expect(bloque.locator(".plate--tally")).toHaveCount(0);

    // Las caras dentro de su marco y nada fuera de la pantalla.
    const fuera = await bloque.evaluate((sec) => {
      const s = sec.getBoundingClientRect();
      return [...sec.querySelectorAll("li.pv *")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && getComputedStyle(el).display !== "none" && !el.closest(".sr") && (r.left < s.left - 1 || r.right > s.right + 1);
        })
        .map((el) => `${el.className || el.tagName}`);
    });
    expect(fuera, "nada se sale del bloque").toEqual([]);
    await expectNoHorizontalOverflow(page, `${EVENTO} a ${width}`);

    // El historial, debajo, con datos reales: «la única velada medida» hoy.
    const historial = page.locator("section#historial");
    await expect(historial).toHaveCount(1);
    await expect(historial.locator(".titular")).toContainText(/acertó \d+ de \d+ en (la única velada medida|las \d+ veladas medidas)/);
    await expect(historial.locator("tbody tr")).not.toHaveCount(0);
    // Las celdas de cada velada, una al lado de otra y sin pisarse (a 390 se
    // apilaban en la misma columna con minmax(0, 1fr)).
    await historial.scrollIntoViewIfNeeded();
    const pisadas = await historial.evaluate((sec) =>
      [...sec.querySelectorAll("tbody tr")].flatMap((tr) => {
        const cajas = [...tr.querySelectorAll(".hs__c")].map((c) => c.getBoundingClientRect());
        // A collapsed column is 0 px wide: it overlaps nothing and still piles the text.
        const estrechas = cajas.filter((c) => c.width < 60).map(() => `${tr.getAttribute("data-ev")} (estrecha)`);
        return estrechas.concat(cajas.flatMap((a, i) =>
          cajas.slice(i + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).map(() => `${tr.getAttribute("data-ev")}`),
        ));
      }),
    );
    expect(pisadas, "celdas del historial que se pisan").toEqual([]);

    // [d-12] El chip lleva al historial.
    const chip = bloque.getByRole("link", { name: "Predicciones pasadas" });
    await expect(chip).toHaveAttribute("href", "#historial");
    const caja = await chip.boundingBox();
    expect(caja?.height ?? 0, "táctil de 44 px o más").toBeGreaterThanOrEqual(44);
    await chip.click();
    await expect(historial.getByRole("heading", { level: 2, name: "Historial de aciertos" })).toBeInViewport();

    // [p-5] El borrador se enlaza desde aquí.
    await expect(bloque.getByRole("link", { name: "Cómo predecimos" })).toHaveAttribute("href", "/como-predecimos");
  });

  test(`un evento sin pronósticos a ${width}: la página sale entera, sin el bloque`, async ({ page }) => {
    await abrir(page, SIN_PRONOSTICOS, width, height);
    await expect(page.locator("h1#h1")).toBeVisible();
    await expect(page.locator("section#pronosticos")).toHaveCount(0);
    await expect(page.locator("section#historial")).toHaveCount(0);
    await expectNoHorizontalOverflow(page, `${SIN_PRONOSTICOS} a ${width}`);
  });
}

test("/como-predecimos: borrador con noindex y fuera del menú", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const res = await page.goto("/como-predecimos");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Cómo predecimos" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('header a[href="/como-predecimos"], footer a[href="/como-predecimos"]')).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "/como-predecimos a 390");
});
