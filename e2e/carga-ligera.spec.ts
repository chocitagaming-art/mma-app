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

// 1b · The home's UFC TV frame (portada-vids, 1-dic) painted the same cage photo under
// a 90 % veil: a CSS background is fetched as soon as its box is laid out, so every
// visit paid 121 KB for a texture seen at 10 %. Now the frame is plain black under
// 901 px (the photo only from there up), and on a phone the home asks for the photo
// only when the footer comes near. The TV must be there, or this proves nothing
// (the e2e server runs with UFC_TV_FIXTURE=loop).
test("/ en el móvil no pide la foto de la jaula hasta acercarse al pie (la tele de UFC TV tampoco)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  const fotos: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes(FOTO)) fotos.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator("[data-ufc-tv]")).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  expect(fotos, "la portada pidió la foto de la jaula sin acercarse al pie").toEqual([]);
});

// 2 · The avatar watermark (body::after, /brand/hero-watermark.webp, 210 KB, fetched
// at HIGH priority because it is fixed in the viewport). The home switches it off
// (owner, 17-oct), and on the fighter page and /clasificacion the bands cover it on
// every pixel (switching it off changed 0 pixels: 390 and 1440 px, both themes, five
// scroll positions, 30-nov). It was still fetched, competing with the LCP photo:
// each page's skeleton (loading.tsx) streams in first, and when the stylesheet
// arrives late the first style pass sees only the skeleton, so
// «body:has(.no-watermark)» does not match yet. Lighthouse caught it in 3 of 5
// runs of the home (LCP 7.4 s instead of 5.7 s); the fighter page fetched it on
// EVERY load. Holding the CSS back 200 ms reproduces it every time (6/6 before
// the fix). It measured «the watermark is fetched»; now it measures that it is not.
const MARCA = "/brand/hero-watermark.webp";

for (const ruta of ["/", "/fighters/6493", "/clasificacion"]) {
  test(`${ruta} no descarga la marca de agua, ni con la hoja de estilos tarde`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/*.css", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      await route.continue();
    });
    const pedidas: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes(MARCA)) pedidas.push(request.url());
    });
    await page.goto(ruta);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => getComputedStyle(document.body, "::after").display)).toBe("none");
    expect(pedidas, `${ruta} pidió la marca de agua`).toEqual([]);
  });
}
