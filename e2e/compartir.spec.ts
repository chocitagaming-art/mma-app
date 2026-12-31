import { expect, test } from "@playwright/test";

import { esperarHidratacion } from "./helpers";

// [crece-2] What a chat shows when somebody sends the link of a fight, an event or a
// fighter, and the «Compartir» button of those three pages. One project: the widths
// are set by hand.
const PAGES = ["/fights/14940", "/eventos/1104", "/fighters/6493"];

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "los anchos se ponen a mano: un proyecto basta");
});

for (const path of PAGES) {
  test(`${path}: su enlace lleva su propia imagen`, async ({ page, request }) => {
    await page.goto(path);
    const meta = (key: string) =>
      page.locator(`meta[property="${key}"], meta[name="${key}"]`).first().getAttribute("content");
    const url = new URL((await meta("og:image"))!);
    // the chat asks for this address as it is, so the domain counts too
    expect(url.origin).toBe("https://mmastatus.app");
    expect(url.pathname).toBe(`${path}/opengraph-image`);
    expect(await meta("og:title")).toBeTruthy();
    expect(await meta("twitter:card")).toBe("summary_large_image");

    const picture = await request.get(url.pathname + url.search);
    expect(picture.status()).toBe(200);
    expect(picture.headers()["content-type"]).toBe("image/jpeg");
    // without it, every chat would draw the card again
    expect(picture.headers()["cache-control"]).toContain("s-maxage=600");
    const weight = (await picture.body()).length;
    expect(weight).toBeGreaterThan(30_000);
    expect(weight, "WhatsApp tira las imágenes pesadas").toBeLessThan(300_000);
  });

  test(`${path}: «Compartir» cabe junto a «volver» y copia el enlace`, async ({ page }) => {
    await page.addInitScript(() => {
      const copied: string[] = [];
      Object.assign(window, { copied });
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (text: string) => void copied.push(text) },
      });
    });
    await page.goto(path);
    await esperarHidratacion(page);
    const button = page.locator(".volver .compartir");
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const back = (await page.locator(".volver .back").boundingBox())!;
      const share = (await button.boundingBox())!;
      expect(share.height).toBeGreaterThanOrEqual(44);
      expect(share.x, `a ${width} px se pisan`).toBeGreaterThanOrEqual(back.x + back.width);
      expect(share.x + share.width).toBeLessThanOrEqual(width);
    }
    await button.click();
    await expect(button).toHaveText("Copiado");
    const copied = await page.evaluate(() => (window as unknown as { copied: string[] }).copied);
    expect(copied.map((link) => new URL(link).pathname)).toEqual([path]);
  });
}

test("un combate que no existe no tiene imagen", async ({ request }) => {
  expect((await request.get("/fights/999999999/opengraph-image")).status()).toBe(404);
});
