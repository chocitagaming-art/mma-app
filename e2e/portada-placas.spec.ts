import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// [n-30] The home hero's two name plates against final/v2/portada.html: on a
// desktop they were stuck to the screen's edge (0 px); in the mock-up they sit on
// the page's gutter (56 px at 1440), in line with the ticker's label above. Past
// 1640 px, the width of the mock-up's stage, they come in with it (196 at 1920).
//
// Measured with this week's fighters and, as the card changes every week, with
// the longest real names written by hand: never over a face nor the centre panel.

const GUTTER: Record<number, number> = { 390: 16, 768: 30.72, 920: 36.8, 1024: 40.96, 1280: 51.2, 1440: 56, 1920: 196 };
const LONG = [
  { name: "Zabit Magomedsharipov", nick: "«The Last Stylebender»", country: "Emiratos Árabes Unidos" },
  { name: "Abdul-Kareem Al-Selwady", nick: "«The Vanilla Gorilla»", country: "República Democrática del Congo" },
];

test.use({ serviceWorkers: "block" });
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada test fija su viewport: basta un proyecto");
});

async function measure(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      const r = el!.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const hero = document.querySelector('[data-face-off="home-hero"]')!;
    const corner = (side: string) => {
      const c = hero.querySelector(`[data-face-off-corner="${side}"]`)!;
      return { plate: box(c.querySelector(".l3")), photo: box(c.querySelector(".cara__ph")), name: box(c.querySelector(".l3__name")) };
    };
    return { width: document.documentElement.clientWidth, red: corner("red"), blue: corner("blue"), panel: box(hero.querySelector(".panel")) };
  });
}

for (const [w, gutter] of Object.entries(GUTTER)) {
  const width = Number(w);
  for (const long of [false, true]) {
    test(`las placas de los nombres, al margen de la página a ${width} px${long ? ", con nombres largos" : ""}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await esperarHidratacion(page);
      const hero = page.locator('[data-face-off="home-hero"]');
      test.skip((await hero.count()) === 0, "la portada no tiene cara a cara (sin próximo evento)");
      if (long) {
        await page.evaluate((fighters) => {
          document.querySelectorAll('[data-face-off="home-hero"] [data-face-off-corner]').forEach((c, i) => {
            c.querySelector('[data-testid="face-off-name"]')!.textContent = fighters[i].name;
            c.querySelector('[data-testid="face-off-nickname"]')!.textContent = fighters[i].nick;
            const country = c.querySelector(".l3__sub .pais__n");
            if (country) country.textContent = fighters[i].country;
          });
        }, LONG);
      }
      const m = await measure(page);
      expect(m.red.plate.left, "roja: distancia al borde izquierdo").toBeCloseTo(gutter, 0);
      expect(m.width - m.blue.plate.right, "azul: distancia al borde derecho").toBeCloseTo(gutter, 0);
      for (const [side, c] of [["roja", m.red], ["azul", m.blue]] as const) {
        // The face is in the top 45 % of the photo's box, in every framing.
        const chin = c.photo.top + (c.photo.bottom - c.photo.top) * 0.45;
        expect(c.plate.top, `${side}: la placa tapa la cara`).toBeGreaterThan(chin);
        const beside = c.plate.right <= m.panel.left || c.plate.left >= m.panel.right;
        const above = c.plate.bottom <= m.panel.top;
        expect(beside || above, `${side}: la placa pisa el panel del centro`).toBe(true);
        expect(c.name.left, `${side}: el nombre se sale por la izquierda`).toBeGreaterThanOrEqual(0);
        expect(c.name.right, `${side}: el nombre se sale por la derecha`).toBeLessThanOrEqual(m.width);
      }
      await expectNoHorizontalOverflow(page, `/ a ${width}`);
    });
  }
}
