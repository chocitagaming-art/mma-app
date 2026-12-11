import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» (T1, Op-AC-foco-y-esquinas §1): the header's streak opens with
// the «banda foco»: a flat plate (--air-plate, D5) with a 5 px rule on the
// left in the tone's colour and ONE protagonist figure. It stays the page's
// one .num-xl (D1), 120 px at 1440. The squares under it stay grey. D2: a
// losing streak keeps today's red. With no active streak, a band with no figure.
//
// Fighters read-only from the database on 11-dic-2026. Their streaks can move
// with their next fight, so the figure is checked against the band's own
// aria-label, not against a fixed number:
//   · 6493 Charles Oliveira: «2 victorias seguidas» (he fights on 12-dic);
//   · 260 Cynthia Calvillo: five UFC losses in a row;
//   · 6335 Tom Aspinall: his last UFC fight a no contest (no active streak);
//   · 263 Lucas Camacho: no UFC fight (the debutant of ficha-retransmision).

const RED = "rgb(255, 79, 86)"; // --tally-hot
const PLATE = "rgb(26, 26, 32)"; // --air-plate
const INK = "rgb(245, 243, 239)"; // --air-ink

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "la banda de la cabecera: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  await expect(page.locator("h1").first()).toBeVisible();
}

async function bandStyle(page: Page) {
  return page.locator(".fh .foco-cifra").evaluate((band) => {
    const s = getComputedStyle(band);
    return {
      ruleWidth: s.borderLeftWidth,
      ruleStyle: s.borderLeftStyle,
      ruleColor: s.borderLeftColor,
      background: s.backgroundColor,
      backgroundImage: s.backgroundImage,
    };
  });
}

test("Oliveira: la racha abre con una banda foco roja y una sola cifra, la XL de la página", async ({ page }) => {
  await open(page, "/fighters/6493");
  const band = page.locator(".fh .foco-cifra");
  await expect(band, "una sola banda en la cabecera").toHaveCount(1);
  await expect(page.locator(".fh__side > .foco-cifra:first-child"), "la banda abre la columna").toHaveCount(1);

  const style = await bandStyle(page);
  expect(style.ruleWidth).toBe("5px");
  expect(style.ruleStyle).toBe("solid");
  expect(style.ruleColor, "filete rojo (--tally-hot)").toBe(RED);
  expect(style.background, "placa lisa (--air-plate)").toBe(PLATE);
  expect(style.backgroundImage, "sin degradado (D5)").toBe("none");

  // the figure: the direct child of h2.racha-t, the page's one .num-xl, red
  const figure = band.locator("h2.titular.racha-t > b.num-xl");
  await expect(figure).toHaveCount(1);
  const label = (await band.locator("h2").getAttribute("aria-label")) ?? "";
  await expect(figure).toHaveText(label.split(" ")[0]);
  expect(Number(label.split(" ")[0])).toBeGreaterThan(0);
  expect(await figure.evaluate((b) => getComputedStyle(b).color)).toBe(RED);
  await expect(page.locator(".num-xl"), "una sola cifra XL en la página").toHaveCount(1);
  await expect(band.locator("b"), "una sola cifra en la banda").toHaveCount(1);

  // the squares stay grey (no red, no blue)
  const squares = await page.locator(".fh .racha .res").evaluateAll((marks) =>
    marks.map((m) => {
      const s = getComputedStyle(m);
      return `${s.backgroundColor} ${s.color}`;
    }),
  );
  expect(squares.length).toBeGreaterThan(0);
  for (const colours of squares) {
    expect(colours, "un cuadro de la racha se ha teñido").not.toMatch(/rgb\(210, 10, 10\)|rgb\(255, 79, 86\)|rgb\(90, 166, 245\)/);
  }
  await expectNoHorizontalOverflow(page, "/fighters/6493");
});

test("Oliveira a 1440: la cifra mide 120 px, como en la maqueta, y la banda no se sale de su columna", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "escritorio-dark", "el tamaño de escritorio");
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/fighters/6493");
  const figure = page.locator(".fh .foco-cifra .num-xl");
  expect(await figure.evaluate((b) => getComputedStyle(b).fontSize)).toBe("120px");
  const [band, side] = await Promise.all([
    page.locator(".fh .foco-cifra").boundingBox(),
    page.locator(".fh__side").boundingBox(),
  ]);
  expect(band!.x).toBeGreaterThanOrEqual(side!.x - 0.5);
  expect(band!.x + band!.width).toBeLessThanOrEqual(side!.x + side!.width + 0.5);
  await expectNoHorizontalOverflow(page, "/fighters/6493 a 1440");
});

test("a 390 la cifra mide 120 px, como en la maqueta, y nada desborda", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-dark", "el tamaño de móvil");
  await open(page, "/fighters/6493");
  expect(await page.locator(".fh .foco-cifra .num-xl").evaluate((b) => getComputedStyle(b).fontSize)).toBe("120px");
  const band = await page.locator(".fh .foco-cifra").boundingBox();
  expect(band!.x + band!.width).toBeLessThanOrEqual(390);
  await expectNoHorizontalOverflow(page, "/fighters/6493 a 390");
});

test("D2: una racha de derrotas lleva la misma banda roja de hoy", async ({ page }) => {
  await open(page, "/fighters/260");
  const band = page.locator(".fh .foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band.locator("h2")).toHaveAttribute("aria-label", /^\d+ derrotas? (seguidas)?/);
  expect((await bandStyle(page)).ruleColor).toBe(RED);
  const figure = band.locator("h2.racha-t > b.num-xl");
  await expect(figure).toHaveCount(1);
  expect(await figure.evaluate((b) => getComputedStyle(b).color), "el color de hoy: el rojo").toBe(RED);
});

test("sin racha activa: la banda sale sin cifra, con su texto", async ({ page }) => {
  await open(page, "/fighters/6335");
  const band = page.locator(".fh .foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveText("Sin racha activa");
  await expect(band.locator("b")).toHaveCount(0);
  expect((await bandStyle(page)).ruleColor, "filete en tinta, sin rojo").toBe(INK);
  await expect(page.locator(".num-xl")).toHaveCount(0);
});

test("debutante: la banda sin cifra dentro del estado vacío", async ({ page }) => {
  await open(page, "/fighters/263");
  const band = page.getByTestId("fighter-debutant").locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveText("Aún sin peleas en la UFC");
  await expect(band.locator("b")).toHaveCount(0);
  await expectNoHorizontalOverflow(page, "/fighters/263");
});

test("a 390 los botones van justo después del récord, antes del próximo combate y de la racha (orden de la maqueta)", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "movil-dark", "el orden del móvil");
  await open(page, "/fighters/6493");
  const [acts, side, rec] = await Promise.all([
    page.locator(".fh__acts").boundingBox(),
    page.locator(".fh__side").boundingBox(),
    page.locator(".fh .rec").boundingBox(),
  ]);
  expect(acts!.y, "los botones, por debajo del récord").toBeGreaterThanOrEqual(rec!.y + rec!.height - 0.5);
  expect(acts!.y + acts!.height, "los botones, antes de la racha y del próximo combate").toBeLessThanOrEqual(side!.y + 0.5);
  await expectNoHorizontalOverflow(page, "/fighters/6493 a 390");
});

test("«Última pelea»: el «·» entre el evento y la fecha nunca abre una línea él solo", async ({ page }) => {
  // Roque Conceição (6806): «Dana White's Contender Series: Season 10, Week 9»
  // fills the line at 1440 and the date wraps. The dot either stays at the end
  // of the event's line or, when the date starts its own, is clipped out.
  for (const url of ["/fighters/6806", "/fighters/6493"]) {
    for (const width of [390, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url);
      const ev = page.getByTestId("last-fight").locator(".lastf__ev");
      await expect(ev).toHaveCount(1);
      const m = await ev.evaluate((box) => {
        const dot = [...box.querySelectorAll('[aria-hidden="true"]')].find((n) => n.textContent?.trim() === "·");
        const b = box.getBoundingClientRect();
        const cs = getComputedStyle(box);
        const left = b.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
        const d = dot?.getBoundingClientRect();
        return { found: !!dot, left, dotLeft: d?.left ?? 0, dotRight: d?.right ?? 0, overflow: cs.overflowX };
      });
      expect(m.found, `${url} a ${width}: el separador`).toBe(true);
      const clipped = m.dotRight <= m.left + 0.5 && m.overflow !== "visible";
      const startsLine = m.dotLeft <= m.left + 2;
      expect(!startsLine || clipped, `${url} a ${width}: el «·» abre la línea (x=${m.dotLeft}, caja ${m.left})`).toBe(true);
    }
  }
});
