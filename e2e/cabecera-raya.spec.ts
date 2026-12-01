import { expect, test } from "@playwright/test";

// The header's sliding line (.c1__ink, site-header.tsx) under the menu. Found by
// the megatest of 1-dic-2026: cara-a-cara.spec «enfrentamiento» failed 5 of 30
// runs with «scrollWidth 1165 > 1024». Going from 768 (the line is hidden under
// 980 px) back to 1024, the line reappeared at its OLD place and slid (.42 s)
// to the new one, past the right edge of the screen on the way. On a resize it
// must land at once: no frame may stick out of the screen.
test("la raya del menú no se sale de la pantalla al cambiar de ancho", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "one project is enough: it resizes by itself");
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/enfrentamiento");
  await expect(page.locator(".c1__ink")).toHaveCount(1);
  const worst: number[] = [];
  for (let round = 0; round < 4; round++) {
    for (const width of [1440, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      // Every frame for 600 ms (longer than the .42 s slide).
      const over = await page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const ink = document.querySelector<HTMLElement>(".c1__ink")!;
            let max = 0;
            const t0 = performance.now();
            const step = () => {
              const r = ink.getBoundingClientRect();
              if (r.width > 0) max = Math.max(max, r.right - innerWidth);
              if (performance.now() - t0 < 600) requestAnimationFrame(step);
              else resolve(max);
            };
            requestAnimationFrame(step);
          }),
      );
      worst.push(Math.round(over));
    }
  }
  expect(Math.max(...worst), `px past the right edge, per resize: ${worst.join(", ")}`).toBeLessThanOrEqual(0);
});

// The guarantee that does not depend on timing: the line lives in a box that
// clips it and never reaches past the screen.
test("la raya del menú va en una caja que la recorta y no pasa del borde", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "one project is enough: it resizes by itself");
  await page.route("**/api/live/now", (route) => route.fulfill({ status: 200, json: { phase: "none" } }));
  await page.goto("/enfrentamiento");
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const box = await page.evaluate(() => {
      const ink = document.querySelector<HTMLElement>(".c1__ink")!;
      const clip = ink.parentElement!;
      const r = clip.getBoundingClientRect();
      return { overflow: getComputedStyle(clip).overflowX, right: r.right, inner: innerWidth, isBox: clip.classList.contains("c1__inkbox") };
    });
    expect(box.isBox, "the line is not inside its clipping box").toBe(true);
    expect(["hidden", "clip"], `the box does not clip at ${width}`).toContain(box.overflow);
    expect(box.right, `the box reaches past the screen at ${width}`).toBeLessThanOrEqual(box.inner + 1);
  }
});
