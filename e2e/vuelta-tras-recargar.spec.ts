import { expect, test as base, type Browser, type Page } from "@playwright/test";

import { aislarDeTerceros, fakeYouTubeEmbeds } from "./helpers";

// ── Reload a fighter page, go back: the list must not jump to its END (r-14, capa A) ──
//
// THE BUG, measured in production (d1e18cd) on 1-dic-2026, service worker
// blocked: /clasificacion scrolled to ~2500, a click on a fighter, a RELOAD of
// his page and back:
//   · WebKit 390x844: 2500 → 2068 (still the skeleton) → 8915, the END of the
//     page (2 of 2 runs).
//   · Chromium 1280x800: 8232, also the end.
//   · WebKit 1280x800 stays at 1544; Chromium 390 comes back right (2548).
//
// WHY: the whole site is dynamic (the CSP nonce makes layout.tsx read
// headers()). After a reload the router cache is empty, so going back is a
// soft navigation that paints loading.tsx first (2.300-2.900 px): the browser
// clamps the saved scroll to the skeleton's height. When the real list
// arrives, scroll anchoring picks a node of the FOOTER — the only thing in
// view down there — and keeps it in place: the reader is thrown to the end.
//
// CAPA A (this spec): `footer { overflow-anchor: none }` in globals.css. The
// footer can no longer be the anchor, so the page does not jump to the end.
// The reader may still land a few hundred px above where he was: getting the
// exact height back is capa B (a bounded restorer in nav-history.ts), not
// built yet — this spec does NOT ask for it.
//
// The skeleton is forced locally: every RSC request (header `rsc: 1`) of the
// way back is held 1.5 s, as production's MISS + no-store makes it slow.
//
// What the spec demands is the CAUSE, not the skeleton itself: that the page was
// for a moment too short to hold the saved scroll. Up to Next 16.2 that phase
// always ended in the skeleton; since 16.4 WebKit empties <main> first and the
// skeleton lasts an instant or never paints [seg-3]. Same clamp, and the reader
// ends at the same height in 16.2.12, 16.4.6 and 16.5.3 (1752 of 10326, 22-dic).
//
// Only the two cases that reach the END in production are tested. WebKit
// 1280x800 is left out on purpose: it already stopped at 1544 without the
// fix, so it would pass with or without it (its gap is capa B).
//
// ⚠️ Never seen RED yet (no Playwright in the session that wrote it). Before
// merging, run it twice in the serial e2e queue: once with the footer rule of
// globals.css commented out — RED expected in both cases — and once with it —
// GREEN. If Chromium 1280 still ends at the bottom WITH the rule, mark that
// case `test.fixme` with the measurement and leave it for capa B.
// WebKit is launched by hand, as in short-cede.spec.ts (playwright.config.ts
// has no WebKit project).
//
// ⚠️ Y NADA de `test.only`: con CI=true, `forbidOnly` tumba la recolección.

type Motor = "chromium" | "webkit";

const test = base.extend<object, { abrirWebkit: () => Promise<Browser> }>({
  abrirWebkit: [
    async ({ playwright }, ofrecer) => {
      const lanzado: { webkit: Browser | null } = { webkit: null };
      await ofrecer(async () => {
        lanzado.webkit ??= await playwright.webkit.launch().catch((error: unknown) => {
          throw new Error(`No arranca WebKit: instálalo con «npx playwright install webkit». (${String(error)})`);
        });
        return lanzado.webkit;
      });
      await lanzado.webkit?.close();
    },
    { scope: "worker" },
  ],
});

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada test fija su motor y su tamaño: basta un proyecto");
});

// How far down /clasificacion the reader is when he opens a fighter.
const DEPTH = 2500;

// What tells /clasificacion apart from the fighter page during the soft
// navigation back: the URL changes first, while the fighter page (no
// aria-busy, links to /fighters/ in its <main>) is still on screen. Both the
// skeleton and the real list hang from `.clasif`; only the skeleton has
// `.cl-load` (loading.tsx vs page.tsx).
const SKELETON = "main .clasif.cl-load";
const REAL_LIST = "main .clasif:not(.cl-load)";

const CASES: { motor: Motor; width: number; height: number }[] = [
  { motor: "webkit", width: 390, height: 844 },
  { motor: "chromium", width: 1280, height: 800 },
];

/** The first fighter link at least DEPTH px down <main>, centred and still. */
async function fighterLinkAtDepth(page: Page) {
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('main a[href^="/fighters/"]').first()).toBeAttached();
  const index = await page.evaluate(async (depth) => {
    const find = () =>
      [...document.querySelectorAll<HTMLAnchorElement>('main a[href^="/fighters/"]')].findIndex((a) => {
        const r = a.getBoundingClientRect();
        return /^\/fighters\/\d+$/.test(a.getAttribute("href") ?? "") && r.top + scrollY >= depth && r.height > 0;
      });
    // Walk down a screen at a time: off-screen bands can skip layout.
    for (let step = 0; step < 30; step++) {
      const found = find();
      if (found >= 0) return found;
      window.scrollBy(0, Math.round(innerHeight * 0.8));
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return find();
  }, DEPTH);
  expect(index, `no fighter link at least ${DEPTH}px down /clasificacion`).toBeGreaterThanOrEqual(0);
  const link = page.locator('main a[href^="/fighters/"]').nth(index);
  await link.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  // The cards rise in: let the finite animations end so the click does not
  // scroll the page again.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((an) => Number.isFinite(an.effect?.getComputedTiming().endTime ?? Infinity))
        .map((an) => an.finished.catch(() => undefined)),
    ),
  );
  return link;
}

for (const { motor, width, height } of CASES) {
  test(`${motor} ${width}x${height}: recargar una ficha y volver no tira al final de /clasificacion`, async ({
    browser,
    abrirWebkit,
    baseURL,
  }) => {
    const navegador = motor === "webkit" ? await abrirWebkit() : browser;
    // Sin service worker: el de la PWA sirve el CSS viejo (CLAUDE.md, trampas).
    const contexto = await navegador.newContext({ baseURL, viewport: { width, height }, serviceWorkers: "block" });
    try {
      const page = await contexto.newPage();
      await aislarDeTerceros(page, baseURL);
      await fakeYouTubeEmbeds(page);

      await page.goto("/clasificacion", { waitUntil: "load" });
      const link = await fighterLinkAtDepth(page);
      const before = await page.evaluate(() => scrollY);
      expect(before, "/clasificacion was not scrolled down before the click").toBeGreaterThan(DEPTH - height);

      await link.click();
      await page.waitForURL((url) => /^\/fighters\/\d+$/.test(url.pathname));
      await expect(page.locator("main h1").first()).toBeVisible();

      await page.reload({ waitUntil: "load" });
      await expect(page.locator("main h1").first()).toBeVisible();

      // From here on, hold every RSC request: the way back paints the skeleton
      // first, as in production. Registered last, so it runs before the
      // catch-all of aislarDeTerceros, and then falls back to it.
      await page.route("**/*", async (route) => {
        if (route.request().headers()["rsc"] === "1") await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.fallback();
      });

      // Every frame of the way back, from inside the page: the short phase can
      // last less than Playwright's polling. A soft navigation keeps `window`; a
      // full page load would lose the record and fail below, as it should.
      await page.evaluate((real) => {
        const w = window as unknown as { __shortest?: number };
        w.__shortest = Infinity;
        const look = () => {
          if (location.pathname === "/clasificacion") {
            if (document.querySelector(real)) return;
            w.__shortest = Math.min(w.__shortest!, document.documentElement.scrollHeight - innerHeight);
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }, REAL_LIST);

      await page.goBack();
      await page.waitForURL((url) => url.pathname === "/clasificacion");
      // The real list, never the fighter page still there when the URL changes.
      await expect(page.locator(REAL_LIST)).toBeAttached();
      const shortest = await page.evaluate(() => (window as unknown as { __shortest?: number }).__shortest ?? null);
      expect(shortest, "the way back was a full page load: the bug is not reproduced").not.toBeNull();
      expect(shortest!, "the page was never too short for the saved scroll: the bug is not reproduced").toBeLessThan(before);
      await expect(page.locator(SKELETON)).toHaveCount(0);
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      await expect(page.locator(`${REAL_LIST} a[href^="/fighters/"]`).first()).toBeAttached();

      // Watch for 3 s once the real list is in: the jump happens as it lays out.
      // Only samples taken with the real list mounted count.
      const all = await page.evaluate(
        async ({ real }) => {
          const out: { y: number; max: number; real: boolean }[] = [];
          const end = performance.now() + 3000;
          while (performance.now() < end) {
            out.push({
              y: Math.round(scrollY),
              max: document.documentElement.scrollHeight - innerHeight,
              real: !!document.querySelector(real) && !document.querySelector('main [aria-busy="true"]'),
            });
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          return out;
        },
        { real: REAL_LIST },
      );
      const samples = all.filter((s) => s.real);
      expect(samples.length, "the real list was not on screen while watching").toBeGreaterThan(all.length / 2);
      const last = samples.at(-1)!;
      expect(last.max, "/clasificacion is too short to tell «the end» from «where he was»").toBeGreaterThan(before + 1000);
      const atEnd = samples.filter((s) => s.y >= s.max - 50);
      expect(
        atEnd,
        `back to /clasificacion threw the reader to the end of the page (was at ${Math.round(before)}px): ${JSON.stringify(atEnd.slice(0, 3))}`,
      ).toEqual([]);
    } finally {
      await contexto.close();
    }
  });
}
