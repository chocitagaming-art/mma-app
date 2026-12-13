import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// [portada] (owner, 6-dic-2026: option 2 of
// docs/experiments/2026-12-06-fallos-1105/directo-5-portada-movil.html). On the
// owner's iPhone at 16:16 of fight night the home stacked five live signals on
// the first screen: the header strip «● En directo», the bar's chip, the old
// PINK banner (live-banner.tsx, shadcn's bg-primary, «… · en directo · Sigue los
// resultados →»), the ticker's dot and the hero's «Ver en directo».
//
// Now: no pink banner and no header strip (the home carries the results ticker,
// so the header fuses like the fighter page: «two strips, never three»). What is
// left is the bar (chip on a phone, «En directo» with its dot on a desktop), the
// ticker (it stays: «está bien así») and the hero's «Ver en directo» in line.
// FAILS on the old code: the strip is drawn and the pink banner is there.

test.use({ serviceWorkers: "block" });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "each test sets its own widths: one project is enough");
});

const LIVE = { phase: "live", live: true, eventId: 1097, eventName: "UFC 335: Prueba vs. Ensayo", daysUntil: 0 };

async function abrirPortada(page: Page, payload: Record<string, unknown>, width: number) {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: payload }));
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.goto("/");
  await esperarHidratacion(page);
}

for (const width of [390, 1440]) {
  test(`en directo a ${width} px: sin aviso rosa, sin franja y la cabecera fundida con la cinta`, async ({ page }) => {
    await abrirPortada(page, LIVE, width);
    const header = page.locator("header[data-site-header]");
    // The answer has arrived: the pilot is on air.
    await expect(header).toHaveAttribute("data-on-air", "true");

    // No strip above the bar, and the bar wears the fused red line.
    await expect(header.locator(".c1__strip")).toHaveCount(0);
    await expect(header).toHaveClass(/(^|\s)c1--fused(\s|$)/);

    // No pink banner: nothing on the page says «Sigue los resultados».
    await expect(page.getByText("Sigue los resultados")).toHaveCount(0);

    // Right under the header comes the ticker, nothing in between.
    const primero = await page.evaluate(() => {
      const home = document.querySelector("main .no-watermark");
      const el = home?.firstElementChild as HTMLElement | null;
      return el ? `${el.tagName.toLowerCase()}.${el.className}` : null;
    });
    expect(primero, "lo primero de la portada").toMatch(/tkwrap/);
    const bottomHeader = (await header.boundingBox())!;
    const ticker = (await page.locator("main .tkwrap").first().boundingBox())!;
    expect(Math.abs(ticker.y - (bottomHeader.y + bottomHeader.height)), "hueco entre cabecera y cinta").toBeLessThanOrEqual(1);

    // The bar keeps its live signal: the chip on a phone, the nav link on a desktop.
    if (width < 981) {
      await expect(header.locator("a.c1__mini", { hasText: "En directo" })).toBeVisible();
    } else {
      await expect(header.locator('.hdr__nav a.is-live[href="/en-vivo"]')).toBeVisible();
    }

    // The hero's «Ver en directo» stays (in line, not a second red button).
    const hero = page.locator("section:has(h1)").first();
    await expect(hero.getByRole("link", { name: "Ver en directo", exact: true })).toBeVisible();
  });
}

// [n-18] (the owner, 12-dic): with the 1097 on the air the home's ticker still ran the results of
// the event before. On the night it runs the card's, the same lines as /en-vivo. The canned night
// (EN_VIVO_FIXTURE=1 + the en_vivo_fixture cookie) serves both pages here.
const cinta = (page: Page) =>
  page
    .locator("main .tkwrap")
    .first()
    .evaluate((el) => {
      const clean = (node: Element | null) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
      return {
        rotulo: clean(el.querySelector(".ticker__lbl")),
        live: el.querySelector(".ticker")?.getAttribute("data-live"),
        lineas: [...el.querySelectorAll(".ticker__set:not([aria-hidden]) .ticker__item b")].map((b) => clean(b.parentElement)),
      };
    });

for (const { estado, live, rotulo } of [
  { estado: "combate", live: "true", rotulo: /^En directo/ },
  { estado: "terminado", live: "false", rotulo: /^Resultados/ },
]) {
  test(`la cinta, con la velada en «${estado}»: los resultados de esa noche, los mismos que en /en-vivo`, async ({
    page,
    context,
    baseURL,
  }) => {
    const host = new URL(baseURL ?? "http://localhost:3217").hostname;
    await context.addCookies([{ name: "en_vivo_fixture", value: estado, domain: host, path: "/" }]);
    await abrirPortada(page, LIVE, 390);
    const portada = await cinta(page);
    expect(portada.rotulo, "¿el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1)?").toMatch(rotulo);
    expect(portada.live).toBe(live);
    expect(portada.lineas.length, "la cinta no lleva ningún resultado").toBeGreaterThan(0);
    expect(portada.lineas.join(" | ")).toContain(" gana a ");
    // The home keeps its «▶ Shorts» in the ticker.
    await expect(page.locator("main .tkwrap").first().getByRole("button", { name: /Shorts/i })).toBeVisible();
    await page.goto("/en-vivo");
    await expect(page.locator(`[data-en-vivo-fixture="${estado}"]`)).toHaveCount(1);
    expect(await cinta(page)).toEqual(portada);
  });
}

test("la cinta, sin velada en marcha (también la víspera): la de siempre, nunca «En directo»", async ({
  page,
  context,
  baseURL,
}) => {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: "sin", domain: host, path: "/" }]);
  await abrirPortada(page, { phase: "none" }, 390);
  const semana = await cinta(page);
  expect(semana.live).toBe("false");
  expect(semana.rotulo).toMatch(/^(Resultados|Shorts de la UFC)/);
  // The eve: the same ticker as any other day of the week.
  await context.addCookies([{ name: "en_vivo_fixture", value: "previa", domain: host, path: "/" }]);
  await page.reload();
  expect(await cinta(page)).toEqual(semana);
});

test("sin velada y en la víspera la portada también va sin franja (lleva la cinta siempre)", async ({ page }) => {
  for (const payload of [
    { phase: "none" },
    {
      phase: "pre",
      live: false,
      eventId: 1097,
      eventName: "UFC 335",
      daysUntil: 0,
      prelimsAt: new Date(Date.now() + 5 * 3600_000).toISOString(),
    },
  ]) {
    await page.unroute("**/api/live/now");
    await abrirPortada(page, payload, 390);
    const header = page.locator("header[data-site-header]");
    await expect(header.locator(".c1__strip"), `fase ${payload.phase}`).toHaveCount(0);
    await expect(header).toHaveClass(/(^|\s)c1--fused(\s|$)/);
  }
});

// Revisión [portada] (6-dic): the hero's stage is «the viewport minus the chrome
// above it» (--cabecera-h). It still subtracted the strip (158 = 48 + 65 + 45), so
// with the home fused the stage came out 48 px short: at 1366×768 the corners'
// photos measured 610 px where 768 − 110 = 658 fit. A short screen is where it
// shows: at 1440×900 the photo already tops out at its own 700 px.
test("el escenario del héroe es la pantalla bajo la cabecera fundida (1366×768)", async ({ page }) => {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  await esperarHidratacion(page);
  const ticker = (await page.locator("main .tkwrap").first().boundingBox())!;
  expect(Math.round(ticker.y + ticker.height), "lo que hay encima del héroe: barra 65 + cinta 45").toBe(110);
  const fotos = await page
    .locator(".cara--portada .cara__c .cara__ph")
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(fotos, "alto de las fotos de las dos esquinas: 768 − 110").toEqual([658, 658]);
});

test("las páginas sin cinta conservan la franja", async ({ page }) => {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: LIVE }));
  await page.goto("/eventos");
  const header = page.locator("header[data-site-header]");
  await expect(header.locator(".c1__strip .plate--tally")).toBeVisible();
  await expect(header).not.toHaveClass(/(^|\s)c1--fused(\s|$)/);
});
