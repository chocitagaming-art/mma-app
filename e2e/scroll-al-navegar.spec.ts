import { test, expect, type Locator, type Page } from "@playwright/test";

import { fakeYouTubeEmbeds } from "./helpers";

// ── A new page opens at the TOP (r-1, owner's review of 30-nov-2026) ─────────
//
// THE BUG, measured in production (a65b61b) on 30-nov with Playwright: scrolled
// down /clasificacion (scrollY 824), a click on a fighter opened his page at
// scrollY 776 instead of 0. Same from /salon-de-la-fama and /fighters, at 390
// and at 1440. On the installed app (PWA, no browser bar) the owner lands in
// the middle of every page and has to scroll up by hand.
//
// THE CAUSE, traced in the same session by wrapping getComputedStyle: since the
// redesign (s22) every route imports its own stylesheet (ficha.css,
// fighters.css…). React 19 hoists that <link rel="stylesheet"> into <head>, so
// it is the FIRST host node of the new segment. Next's scroll handler
// (InnerScrollAndFocusHandlerOld in layout-router.js) starts from that node,
// skips it (zero rect), walks its siblings through <head>, runs out of them and
// returns WITHOUT scrolling. The fix was experimental.appNewScrollHandler; since
// Next 16.4 that handler is the only one and there is no flag to set [seg-3].
//
// The guards below pin what must NOT change with that fix: «Cargar más» of
// /tendencias is a Link with scroll={false} (an accumulative feed must not jump
// to the top) and the browser's back still returns to where the reader was.

// How far down the origin page must be before the click. Well past one screen
// on every project (the tallest viewport is 1024), so "kept the old scroll" and
// "went to the top" can never look alike.
const MIN_DEPTH = 1200;

// The fighter link to click: the first one in <main> whose top sits at least
// MIN_DEPTH below the top of the document. The page is walked down a screen at a
// time: off-screen sections can skip layout (content-visibility, lazy bands),
// and their links measure 0×0 until they come near the viewport.
async function deepFighterLink(page: Page) {
  // r-13: on production `load` can fire while loading.tsx is still on screen
  // (/clasificacion: 0 links, 2.174 px): the walk then ended at a random depth.
  // Wait for the real page: no skeleton (they say aria-busy) and fighter links.
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('main a[href^="/fighters/"]').first()).toBeAttached();
  const index = await page.evaluate(async (minDepth) => {
    const find = () =>
      [...document.querySelectorAll<HTMLAnchorElement>('main a[href^="/fighters/"]')].findIndex((a) => {
        const r = a.getBoundingClientRect();
        return /^\/fighters\/\d+$/.test(a.getAttribute("href") ?? "") && r.top + scrollY >= minDepth && r.height > 0;
      });
    for (let step = 0; step < 30; step++) {
      const found = find();
      if (found >= 0) return found;
      window.scrollBy(0, Math.round(innerHeight * 0.8));
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return find();
  }, MIN_DEPTH);
  expect(index, `no fighter link at least ${MIN_DEPTH}px down the page`).toBeGreaterThanOrEqual(0);
  const link = page.locator('main a[href^="/fighters/"]').nth(index);
  await settleAndCenter(link);
  return link;
}

// r-13: centred, never under the sticky header (65 px) + jump bar (118 px).
// scrollIntoViewIfNeeded could leave it at the top edge, under them; then
// Playwright's click scrolled AGAIN to reach it (1247 -> 486) and the test
// compared the return against a place the click never happened at.
// The cards also rise in (rise-in, 0.7 s + up to 400 ms of delay) and on
// production that starts AFTER `load`. A link still moving is «not stable» for
// Playwright, and every retry of its click scrolls the page itself
// (scrollIntoView block end / center / start): the click then happens at
// another height. So: centre it and let the finite animations end.
async function settleAndCenter(target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await target.page().evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((an) => Number.isFinite(an.effect?.getComputedTiming().endTime ?? Infinity))
        .map((an) => an.finished.catch(() => undefined)),
    ),
  );
}

// The scroll at the very moment of the click (capture-phase pointerdown): that
// is the place the browser saves for this entry and must give back. Measuring
// it here, not before link.click(), keeps any scroll Playwright's actionability
// does out of the comparison.
async function armClickProbe(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __clickY?: number };
    delete w.__clickY;
    addEventListener("pointerdown", () => { w.__clickY ??= scrollY; }, { capture: true, once: true });
  });
}

async function clickY(page: Page): Promise<number> {
  const y = await page.evaluate(() => (window as unknown as { __clickY?: number }).__clickY);
  expect(y, "the click probe did not fire").toBeDefined();
  return y as number;
}

test.beforeEach(async ({ page }) => {
  await fakeYouTubeEmbeds(page);
});

const ORIGINS = ["/clasificacion", "/salon-de-la-fama", "/fighters"];

for (const origin of ORIGINS) {
  test(`de ${origin} a una ficha: la ficha se abre arriba`, async ({ page }) => {
    await page.goto(origin, { waitUntil: "load" });

    const link = await deepFighterLink(page);
    await armClickProbe(page);

    await link.click();
    await page.waitForURL((url) => /^\/fighters\/\d+$/.test(url.pathname));
    // The fighter's own page, not its loading skeleton: the h1 is his name.
    await expect(page.locator("main h1").first()).toBeVisible();
    const before = await clickY(page);
    expect(before, "the origin page was not scrolled down at the click").toBeGreaterThan(MIN_DEPTH / 2);

    await expect
      .poll(() => page.evaluate(() => Math.round(scrollY)), {
        message: `the fighter page kept the scroll of ${origin} (${Math.round(before)}px) instead of opening at the top`,
      })
      .toBeLessThanOrEqual(1);
  });
}

test("atrás del navegador vuelve a la altura de la que se salió", async ({ page }) => {
  await page.goto("/clasificacion", { waitUntil: "load" });
  const link = await deepFighterLink(page);
  const placed = await page.evaluate(() => scrollY);
  await armClickProbe(page);

  await link.click();
  await page.waitForURL((url) => /^\/fighters\/\d+$/.test(url.pathname));
  await expect(page.locator("main h1").first()).toBeVisible();
  const before = await clickY(page);
  expect(Math.abs(before - placed), "the click scrolled the page before clicking").toBeLessThanOrEqual(2);
  expect(before, "the origin page was not scrolled down at the click").toBeGreaterThan(MIN_DEPTH / 2);

  await page.goBack();
  await page.waitForURL((url) => url.pathname === "/clasificacion");
  await expect
    .poll(() => page.evaluate(() => scrollY), {
      message: `back to /clasificacion did not restore the reader's place (${Math.round(before)}px)`,
    })
    .toBeGreaterThan(before - 150);
});

test("«Cargar más» de Tendencias no salta arriba", async ({ page }) => {
  await page.goto("/tendencias", { waitUntil: "load" });
  const more = page.getByRole("link", { name: /Cargar más/i });
  test.skip((await more.count()) === 0, "the feed has no more items today");

  await settleAndCenter(more);
  const placed = await page.evaluate(() => scrollY);
  await armClickProbe(page);

  await more.click();
  await page.waitForURL((url) => url.searchParams.has("mostrar"));
  const before = await clickY(page);
  expect(Math.abs(before - placed), "the click scrolled the page before clicking").toBeLessThanOrEqual(2);
  expect(before, "«Cargar más» sits in the first screen: nothing to measure").toBeGreaterThan(300);
  await page.waitForLoadState("load");
  // The next batch rendered (one more «Cargar más» or none) and the page did not
  // jump to the top.
  await expect
    .poll(() => page.evaluate(() => scrollY), { message: "«Cargar más» sent the reader back to the top" })
    .toBeGreaterThan(before - 150);
});

// ── «Volver» goes back to where the reader came from (r-2) ──────────────────
//
// Installed as an app there is no browser back button: the page's own «Volver»
// is the only way back. Before r-2 it always went to a fixed parent (Salón →
// ficha → «Luchadores» landed on /fighters). The fixed-href cases (direct
// entry) stay in navegacion.spec.ts.
for (const origin of ["/salon-de-la-fama", "/clasificacion"]) {
  test(`de ${origin} a una ficha y «Volver»: de vuelta a ${origin}, a la misma altura`, async ({ page }) => {
    await page.goto(origin, { waitUntil: "load" });
    const link = await deepFighterLink(page);
    const placed = await page.evaluate(() => scrollY);
    await armClickProbe(page);

    await link.click();
    await page.waitForURL((url) => /^\/fighters\/\d+$/.test(url.pathname));
    await expect(page.locator("main h1").first()).toBeVisible();
    const before = await clickY(page);
    expect(Math.abs(before - placed), "the click scrolled the page before clicking").toBeLessThanOrEqual(2);
    expect(before, "the origin page was not scrolled down at the click").toBeGreaterThan(MIN_DEPTH / 2);

    // Scoped to <main> and to «Volver a…» / «Volver» exactly: the footer's
    // «Volver arriba» (#main-content) also starts with «Volver», and a loose
    // /^Volver/ clicked it instead (30-nov, the first green run).
    const back = page.locator("main").getByRole("link", { name: /^Volver( a |$)/i });
    await expect(back).toHaveCount(1);
    await expect(back).toHaveText(/Volver/);
    await back.click();

    await page.waitForURL((url) => url.pathname === origin);
    await expect
      .poll(() => page.evaluate(() => scrollY), {
        message: `«Volver» reached ${origin} but not the reader's place (${Math.round(before)}px)`,
      })
      .toBeGreaterThan(before - 150);
  });
}
