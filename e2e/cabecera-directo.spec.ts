import { test, expect, type Page } from "@playwright/test";

// [h-11] (owner, 3-dic-2026): on /en-vivo the header draws no strip and no
// state line (.c1__nx, «Próxima» / «Ir al directo»): it led to the very page
// the visitor was on, and the page carries its own ticker. On the other pages
// the strip stays. The rule and its wiring are pinned in lib/header-strip.test.ts;
// here, what the browser paints. Phone (the menu's foot) and desktop.
test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-light",
    "cabecera común: un proyecto de escritorio y uno móvil bastan",
  );
});

// «pre»: the strip's state line is a link to /en-vivo («Ir al directo»).
const PRE = { phase: "pre", live: false, eventId: 1, eventName: "UFC de prueba", daysUntil: 0 };

async function mockLiveNow(page: Page) {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: PRE }));
}

const header = (page: Page) => page.locator("header[data-site-header]");

test("fuera del directo la franja sigue, con su línea de estado", async ({ page }) => {
  await mockLiveNow(page);
  await page.goto("/eventos");
  await expect(header(page).locator(".c1__strip")).toHaveCount(1);
  await expect(header(page).locator(".c1__strip .c1__nx .plate--tally")).toBeVisible();
});

test("en /en-vivo no hay franja ni línea de estado, tampoco en el menú del móvil", async ({ page }, testInfo) => {
  await mockLiveNow(page);
  await page.goto("/en-vivo");
  // Decided from the pathname: fused from the first paint, answer or not.
  await expect(header(page)).toHaveClass(/(^|\s)c1--fused(\s|$)/);
  await expect(header(page).locator(".c1__strip")).toHaveCount(0);
  if (testInfo.project.name === "movil-light") {
    // The chip of the bar shows once the answer is in: from here the menu's
    // foot would have drawn the state line with the old code.
    await expect(header(page).locator(".c1__mini.is-live")).toBeVisible();
    await header(page).getByRole("button", { name: "Abrir menú" }).click();
    await expect(page.locator("#mobile-nav")).toBeVisible();
  }
  await expect(header(page).locator(".c1__nx")).toHaveCount(0);
});
