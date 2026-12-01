import { expect, test, type Page } from "@playwright/test";

// Remodelación s22 (28-nov): the cage photo of the «jaula» bands is 1672 px wide
// (1024 the phone one). With `background-size: cover` on a TALL band (the pound
// for pound list of /clasificacion is >2000 px) the browser blew it up more than
// twice and the owner saw the mesh and the pad turn into pixels. The rule now:
// the photo layer is never taller than the photo's own proportion at the band's
// width, so `cover` never has to enlarge it beyond fitting the width; below it,
// the band is the plain dark background.

type Layer = { band: number; width: number; height: number; ratio: number };

async function photoLayers(page: Page): Promise<Layer[]> {
  return page.evaluate(async () => {
    const out: Layer[] = [];
    const sizeOf = (url: string) =>
      new Promise<number>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img.naturalHeight / img.naturalWidth);
        img.onerror = () => resolve(0);
        img.src = url;
      });
    const bands = Array.from(document.querySelectorAll<HTMLElement>(".jaula"));
    for (const band of bands) {
      for (const el of [band.querySelector<HTMLElement>(".jaula__luz")]) {
        if (!el) continue;
        const bg = getComputedStyle(el).backgroundImage;
        const url = /url\("?(.*?)"?\)/.exec(bg)?.[1];
        if (!url) continue;
        const r = el.getBoundingClientRect();
        out.push({ band: band.getBoundingClientRect().height, width: r.width, height: r.height, ratio: await sizeOf(url) });
      }
    }
    return out;
  });
}

for (const width of [390, 1024, 1440]) {
  test(`a ${width} px, la foto de la jaula nunca se amplía más que a lo ancho en una banda alta`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/clasificacion");
    // In production the page streams in behind its loading.tsx: measure the
    // real bands, not the skeleton's (seen against production on 1-dic-2026).
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 });
    const layers = await photoLayers(page);
    expect(layers.length).toBeGreaterThan(0);
    const tall = layers.filter((l) => l.ratio > 0 && l.band > l.width * l.ratio + 50);
    // /clasificacion has at least one band taller than the photo (the P4P list).
    expect(tall.length).toBeGreaterThan(0);
    for (const l of layers) {
      expect(l.ratio).toBeGreaterThan(0);
      // the photo layer is at most as tall as the photo is at that width (+1 px rounding)
      expect(l.height).toBeLessThanOrEqual(Math.ceil(l.width * l.ratio) + 1);
    }
  });
}

test("en una banda baja (la cabecera) la foto sigue cubriendo la banda entera", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/clasificacion");
  const layers = await photoLayers(page);
  const short = layers.filter((l) => l.band <= l.width * l.ratio);
  expect(short.length).toBeGreaterThan(0);
  for (const l of short) expect(Math.abs(l.height - l.band)).toBeLessThanOrEqual(1);
});
