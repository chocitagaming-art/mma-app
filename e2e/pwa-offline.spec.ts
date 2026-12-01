import { expect, test } from "@playwright/test";

import { fakeYouTubeEmbeds } from "./helpers";

// Un service worker no se puede probar con vitest (entorno node, sin DOM), así
// que este es el único sitio donde se verifica el comportamiento real.
//
// La suite corre 6 proyectos (3 viewports × 2 temas). El comportamiento del
// worker no depende ni del viewport ni del tema, así que se limita a UNO:
// multiplicarlo por 6 solo multiplicaría la inestabilidad.
test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "El service worker se verifica en un unico proyecto",
  );
});

// The home page, /en-vivo and the event pages mount YouTube players on their
// own (the turn manager): they get the fake YouTube of e2e/helpers.ts.
test.beforeEach(async ({ page }) => {
  await fakeYouTubeEmbeds(page);
});

// El registrador solo actúa en producción (NODE_ENV). El webServer de Playwright
// hace `next build && next start`, así que aquí sí se registra.
async function esperarWorker(page: import("@playwright/test").Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
}

// u-c7: a card the tab saw before losing the network (live, and its prelims
// still to come, so the old code painted the strip, the badge and the REC).
const VELADA_VIEJA = {
  phase: "live",
  live: true,
  eventId: 1,
  eventName: "UFC 999: Viejo vs. Rancio",
  prelimsAt: new Date(Date.now() + 3 * 24 * 3600_000).toISOString(),
  city: "Las Vegas",
  daysUntil: 0,
};

test.describe("PWA sin conexion", () => {
  test("con red sirve la pagina real, no la de sin conexion", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Sin conexión" }),
    ).toHaveCount(0);
  });

  test("sin red sirve /offline, y con estilos", async ({ page, context }) => {
    await page.goto("/");
    await esperarWorker(page);

    await context.setOffline(true);
    await page.goto("/luchadores").catch(() => {});

    const titulo = page.getByRole("heading", { name: "Sin conexión" });
    await expect(titulo).toBeVisible();

    // Autosuficiente: el <style> en línea tiene que haber aplicado aunque no
    // haya red para traer el CSS de /_next/static/. Si esto falla, el usuario
    // vería la pantalla sin formato justo cuando peor impresión da.
    const peso = await titulo.evaluate((el) => getComputedStyle(el).fontWeight);
    expect(Number(peso)).toBeGreaterThanOrEqual(700);

    // s22: the shared status screen in its offline state (final/errores.html):
    // plain black, and NOTHING that needs the network — no photo of the cage,
    // no image, no background url() anywhere inside. Before s22 this only
    // measured the weight of the title.
    const pantalla = page.locator('section.est[data-st="offline"]');
    await expect(pantalla).toBeVisible();
    expect(await pantalla.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(0, 0, 0)");
    const conRed = await pantalla.evaluate((el) =>
      [el, ...el.querySelectorAll("*")].filter(
        (n) =>
          /^(IMG|PICTURE|VIDEO|IFRAME)$/.test(n.tagName) ||
          /url\(/.test(getComputedStyle(n).backgroundImage) ||
          /url\(/.test(getComputedStyle(n, "::before").backgroundImage) ||
          /url\(/.test(getComputedStyle(n, "::after").backgroundImage),
      ).length,
    );
    expect(conRed, "la pantalla sin conexión pinta algo que necesita red").toBe(0);
    // «Reintentar»: a real link (full document load), not a client navigation.
    await expect(pantalla.getByRole("link", { name: "Reintentar" })).toHaveAttribute("href", "/");

    // c7 (logo part), s22 28-nov: the header logo paints with no network. Before
    // it was an <img> of /brand/wordmark.webp, a request that fails offline; now
    // it is an inline SVG made of outlines (no image, no font needed).
    const logo = page.locator("header").getByRole("img", { name: "MMA Status" });
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((el) => el.tagName.toLowerCase())).toBe("svg");
    const caja = await logo.boundingBox();
    expect(caja!.width, "el logo sin red no tiene ancho").toBeGreaterThan(100);
    // The pilot (2 circles), «MMA», the plate and «STATUS» (3 paths).
    expect(await logo.locator("path, circle").count(), "el logo sin red no tiene trazos").toBe(5);
    await expect(page.locator("header img")).toHaveCount(0);

    await context.setOffline(false);
  });

  // u-c7 (1-dic): the header and the footer are drawn on the server with no card
  // and then useLiveNow paints the last /api/live/now answer the tab kept in
  // sessionStorage. With no network its request fails and that old card stayed:
  // «En directo», «Ir al directo», a countdown, the blinking pilot and, in the
  // footer, «Estamos en directo desde…» / «Volvemos el sábado…».
  test("sin red, la cabecera y el pie no enseñan una velada vieja", async ({ page, context }) => {
    // The old card arrives the normal way: the app itself stores it.
    await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: VELADA_VIEJA }));
    await page.goto("/");
    await esperarWorker(page);
    await expect(page.locator("header")).toContainText("Rancio");
    expect(await page.evaluate(() => sessionStorage.getItem("mma-live-now"))).toContain("Rancio");
    // /offline's own chunks go through the worker too, so the page hydrates with
    // no network (otherwise this test would pass without running any client code).
    await page.goto("/offline");
    await page.goto("/");
    await page.unroute("**/api/live/now");

    await context.setOffline(true);
    await page.goto("/luchadores").catch(() => {});
    await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();

    const header = page.locator("header[data-site-header]");
    // Hydrated: Spain's clock (useNow) has replaced the server's «--:--». It is
    // the one thing of the strip that stays with no network: it is local time.
    await expect(header.locator(".c1__clk .cd")).not.toHaveText("--:--");
    await expect(header).not.toContainText("Rancio");
    await expect(header).not.toContainText("Ir al directo");
    await expect(header).not.toContainText("Próxima");
    await expect(header).not.toHaveAttribute("data-on-air", "true");
    await expect(header.locator(".c1__badge")).toHaveCount(0);

    const footer = page.locator("footer");
    await footer.scrollIntoViewIfNeeded();
    await expect(footer.locator(".p3__show")).toHaveCount(0);
    await expect(footer).not.toContainText("Rancio");
    await expect(footer).not.toContainText("Estamos en directo");
    // The index and the legal links stay.
    await expect(footer.getByRole("link", { name: "Aviso legal" })).toHaveAttribute("href", "/aviso-legal");

    await context.setOffline(false);
  });

  // u-c7: the footer logo was the old /brand/wordmark.webp, an <img> the worker
  // never caches: with no network it was a broken image. Now it is the same
  // inline SVG as the header (logo «Piloto y placa», on every page).
  test("sin red, el logo del pie se pinta", async ({ page, context }) => {
    const fallidas: string[] = [];
    page.on("requestfailed", (request) => {
      if (/\/brand\//.test(request.url())) fallidas.push(request.url());
    });
    await page.goto("/");
    await esperarWorker(page);

    await context.setOffline(true);
    await page.goto("/luchadores").catch(() => {});
    await expect(page.getByRole("heading", { name: "Sin conexión" })).toBeVisible();

    const footer = page.locator("footer");
    await footer.scrollIntoViewIfNeeded();
    await expect(footer.locator("img")).toHaveCount(0);
    const logo = footer.getByRole("img", { name: "MMA Status" });
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((el) => el.tagName.toLowerCase())).toBe("svg");
    const caja = await logo.boundingBox();
    expect(caja!.width, "el logo del pie sin red no tiene ancho").toBeGreaterThan(100);
    expect(fallidas, "peticiones a /brand/ que fallan sin red").toEqual([]);

    await context.setOffline(false);
  });

  test("la cache contiene SOLO /offline y estaticos con hash", async ({
    page,
  }) => {
    await page.goto("/");
    await esperarWorker(page);

    const rutas = await page.evaluate(async () => {
      const nombres = await caches.keys();
      const urls: string[] = [];
      for (const nombre of nombres) {
        const cache = await caches.open(nombre);
        for (const req of await cache.keys()) {
          urls.push(new URL(req.url).pathname);
        }
      }
      return urls;
    });

    expect(rutas.length).toBeGreaterThan(0);
    // Se afirma sobre el INVENTARIO COMPLETO, no sobre una ruta concreta: así
    // el test sigue protegiendo el principio rector aunque mañana alguien añada
    // una regla de caché nueva.
    for (const ruta of rutas) {
      const permitida = ruta === "/offline" || ruta.startsWith("/_next/static/");
      expect(permitida, `ruta inesperada en cache: ${ruta}`).toBe(true);
    }
  });

  test("/en-vivo no se sirve de cache", async ({ page, context }) => {
    await page.goto("/en-vivo");
    await esperarWorker(page);
    await page.goto("/");

    await context.setOffline(true);
    await page.goto("/en-vivo").catch(() => {});
    await expect(
      page.getByRole("heading", { name: "Sin conexión" }),
    ).toBeVisible();

    await context.setOffline(false);
  });

  test("sin soporte de service worker la web carga igual", async ({ page }) => {
    const errores: string[] = [];
    page.on("pageerror", (e) => errores.push(e.message));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "serviceWorker", {
        get: () => undefined,
      });
    });
    await page.goto("/");
    await expect(page.locator("body")).toBeVisible();
    expect(errores).toEqual([]);
  });
});
