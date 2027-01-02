import { expect, test } from "@playwright/test";

import { aislarDeTerceros, esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// ── /eventos/[id] pasado: «La velada, contada» ──
// crece-3, maqueta B (la que eligió el dueño el 2-ene-2027): entre la cabecera y
// la cartelera, una caja por historia con la cara de su dueño. Lo que dice cada
// una lo vigila src/lib/event-recap.test.ts; aquí, que se ve bien.
// El mismo día pidió la caja más baja y la franja entera, de arriba abajo.
// /eventos/1097 (UFC 335) tiene cuatro historias y sus datos ya son oficiales.

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada test fija su ancho: basta un proyecto");
  await aislarDeTerceros(page, baseURL);
});

for (const [width, columns] of [
  [320, 1],
  [390, 1],
  [768, 2],
  [1024, 2],
  [1280, 4],
  [1440, 4],
] as const) {
  test(`${width} px: cuatro historias en ${columns} columna(s), sin pisar la cara ni salirse`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/eventos/1097");
    await esperarHidratacion(page);
    const recap = page.locator("[data-resumen]");
    await expect(recap.getByRole("heading", { level: 2, name: "La velada, contada" })).toBeVisible();
    const boxes = recap.locator("[data-historia]");
    await expect(boxes).toHaveCount(4);
    await expect(recap).toContainText("Angela Hill conectó 97 golpes significativos y Shanelle Dyer, 121.");

    const seen = await boxes.evaluateAll((items) =>
      items.map((box) => {
        const range = document.createRange();
        const face = box.querySelector(".afiche")!.getBoundingClientRect();
        const frame = box.getBoundingClientRect();
        const photo = box.querySelector(".afiche img")!.getBoundingClientRect();
        // the letters themselves, line by line: a box stretches, its text does not
        const lines = [...box.querySelectorAll("h3, p")].flatMap((el) => {
          range.selectNodeContents(el);
          return [...range.getClientRects()];
        });
        return {
          left: Math.round(frame.left),
          face: face.width > 60 && face.height > 60,
          // the field runs the whole height of the box, and no head is cut at its top
          whole: face.height >= frame.height - 3 && getComputedStyle(box.querySelector(".afiche")!, "::before").top === "0px",
          head: photo.height > 60 && photo.top >= frame.top,
          low: frame.height <= 250,
          onFace: lines.some((r) => r.right > face.left + 1 && r.left < face.right && r.bottom > face.top + 1 && r.top < face.bottom),
          outside: lines.some((r) => r.right > frame.right + 1 || r.bottom > frame.bottom + 1),
        };
      }),
    );
    expect(new Set(seen.map((b) => b.left)).size).toBe(columns);
    for (const box of seen) expect(box).toMatchObject({ face: true, whole: true, head: true, low: true, onFace: false, outside: false });
    await expectNoHorizontalOverflow(page, `/eventos/1097 a ${width}`);

    // Over the card, as in the mock-up.
    const [recapTop, cardTop] = await Promise.all([
      recap.evaluate((el) => el.getBoundingClientRect().top),
      page.locator("#card-t").evaluate((el) => el.getBoundingClientRect().top),
    ]);
    expect(recapTop).toBeLessThan(cardTop);
  });
}

test("una velada de dos combates no lleva resumen, y la página sale entera", async ({ page }) => {
  await page.goto("/eventos/1094");
  await esperarHidratacion(page);
  await expect(page.locator("#card-t")).toBeVisible();
  await expect(page.locator("[data-resumen]")).toHaveCount(0);
});

test("la próxima velada tampoco", async ({ page }) => {
  await page.goto("/eventos");
  const next = page.locator('a[href^="/eventos/"]').first();
  await page.goto((await next.getAttribute("href")) as string);
  await esperarHidratacion(page);
  // «Cartelera», not «Cartelera con resultados»: it is really one to come.
  await expect(page.locator("#card-t")).toHaveText("Cartelera");
  await expect(page.locator("[data-resumen]")).toHaveCount(0);
});
