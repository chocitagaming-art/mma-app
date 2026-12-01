import { expect, test, type Page } from "@playwright/test";

import { fakeYouTubeEmbeds } from "./helpers";

// ── What covers the page, and the turn manager ─────────────────────────────
//
// YouTube's rules: nothing in front of the player. The turn manager
// (components/playback) takes the AUTOMATIC player away while a blocker is
// open, and brings it back when it closes; what the visitor chose stays.
//
//   · The videos lightbox (video-modal.tsx) used to be checked here against
//     UFC TV, on the home: opening a video took UFC TV away (R10, «uno a la
//     vez»). Since portada-news (1-dic-2026) the home's «Noticias» has no
//     videos, and UFC TV lives only on the home: the modal and UFC TV no
//     longer share any page, so those two tests went away. The modal itself
//     is checked on /tendencias?tipo=videos (e2e/portada-noticias.spec.ts),
//     and «one at a time» by the turn-controller unit tests.
//   · The mobile menu (site-header.tsx) did not close when the visitor left
//     with the logo or the EN VIVO chip: /en-vivo opened with the menu open,
//     every player blocked and the broadcast's ▶ dead until it was closed.
//
// No network: UFC TV is canned (UFC_TV_FIXTURE=loop) and every iframe loads
// the fake YouTube of helpers.ts.
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-light",
    "the viewport is set per test and the theme changes nothing here: one project is enough",
  );
  test.skip(
    Boolean(process.env.PLAYWRIGHT_BASE_URL) &&
      (process.env.UFC_SHORTS_FIXTURE !== "list" || process.env.UFC_TV_FIXTURE !== "loop"),
    "con PLAYWRIGHT_BASE_URL hacen falta UFC_SHORTS_FIXTURE=list y UFC_TV_FIXTURE=loop",
  );
  await page.route("**/*", (route) => {
    if (route.request().url().startsWith(baseURL ?? "http://localhost")) return route.continue();
    return route.abort();
  });
  // Last, so it wins over the catch-all for youtube-nocookie.
  await fakeYouTubeEmbeds(page);
});

test.describe("el menú móvil se cierra al navegar", () => {
  const hamburger = (page: Page) => page.locator('button[aria-controls="mobile-nav"]');
  const mobileMenu = (page: Page) => page.locator("#mobile-nav");
  const logo = (page: Page) => page.getByRole("link", { name: "MMA Status, ir a la portada" });

  test.beforeEach(async ({ page }) => {
    // A night of an event: the header shows the EN VIVO chip.
    await page.route("**/api/live/now", (route) =>
      route.fulfill({
        status: 200,
        json: { phase: "live", live: true, eventId: 357, eventName: "UFC 306", daysUntil: 0 },
      }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
  });

  async function openMenu(page: Page) {
    await hamburger(page).click();
    await expect(mobileMenu(page)).toBeVisible();
  }

  async function expectMenuClosed(page: Page) {
    await expect(mobileMenu(page)).toBeHidden();
    await expect(hamburger(page)).toHaveAttribute("aria-expanded", "false");
  }

  test("con el logo, desde otra página y desde la portada misma", async ({ page }) => {
    await page.goto("/eventos");
    await openMenu(page);
    await logo(page).click();
    await expect(page).toHaveURL(/\/$/);
    await expectMenuClosed(page);

    // Already on the home: the route does not change, the menu closes anyway.
    await openMenu(page);
    await logo(page).click();
    await expectMenuClosed(page);
  });

  // Remodelación s22: the chip says «En directo» (one word for the live, DESIGN
  // rule 13), and on a card night it is always in the phone bar.
  test("con el chip EN DIRECTO: se llega a /en-vivo con el menú cerrado", async ({ page }) => {
    await page.goto("/");
    const chip = page.locator("header a.c1__mini", { hasText: "En directo" });
    await expect(chip).toBeVisible();
    await openMenu(page);
    await chip.click();
    await expect(page).toHaveURL(/\/en-vivo$/);
    await expectMenuClosed(page);
  });
});
