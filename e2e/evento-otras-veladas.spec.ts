import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow } from "./helpers";

// [n-30] /eventos/[id] against its mock-ups (final/v2/evento-proximo.html and
// evento-pasado.html):
//   1. the main event of an upcoming card, from the waist up and large, with both
//      fighters in the same framing and the plates below the face;
//   2. «Otras veladas» at the end: the event before and the one after in the
//      /eventos list, never one that the list does not show.

test.use({ serviceWorkers: "block" });
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "cada test fija su viewport: basta un proyecto");
});

/** The ids of a tab of /eventos, in its order. */
async function listed(page: Page, query: string): Promise<string[]> {
  await page.goto(`/eventos?${query}`);
  await esperarHidratacion(page);
  const hrefs = await page
    .locator('main a[href^="/eventos/"]')
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")!).filter((h) => /^\/eventos\/\d+$/.test(h)));
  return [...new Set(hrefs)];
}

async function neighbours(page: Page, url: string) {
  const res = await page.goto(url);
  expect(res?.status(), url).toBe(200);
  await esperarHidratacion(page);
  const href = async (sel: string) => {
    const a = page.locator(`section[aria-label="Otras veladas"] a.${sel}`);
    return (await a.count()) ? a.getAttribute("href") : null;
  };
  return { prev: await href("nx-l"), next: await href("nx-r") };
}

// ── 1 · the main event ──

const WIDTHS = [390, 768, 1024, 1440];

for (const width of WIDTHS) {
  test(`el estelar del próximo evento, de medio cuerpo y con el mismo encuadre a ${width} px`, async ({ page }) => {
    const upcoming = await listed(page, "view=proximos");
    test.skip(upcoming.length === 0, "no hay próximos eventos");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(upcoming[0]);
    await esperarHidratacion(page);
    const face = page.locator('[data-face-off="event"]');
    test.skip((await face.count()) === 0, "el próximo evento aún no tiene estelar");
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLImageElement>('[data-face-off="event"] img[data-testid="face-off-photo"]')].every((i) => i.complete),
    );
    const m = await face.evaluate((section) => {
      const of = (side: string) => {
        const c = section.querySelector(`[data-face-off-corner="${side}"]`)!;
        const ph = c.querySelector<HTMLElement>(".cara__ph")!;
        const img = c.querySelector('[data-testid="face-off-photo"]')!.getBoundingClientRect();
        const box = ph.getBoundingClientRect();
        const plate = c.querySelector(".l3")!.getBoundingClientRect();
        return {
          kind: ph.dataset.photoKind,
          top: img.top,
          width: Math.min(img.right, box.right) - Math.max(img.left, box.left),
          boxTop: box.top,
          boxBottom: box.bottom,
          plateTop: plate.top,
        };
      };
      // The cage's lit rail: 18-26 % of the photo, which covers its layer.
      const layer = section.querySelector(".cara__fondo")!;
      const l = layer.getBoundingClientRect();
      const scale = Math.max(l.width / 1918, l.height / 820);
      const railBottom = l.top + (l.height - 820 * scale) * 0.42 + 820 * scale * 0.26;
      return { red: of("red"), blue: of("blue"), railBottom, sectionTop: section.getBoundingClientRect().top };
    });
    expect(m.red.kind, "los dos luchadores con el mismo tipo de foto").toBe(m.blue.kind);
    expect(m.red.kind, "de medio cuerpo, no de pie").toBe("bio");
    expect(Math.abs(m.red.top - m.blue.top), "las dos cabezas a la misma altura").toBeLessThanOrEqual(1);
    for (const c of [m.red, m.blue]) {
      // Large: the standing figure was 154 px wide at 1440 and 68 at 390.
      expect(c.width, "ancho de la foto").toBeGreaterThanOrEqual(width >= 901 ? 220 : 150);
      const h = c.boxBottom - c.boxTop;
      expect(c.plateTop, "la placa tapa la cara").toBeGreaterThan(c.boxTop + h * 0.45);
      expect(c.plateTop, "la placa va sobre la parte baja de la foto").toBeLessThan(c.boxBottom);
    }
    expect(m.railBottom, "la barra de la jaula, fuera de la banda").toBeLessThanOrEqual(m.sectionTop);
    await expectNoHorizontalOverflow(page, `${upcoming[0]} a ${width}`);
  });
}

// ── 2 · «Otras veladas» ──

test("«Otras veladas» lleva a la anterior y a la siguiente de la lista de /eventos", async ({ page }) => {
  test.setTimeout(180_000);
  const past = await listed(page, "view=pasados"); // newest first
  const upcoming = await listed(page, "view=proximos"); // oldest first
  const chain = [...past.slice(0, 4).reverse(), ...upcoming];
  expect(chain.length).toBeGreaterThan(4);
  for (let i = 1; i < chain.length; i++) {
    const next = chain[i + 1] ?? null; // the last announced one has no next
    expect(await neighbours(page, chain[i]), chain[i]).toEqual({ prev: chain[i - 1], next });
  }
});

test("«Otras veladas» con dos veladas el mismo día: no se salta ninguna (19-nov-2016)", async ({ page }) => {
  const year = await listed(page, "view=pasados&anio=2016"); // newest first
  const i = year.indexOf("/eventos/684");
  expect(year.slice(i - 1, i + 3)).toHaveLength(4);
  const [after, second, first, before] = year.slice(i - 1, i + 3);
  expect(first).toBe("/eventos/683");
  expect(await neighbours(page, second)).toEqual({ prev: first, next: after });
  expect(await neighbours(page, first)).toEqual({ prev: before, next: second });
});

for (const width of [320, 390, 768, 1440]) {
  test(`«Otras veladas» a ${width} px: las cajas dentro de la página y una sola ocupa la fila`, async ({ page }) => {
    const upcoming = await listed(page, "view=proximos");
    const last = upcoming.at(-1);
    test.skip(!last, "no hay próximos eventos");
    await page.setViewportSize({ width, height: 900 });
    for (const url of ["/eventos/1100", last!]) {
      await page.goto(url);
      await esperarHidratacion(page);
      const nav = page.locator('section[aria-label="Otras veladas"] nav');
      const m = await nav.evaluate((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          left: r.left + parseFloat(cs.paddingLeft),
          right: r.right - parseFloat(cs.paddingRight),
          boxes: [...el.querySelectorAll("a")].map((a) => {
            const b = a.getBoundingClientRect();
            return { left: b.left, right: b.right, top: b.top, height: b.height, over: a.scrollWidth - a.clientWidth };
          }),
        };
      });
      expect(m.boxes).toHaveLength(url === last ? 1 : 2);
      expect(Math.min(...m.boxes.map((b) => b.left))).toBeCloseTo(m.left, 0);
      expect(Math.max(...m.boxes.map((b) => b.right))).toBeCloseTo(m.right, 0);
      for (const b of m.boxes) {
        expect(b.height).toBeGreaterThanOrEqual(96);
        expect(b.over, "texto fuera de su caja").toBeLessThanOrEqual(0);
      }
      if (m.boxes.length === 2 && width > 900) expect(m.boxes[0].top).toBeCloseTo(m.boxes[1].top, 0);
      await expect(nav).not.toContainText("TBD");
      await expectNoHorizontalOverflow(page, `${url} a ${width}`);
    }
  });
}
