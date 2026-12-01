import { test, expect, type Page } from "@playwright/test";

// t6-9 (owner, 1-dic-2026): the red pilot of the «MMA STATUS» logo blinks like a
// camera's «● REC» ONLY while a card is live; the rest of the time it stays still,
// and with prefers-reduced-motion it never moves. The header is the same on every
// page and viewport: one project is enough.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cabecera común: se corre en un solo proyecto");
});

const LIVE = {
  phase: "live",
  live: true,
  eventId: 1,
  eventName: "UFC de prueba",
  daysUntil: 0,
};

async function mockLiveNow(page: Page, payload: Record<string, unknown>) {
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: payload }));
}

const header = (page: Page) => page.locator("header[data-site-header]");
const pilotDot = (page: Page) => header(page).locator('.logo svg [data-pilot="dot"]');

async function animationName(page: Page) {
  return pilotDot(page).evaluate((el) => getComputedStyle(el).animationName);
}

test("en directo: la cabecera sale al aire y el piloto parpadea", async ({ page }) => {
  await mockLiveNow(page, LIVE);
  await page.goto("/eventos");
  await expect(header(page)).toHaveAttribute("data-on-air", "true");
  await expect.poll(() => animationName(page)).not.toBe("none");
  const duration = await pilotDot(page).evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
  expect(duration).toBeGreaterThanOrEqual(1.2);
  expect(duration).toBeLessThanOrEqual(1.6);
});

test("sin velada: el piloto se queda fijo", async ({ page }) => {
  await mockLiveNow(page, { phase: "none" });
  await page.goto("/eventos");
  await expect(header(page)).not.toHaveAttribute("data-on-air", "true");
  await expect(pilotDot(page)).toBeAttached();
  expect(await animationName(page)).toBe("none");
});

test("víspera (pre): el piloto se queda fijo", async ({ page }) => {
  await mockLiveNow(page, { ...LIVE, phase: "pre", live: false });
  await page.goto("/eventos");
  // The strip's tally plate shows once the answer has arrived.
  await expect(header(page).locator(".c1__strip .plate--tally")).toBeVisible();
  await expect(header(page)).not.toHaveAttribute("data-on-air", "true");
  expect(await animationName(page)).toBe("none");
});

test("en directo con movimiento reducido: el piloto no se mueve", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockLiveNow(page, LIVE);
  await page.goto("/eventos");
  await expect(header(page)).toHaveAttribute("data-on-air", "true");
  expect(await animationName(page)).toBe("none");
  const ring = header(page).locator('.logo svg [data-pilot="ring"]');
  expect(await ring.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});
