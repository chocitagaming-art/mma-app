import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// h-13 (2-dic-2026, option 3 of maqueta-h7/variantes/h13-sin-velada.js): /en-vivo with no event.
//   · The next main event's corners at the home hero's size: 700 px tall from 901 px (the
//     stage's height, never above 700), 320 at 601-900, and the phone as before (300 at
//     481-600, 240 up to 480).
//   · «Así acabó la última» shows the last main event's winner full-body like the home's
//     «Resultados» (figure.rh__win between the headline and the box from 901 px) and, unlike the
//     home, also on a phone and a tablet (a small row above the box).
// Canned data (cookie en_vivo_fixture=sin, server with EN_VIVO_FIXTURE=1): it FAILS, it does not
// skip, on a server without it. The 1100's main event has a winner; without the base his figure
// falls back to his headshot, which still gives the figure its box.

const PROJECTS = new Set(["escritorio-light", "movil-light"]);

test.beforeEach(({}, testInfo) => {
  test.skip(!PROJECTS.has(testInfo.project.name), "directo-sin-velada: escritorio-light and movil-light are enough");
});

async function openIdle(page: Page, context: BrowserContext, baseURL: string | undefined): Promise<void> {
  const host = new URL(baseURL ?? "http://localhost:3217").hostname;
  await context.addCookies([{ name: "en_vivo_fixture", value: "sin", domain: host, path: "/" }]);
  await page.goto("/en-vivo");
  await expect(
    page.locator('[data-en-vivo-fixture="sin"]'),
    "el servidor no está en modo de datos fijos (EN_VIVO_FIXTURE=1): esta prueba no mediría nada",
  ).toHaveCount(1, { timeout: 90_000 });
}

/** The two corners' photo boxes of the idle face-off. */
async function cornerHeights(page: Page): Promise<number[]> {
  return page
    .locator('.dir .idle > .cara[data-face-off="event"] .cara__c .cara__ph')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
}

const CORNERS: Array<{ width: number; height: number; photo: number }> = [
  { width: 390, height: 844, photo: 240 },
  { width: 540, height: 900, photo: 300 },
  { width: 768, height: 1024, photo: 320 },
  // A short screen: the stage is clamp(600, 100svh − --cabecera-h (158), 860) = 610, under 700.
  { width: 1024, height: 768, photo: 610 },
  { width: 1440, height: 900, photo: 700 },
  { width: 1920, height: 1080, photo: 700 },
];

test("h-13: los luchadores de la próxima velada, al tamaño de la portada", async ({ page, context, baseURL }) => {
  await openIdle(page, context, baseURL);
  for (const { width, height, photo } of CORNERS) {
    await page.setViewportSize({ width, height });
    const heights = await cornerHeights(page);
    expect(heights, `${width} px: las dos esquinas`).toHaveLength(2);
    for (const h of heights) expect(h, `${width}×${height}: alto de la foto`).toBe(photo);
    await expectNoHorizontalOverflow(page, `/en-vivo sin velada a ${width} px`);
  }
});

test("h-13: en el ordenador, titular y luchadores en la misma pantalla (como la portada)", async ({
  page,
  context,
  baseURL,
}) => {
  await openIdle(page, context, baseURL);
  await page.setViewportSize({ width: 1440, height: 900 });
  const m = await page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
    return {
      h1: box(".dir .idle__h"),
      red: box('.dir .idle .cara__c--r'),
      blue: box('.dir .idle .cara__c--b'),
      mid: box(".dir .idle .cara__mid"),
    };
  });
  expect(m.h1 && m.red && m.blue && m.mid, "falta una pieza del escenario").toBeTruthy();
  // The h1 sits between the corners (the middle column), not above them.
  expect(m.h1!.left).toBeGreaterThanOrEqual(m.red!.right - 1);
  expect(m.h1!.right).toBeLessThanOrEqual(m.blue!.left + 1);
  expect(m.red!.top).toBeLessThanOrEqual(m.h1!.top + 1);
});

test("h-13: «Así acabó la última» enseña al ganador también en el móvil y la tableta", async ({
  page,
  context,
  baseURL,
}) => {
  await openIdle(page, context, baseURL);
  const fig = page.locator(".dir .idle__recap figure.rh__win");
  await expect(fig, "falta la figura del ganador").toHaveCount(1);
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await fig.scrollIntoViewIfNeeded();
    const m = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? null;
      return {
        fig: box(".dir .idle__recap .rh__win"),
        ph: box(".dir .idle__recap .rh__win .rh__ph"),
        cap: box(".dir .idle__recap .rh__win figcaption"),
        titular: box(".dir .idle__recap .res-top .titular"),
        caja: box(".dir .idle__recap .res-top .acierto"),
        // the headshot fallback (no body photo, as with the canned data): its square must fit
        // the box, not be cut by its overflow
        face: box('.dir .idle__recap .rh__win .rh__ph[data-photo-kind="headshot"] [data-testid="face-off-photo"] > div'),
      };
    });
    if (m.face && m.ph) {
      expect(m.face.left, `${width} px: el headshot del ganador se sale por la izquierda`).toBeGreaterThanOrEqual(m.ph.left - 1);
      expect(m.face.right, `${width} px: el headshot del ganador se sale por la derecha`).toBeLessThanOrEqual(m.ph.right + 1);
      expect(m.face.bottom, `${width} px: el headshot del ganador se sale por abajo`).toBeLessThanOrEqual(m.ph.bottom + 1);
    }
    expect(m.fig && m.ph && m.cap, `${width} px: la figura no tiene caja`).toBeTruthy();
    expect(m.ph!.height, `${width} px: alto de la foto del ganador`).toBeGreaterThanOrEqual(width <= 900 ? 150 : 300);
    await expect(fig.locator("figcaption")).toContainText("Gana");
    if (width > 900 && m.titular && m.caja) {
      // From 901 px: headline, winner, box, left to right (the home's .res-top--win).
      expect(m.fig!.left).toBeGreaterThanOrEqual(m.titular.left);
      expect(m.caja.left).toBeGreaterThanOrEqual(m.fig!.right - 1);
    } else if (m.caja) {
      // Up to 900 px: the winner's row above the box.
      expect(m.fig!.bottom).toBeLessThanOrEqual(m.caja.top + 1);
    }
    await expectNoHorizontalOverflow(page, `/en-vivo «Así acabó la última» a ${width} px`);
  }
});
