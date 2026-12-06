import { expect, test } from "@playwright/test";

// Review of [fights] (6-dic-2026): on a long page the footer's band is folded
// while it is far (footer-show-lazy.tsx). Pressing End lands with the band
// folded INSIDE the screen; it unfolds and, without the island's scroll fix,
// pushed the end of the footer («Aviso legal») 528 px out of sight (1253x800:
// «Aviso legal» at top 1175 of an 800 px screen). After End, the end of the
// page must still be the end of the page.

test("End on a long page: the end of the footer stays in sight after the band unfolds", async ({ page }) => {
  await page.setViewportSize({ width: 1253, height: 800 });
  await page.goto("/clasificacion");
  // The observer has answered «far»: the band is folded.
  await expect(page.locator(".is-folded")).toHaveCount(1);
  await page.locator("body").press("End");
  // Unfolded (and not folded again).
  await expect(page.locator(".is-folded")).toHaveCount(0);
  await page.waitForTimeout(1000);
  const legal = page.getByRole("link", { name: "Aviso legal" }).last();
  await expect(legal).toBeInViewport();
  const atBottom = await page.evaluate(
    () => Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 2,
  );
  expect(atBottom).toBe(true);
});
