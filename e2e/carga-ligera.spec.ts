import { expect, test } from "@playwright/test";

// ── carga-ligera: what a page does not show, it does not download (Lighthouse, 30-nov) ──
//
// 1 · pie perezoso: the footer's band costs nothing until the visitor gets near.
//
// The footer («Volvemos…» over the cage seen from the front) is on every page and
// most visits never reach it. Lighthouse (30-nov) caught two leaks:
//   · its photo (/hero/jaula-frente.v2.webp, 119 KB) was requested on EVERY load:
//     «.is-far .jaula__luz» lost against «.jaula--frente .jaula__luz» (same
//     specificity, later in retransmision.css), so the lazy loading never worked;
//   · its code (FooterShow) travelled in the root layout's JavaScript.
// Now both wait until the footer is 800 px away, and then it reads as before.
// It measured «no request for the photo before scrolling»; the old CSS fails it.

const FOTO = "/hero/jaula-frente.v2.webp";

test("la foto y el texto del pie llegan al acercarse, no al cargar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // No card announced: the footer then says «Volvemos pronto».
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  const fotos: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(FOTO)) fotos.push(request.url());
  });

  await page.goto("/clasificacion");
  await page.waitForLoadState("networkidle");
  expect(fotos, "la foto del pie se pidió sin acercarse").toEqual([]);
  await expect(page.locator("footer .p3__sub")).toHaveCount(0);
  // The band is already there (server-rendered), with its empty headline.
  await expect(page.locator("footer .p3__show .p3__t")).toHaveText("");

  await page.locator("footer").scrollIntoViewIfNeeded();
  await expect(page.locator("footer .p3__show .p3__t")).toHaveText("Volvemos pronto");
  await expect(page.locator("footer .p3__sub")).toContainText("Aún no hay velada anunciada");
  await expect.poll(() => fotos.length).toBeGreaterThan(0);
});
