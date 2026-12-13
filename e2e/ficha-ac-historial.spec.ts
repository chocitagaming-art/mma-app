import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» · T7 · Historial (Op-AC-foco-y-esquinas, section 7). The band of
// the history opens with ONE protagonist figure on a flat plate with its rule:
// gold when it counts title fights (Oliveira: «4 de sus últimas 10 peleas
// fueron por el título»), red when it counts wins. The marks go in the
// colours of the duels, ONLY inside #historial: V red filled with a white letter,
// D blue hollow. The header's squares stay grey and
// the event page keeps its own marks. Read-only against the real database.

const OLIVEIRA = "/fighters/6493";
// Khabib Nurmagomedov: retired, so his last ten fights never change (Oliveira's
// «4» became a «3» the night he fought Lopes, 12-dic).
const KHABIB = "/fighters/7582";
// Lucas Camacho: only fights outside the UFC (ESPN). Their regional belts are
// not «el título», so his band counts wins, in red.
const DEBUTANT = "/fighters/263";

const TALLY_FILL = "rgb(210, 10, 10)";
const BLUE_HOT = "rgb(90, 166, 245)";
const GOLD = "rgb(244, 183, 64)";
const TALLY_HOT = "rgb(255, 79, 86)";
const WHITE = "rgb(255, 255, 255)";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "color y estructura: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  // Visible, not just attached: the streamed HTML waits in a hidden <div>, where everything measures 0.
  await expect(page.locator("#historial")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const style = (loc: Locator) =>
  loc.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, color: cs.color, shadow: cs.boxShadow, border: cs.borderLeftColor };
  });

test("Khabib: la banda foco del historial, «4» en oro y sobre la placa con su filete de oro", async ({ page }) => {
  await open(page, KHABIB);
  const band = page.locator("#historial .foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveClass(/foco-cifra--belt/);
  const figure = band.locator(".titular > b.num-foco");
  await expect(figure).toHaveText("4");
  // the figure is the «Título» plates of the ten rows in sight, no other count
  await expect(page.locator("#historial > .wrap > .hist > li.hr .plate--gold")).toHaveCount(4);
  await expect(band.locator(".titular")).toContainText(/de sus últimas 10 peleas fueron por el título/i);
  expect((await style(figure)).color).toBe(GOLD);
  expect((await style(band)).border, "el filete de la izquierda, en oro").toBe(GOLD);
  // one band, one figure: the old small headline is gone
  await expect(page.locator("#historial .titular")).toHaveCount(1);
});

test("Oliveira: las diez marcas, V roja llena con la letra blanca y D azul hueca", async ({ page }) => {
  await open(page, OLIVEIRA);
  const squares = page.locator("#historial ol.racha > li > .res");
  await expect(squares).toHaveCount(10);
  const wins = page.locator("#historial .res--v");
  const losses = page.locator("#historial .res--d");
  expect(await wins.count()).toBeGreaterThan(0);
  expect(await losses.count()).toBeGreaterThan(0);
  for (const v of await wins.all()) {
    const s = await style(v);
    expect(s.bg).toBe(TALLY_FILL);
    expect(s.color, "la V en blanco (contraste ≥ 4,5:1 sobre el rojo)").toBe(WHITE);
  }
  for (const d of await losses.all()) {
    const s = await style(d);
    expect(s.bg).toBe("rgba(0, 0, 0, 0)");
    expect(s.color).toBe(BLUE_HOT);
    expect(s.shadow).toContain(BLUE_HOT);
  }
  // the rival who won goes in blue in his row
  const lossName = page.locator("#historial li.hr--loss .hr__who > b").first();
  expect((await style(lossName)).color).toBe(BLUE_HOT);
  // the legend says it in words, not by colour alone
  const legend = page.locator("#historial .fs-legend");
  await expect(legend).toHaveText(/^V\s*Victoria\s*D\s*Derrota\s*La más reciente a la izquierda$/);
});

test("Oliveira: la cabecera sigue con sus cuadros en gris y las filas siguen enteras", async ({ page }) => {
  await open(page, OLIVEIRA);
  const headWin = page.locator(".fh .racha .res--v").first();
  await expect(headWin).toBeAttached();
  expect((await style(headWin)).bg, "los cuadros de la cabecera no se recolorean").not.toBe(TALLY_FILL);
  // crítica C: the ten in sight are direct children of .wrap > .hist; every
  // row, the folded ones too, keeps its promotion badge and its video link
  await expect(page.locator("#historial > .wrap > .hist li.hr")).toHaveCount(10);
  const rows = page.locator("#historial li.hr");
  expect(await rows.count()).toBeGreaterThan(10);
  await expect(page.locator("#historial li.hr span.org")).toHaveCount(await rows.count());
  await expect(page.locator("#historial li.hr a.hr__video")).toHaveCount(await rows.count());
});

test("un luchador sin peleas por el título: la banda cuenta sus victorias, en rojo", async ({ page }) => {
  await open(page, DEBUTANT);
  const band = page.locator("#historial .foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveClass(/foco-cifra--key/);
  await expect(band.locator(".titular")).toContainText(/victorias? en sus últimas \d+ peleas/);
  const figure = band.locator(".titular > b.num-foco");
  await expect(figure).toHaveText(/^\d+$/);
  expect((await style(figure)).color).toBe(TALLY_HOT);
  await expectNoHorizontalOverflow(page, `${DEBUTANT}`);
});

test("la cartelera del evento no cambia: su V sigue con su color de siempre", async ({ page }) => {
  await open(page, OLIVEIRA);
  const href = await page.locator('#historial li.hr[data-origin="ufc"] .hr__ev a[href^="/eventos/"]').first().getAttribute("href");
  expect(href).toBeTruthy();
  const response = await page.goto(href!);
  expect(response?.status()).toBe(200);
  const v = page.locator("main .res--v").first();
  await expect(v).toBeAttached();
  expect((await style(v)).bg, "fuera de la ficha la V no es roja").not.toBe(TALLY_FILL);
});

test("Sundell: una pelea sin resultado conocido lleva «—», y titular, cuadros y filas cuadran", async ({ page }) => {
  await open(page, "/fighters/9160");
  const historial = page.locator("#historial");
  const unknown = await historial.locator('li.hr > .res[aria-label="Resultado desconocido"]').count();
  expect(unknown, "si la base ya tiene sus resultados, buscar otro caso").toBeGreaterThan(0);
  const known = (await historial.locator("li.hr").count()) - unknown;
  await expect(historial.locator("ol.racha > li")).toHaveCount(known);
  await expect(historial.locator(".titular")).toContainText(/con resultado conocido/i);
});

test("Oliveira: las filas de la maqueta: 71 px en escritorio, dos líneas en el móvil y todo al ras de la raya", async ({
  page,
}) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, OLIVEIRA);
    const list = await page.locator("#historial > .wrap > .hist").evaluate((ol) => {
      const box = ol.getBoundingClientRect();
      return Array.from(ol.querySelectorAll("li.hr"), (li) => {
        const mark = li.querySelector(".res")!.getBoundingClientRect();
        const info = li.querySelector(".hr__info")!.getBoundingClientRect();
        const acts = li.querySelector(".hr__acts")!.getBoundingClientRect();
        return {
          height: li.getBoundingClientRect().height,
          left: mark.left - box.left,
          right: box.right - acts.right,
          mark: mark.width,
          sameLine: acts.top < info.bottom && info.top < acts.bottom,
          button: li.querySelector(".hr__video")!.getBoundingClientRect().height,
        };
      });
    });
    for (const row of list) {
      expect(row.mark).toBe(30);
      expect(Math.abs(row.left), "la marca empieza donde la raya").toBeLessThan(1);
      expect(Math.abs(row.right), "los botones acaban donde la raya").toBeLessThan(1);
      expect(row.sameLine, "los botones van a la derecha del método, no debajo").toBe(true);
      expect(row.height).toBeLessThan(width === 1440 ? 76 : 150);
      expect(row.button).toBeGreaterThanOrEqual(width === 1440 ? 32 : 44);
    }
  }
});

// The shared band (ficha-foco.css): the words under the figure on a phone, whatever the figure's width
// («3» kept them beside it and «#3» under it), and beside it from a tablet up.
test("Oliveira: en todas las bandas, la frase debajo de la cifra a 390 y al lado a 768 y 1440", async ({ page }) => {
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, OLIVEIRA);
    const bands = await page.locator('.foco-cifra:not(.foco-cifra--bare):not(.fh *)').evaluateAll((els) =>
      els.map((el) => {
        const figure = el.querySelector(".num-foco")!.getBoundingClientRect();
        const words = el.querySelector(".foco-cifra__txt")!.getBoundingClientRect();
        return words.top >= figure.bottom - 6 ? "debajo" : "al lado";
      }),
    );
    expect(bands.length, "rendimiento, silueta, ranking e historial").toBe(4);
    expect(new Set(bands), `a ${width} px`).toEqual(new Set([width === 390 ? "debajo" : "al lado"]));
  }
});

test("Oliveira: sin desbordes a 390 y 1440, y los enlaces del historial ≥ 32 px a 768", async ({ page }) => {
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, OLIVEIRA);
    await expectNoHorizontalOverflow(page, `${OLIVEIRA} a ${width} px`);
    if (width === 768) {
      const small = await page.locator("main #historial a, main #historial summary").evaluateAll((els) =>
        els
          .map((el) => {
            const r = (el as HTMLElement).getBoundingClientRect();
            return { text: (el.textContent ?? "").trim().slice(0, 40), w: r.width, h: r.height };
          })
          .filter((b) => b.w > 0 && b.h > 0 && (b.w < 32 || b.h < 32)),
      );
      expect(small, "enlaces del historial de menos de 32 px a 768").toEqual([]);
    }
  }
});
