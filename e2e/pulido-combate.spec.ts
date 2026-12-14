import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// The polish of 14-dic-2026 (v-3) that only a browser can judge: pel-6, glob-1,
// glob-11, com-2, com-3, glob-13 and enf-3. Each test sets its own widths.

test.use({ serviceWorkers: "block" });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "each test sets its own widths: one project is enough");
});

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// ── pel-6 ────────────────────────────────────────────────────────────────
// «Gana …» sits over the winner's plate; on a phone the two corners start
// level, so it pushed only the winner's name down.
for (const [id, who] of [
  ["18718", "gana la azul"],
  ["14232", "gana la roja"],
  ["18253", "empate"],
] as const) {
  test(`pel-6 · /fights/${id} (${who}): los dos nombres a la misma altura en el móvil`, async ({ page }) => {
    for (const width of [360, 390, 820]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/fights/${id}`);
      const names = page.locator(".cara__c .l3__name");
      await expect(names).toHaveCount(2);
      const [red, blue] = await names.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
      expect(Math.abs(red - blue), `a ${width}: ${red} y ${blue}`).toBeLessThanOrEqual(1);
    }
  });
}

// ── glob-1 and glob-11, on the eve ───────────────────────────────────────
const EVE = (hours = 21) => ({
  phase: "pre",
  live: false,
  eventId: 1104,
  eventName: "UFC Fight Night: Salkilld vs. Saint Denis en Sídney",
  daysUntil: 1,
  prelimsAt: new Date(Date.now() + hours * 3600_000 + 60_000).toISOString(),
});

test("glob-1 · víspera: el nombre de la velada se corta con «…» y la flecha se ve siempre", async ({ page }) => {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: EVE() }));
  for (const width of [320, 390, 640]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/eventos");
    await esperarHidratacion(page);
    const name = page.locator(".c1__strip .c1__name");
    await expect(name).toBeVisible();
    const m = await page.evaluate(() => {
      const arrow = document.querySelector(".c1__strip .c1__go svg")!.getBoundingClientRect();
      const name = document.querySelector<HTMLElement>(".c1__strip .c1__name")!;
      const at = document.elementFromPoint(arrow.left + arrow.width / 2, arrow.top + arrow.height / 2);
      return {
        arrow: { left: arrow.left, right: arrow.right, width: arrow.width },
        arrowOnTop: !!at?.closest(".c1__go"),
        nameRight: name.getBoundingClientRect().right,
        cut: name.scrollWidth > name.clientWidth,
        ellipsis: getComputedStyle(name).textOverflow,
      };
    });
    expect(m.arrow.width).toBeGreaterThan(8);
    expect(m.arrow.right, `a ${width}: la flecha se sale`).toBeLessThanOrEqual(width);
    expect(m.arrowOnTop, `a ${width}: la flecha está tapada`).toBe(true);
    expect(m.nameRight, `a ${width}: el nombre pisa la flecha`).toBeLessThanOrEqual(m.arrow.left);
    if (width === 320) expect(m.cut, "a 320 ese nombre no cabe").toBe(true);
    expect(m.ellipsis).toBe("ellipsis");
  }
});

test("glob-11 · víspera: la plaquita del menú dice «21h», sin «0d»", async ({ page }) => {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: EVE() }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/eventos");
  await expect(page.locator(".hdr__nav .c1__badge")).toHaveText("21h");
});

// ── com-2 ────────────────────────────────────────────────────────────────
test("com-2 · el pie no enlaza a la página en la que ya estás", async ({ page }) => {
  const { estelar } = await (await page.request.get("/api/live/estelar")).json();
  test.skip(!estelar, "no hay próxima velada con estelar: el pie no pinta el cartel");
  const card = `/eventos/${estelar.eventId}`;
  const fight = `/fights/${estelar.fightId}`;
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [url, seesCard, seesFight] of [
    ["/contacto", 1, 1],
    [card, 0, 1],
    [fight, 1, 0],
  ] as const) {
    await page.goto(url);
    const poster = page.locator("footer .p3e__duo");
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(poster).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator(`footer .p3__acts a[href="${card}"]`), `${url}: «Ver la cartelera»`).toHaveCount(seesCard);
    await expect(page.locator(`footer .p3e__foot a[href="${fight}"]`), `${url}: «Analizar el cara a cara»`).toHaveCount(seesFight);
  }
});

// ── com-3 ────────────────────────────────────────────────────────────────
test("com-3 · las cifras de los promedios llevan espacio («51 %») y caben en su columna", async ({ page }) => {
  for (const url of ["/fights/18718", "/enfrentamiento?red=7090&blue=6914"]) {
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(url);
      const cells = page.locator(".mir__v", { hasText: "%" });
      await expect(cells.first()).toBeAttached();
      for (const { text, over } of await cells.evaluateAll((els) =>
        els.map((el) => ({ text: el.textContent ?? "", over: el.scrollWidth - el.clientWidth })),
      )) {
        expect(text).toMatch(/\d %/);
        expect(over, `${url} a ${width}: «${text}» se sale`).toBeLessThanOrEqual(0);
      }
      expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    }
  }
});

// ── glob-13 ──────────────────────────────────────────────────────────────
test("glob-13 · la 404 enlaza con cifras reales y su buscador encuentra luchadores y veladas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto("/esto-no-existe");
  expect(response!.status()).toBe(404);
  const links = page.locator(".salidas a");
  await expect(links).toHaveCount(4);
  await expect(links.nth(0)).toContainText(/\d\.\d{3} fichas con su récord/);
  await expect(links.nth(1)).toContainText(/\d{3,} veladas con su cartelera/);
  await esperarHidratacion(page);
  const box = page.getByRole("searchbox", { name: "Buscar un luchador o un evento" });
  await box.fill("topuria");
  await expect(page.locator('.sugg a[href^="/fighters/"]').first()).toBeVisible();
  // …and Enter on a word that only names veladas opens the velada.
  await box.fill("UFC 300");
  await expect(page.locator('.sugg a[href^="/eventos/"]').first()).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/eventos\/\d+$/);
});

// ── enf-3 ────────────────────────────────────────────────────────────────
test("enf-3 · un solo título, y el botón rojo carga el estelar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/enfrentamiento");
  await esperarHidratacion(page);
  await expect(page.locator("h1")).toHaveText(["Pon a dos luchadores frente a frente"]);
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  const go = page.locator(".enf .btn--go");
  test.skip((await go.count()) === 0, "no hay próxima velada con estelar: el bloque no sale, a propósito");
  const href = (await go.getAttribute("href"))!;
  await go.click();
  await expect(page).toHaveURL(new RegExp(`${href.replace("?", "\\?")}$`));
  await expect(page.locator("#cara .l3__name")).toHaveCount(2);
  await expect(page.locator("h1")).toHaveText(["Arma tu enfrentamiento UFC"]);
  await expect(page.locator("h1")).toBeInViewport();
});
