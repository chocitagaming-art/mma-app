import { expect, test } from "@playwright/test";

// n-24 (13-dic-2026, the owner's option A): when the photo of a news story does
// not load, our logo in grey takes its box; it was an octagon. Every picture from
// outside is blocked here, so all the photos of the page fail. One project is
// enough: each test sets its own size.

test.beforeEach(async ({ page, baseURL }, info) => {
  test.skip(info.project.name !== "escritorio-dark", "un solo proyecto: cada test fija su tamaño");
  const own = new URL(baseURL!).hostname;
  await page.route(
    (url) => url.hostname !== own,
    (route) => route.abort(),
  );
});

for (const width of [360, 1280]) {
  for (const path of ["/tendencias?tipo=noticias", "/"]) {
    test(`${path} a ${width} px: sin fotos, el logo en gris cabe en su caja y el titular no lo tapa`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const lead = page.locator(".lead").first();
      // With very few news the page draws no lead at all (tendencias/page.tsx).
      test.skip((await lead.count()) === 0, "hoy no hay noticia destacada");
      // Visible first: the page streams, and until then the node is still moved to its place.
      await expect(lead).toBeVisible();
      await lead.scrollIntoViewIfNeeded();
      const logo = lead.locator(".news-nophoto__logo");
      await expect(logo).toBeVisible();
      await expect(lead.locator("img")).toHaveCount(0);

      const story = page.locator(":is(.card__m, .story__img)").first();
      await expect(story).toBeVisible();
      await story.scrollIntoViewIfNeeded();
      await expect(story.locator(".news-nophoto__logo")).toBeVisible();

      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll(".news-nophoto__logo")].map((el) => {
          const l = el.getBoundingClientRect();
          const b = el.closest(".news-nophoto")!.getBoundingClientRect();
          return { w: l.width, inside: l.left >= b.left && l.right <= b.right && l.top >= b.top && l.bottom <= b.bottom };
        }),
      );
      expect(boxes.length).toBeGreaterThan(1);
      for (const box of boxes) {
        expect(box.inside).toBe(true);
        expect(box.w).toBeGreaterThan(60);
      }

      const gap = await lead.evaluate((el) => {
        const plate = el.querySelector(".lead__cap .plate")!.getBoundingClientRect();
        return plate.top - el.querySelector(".news-nophoto__logo")!.getBoundingClientRect().bottom;
      });
      expect(gap, "la placa del titular pisa el logo").toBeGreaterThanOrEqual(0);
    });
  }
}
