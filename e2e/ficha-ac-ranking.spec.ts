import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» (Op-AC-foco-y-esquinas.dc.html, §6 «Trayectoria de ranking»),
// T6: the section opens with ONE «banda foco» (FocoCifra) whose figure is the
// headline's own (crítica A10): «#N» in red when the headline names a place
// (also out of the ranking), a gold «C» for a current champion, and no figure
// for an old champion («Fue campeón hasta…»). The band sits inside the
// aria-live zone, so a tab change swaps the figure and the words together.
// Read-only against the real database: the checks are about structure and
// colour, not this week's place.

// Charles Oliveira: lightweight (current) and the pound-for-pound (out of it
// since sept 2026) — two tabs (read-only query, 11-dic-2026).
const OLIVEIRA = "/fighters/6493";
// Islam Makhachev: welterweight champion today, his first tab.
const CHAMPION = "/fighters/6258";
// Khabib Nurmagomedov: lightweight champion until his last snapshot (2021),
// out of the ranking now: «Fue campeón hasta marzo de 2021».
const OLD_CHAMPION = "/fighters/7582";
// Bruno Silva (flyweight), out of the ranking months after his last snapshot.
const LONG_OUT = "/fighters/9152";

const RED = "rgb(255, 79, 86)"; // --tally-hot (= --acc)
const GOLD = "rgb(244, 183, 64)"; // --gold

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "estructura y colores: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<Locator> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  const rk = page.locator("main .rk");
  await expect(rk).toHaveCount(1);
  return rk;
}

const color = (l: Locator) => l.evaluate((el) => getComputedStyle(el).color);
const ruleColor = (l: Locator) => l.evaluate((el) => getComputedStyle(el).borderLeftColor);

/** The figure must be the place the words name: «#9» ⇔ «… número 9 …». */
function expectFigureFromWords(figure: string, words: string): void {
  const n = figure.replace(/^#/, "");
  expect(figure, "la cifra es «#N»").toMatch(/^#\d+$/);
  expect(words, `las palabras nombran el ${n} de la cifra`).toMatch(new RegExp(`(^|\\D)${n}(\\D|$)`));
}

test("Oliveira: una sola banda foco abre la trayectoria, con «#N» rojo sacado de su propio titular", async ({ page }) => {
  const rk = await open(page, OLIVEIRA);
  const band = rk.locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  // it opens the section: before the tabs and the chart, inside the aria-live zone
  await expect(rk.locator(":scope > .rk__foco[aria-live='polite'] > .foco-cifra")).toHaveCount(1);
  expect(await rk.evaluate((el) => el.firstElementChild?.className)).toBe("rk__foco");

  const fig = band.locator(".titular > b.num-foco");
  await expect(fig).toHaveCount(1);
  const figure = (await fig.textContent())?.trim() ?? "";
  const words = (await band.locator(".foco-cifra__txt").textContent()) ?? "";
  expectFigureFromWords(figure, words);
  expect(await color(fig)).toBe(RED);
  expect(await ruleColor(band)).toBe(RED);
  // the words in plain ink (the mock-up): no second red figure inside them
  await expect(band.locator(".foco-cifra__txt b")).toHaveCount(0);
  // the big figure is aria-hidden: the sentence already says the number
  await expect(fig.locator("span[aria-hidden='true']")).toHaveCount(1);
  // the old loose headline is gone
  await expect(rk.locator(".titular--b")).toHaveCount(0);
  await expectNoHorizontalOverflow(page, OLIVEIRA);
});

test("Oliveira: al cambiar de pestaña cambian la cifra y las palabras, dentro de la zona aria-live", async ({ page }) => {
  const rk = await open(page, OLIVEIRA);
  const tabs = rk.getByRole("tab");
  await expect(tabs).toHaveCount(2);
  const band = rk.locator(".rk__foco[aria-live='polite'] .foco-cifra");
  const before = (await band.locator(".foco-cifra__txt").textContent()) ?? "";

  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(band.locator(".foco-cifra__txt")).not.toHaveText(before);
  await expect(band).toHaveCount(1);
  // the pound-for-pound tab: out of it, but its headline names a place, so it keeps its figure
  const fig = band.locator(".titular > b.num-foco");
  await expect(fig).toHaveCount(1);
  expectFigureFromWords((await fig.textContent())?.trim() ?? "", (await band.locator(".foco-cifra__txt").textContent()) ?? "");
  await expect(band.locator(".foco-cifra__txt")).toContainText("libra por libra");
});

test("campeón actual: «C» en oro y el filete de la banda en oro", async ({ page }) => {
  const rk = await open(page, CHAMPION);
  const band = rk.locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveClass(/foco-cifra--belt/);
  const fig = band.locator(".titular > b.num-foco.t-belt");
  await expect(fig).toHaveText("C");
  expect(await color(fig)).toBe(GOLD);
  expect(await ruleColor(band)).toBe(GOLD);
  await expectNoHorizontalOverflow(page, CHAMPION);
});

test("excampeón fuera del ranking («Fue campeón hasta…»): la banda sin cifra", async ({ page }) => {
  const rk = await open(page, OLD_CHAMPION);
  const band = rk.locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band.locator(".foco-cifra__txt")).toContainText(/^Fue campeón hasta /);
  await expect(band.locator(".titular > b")).toHaveCount(0);
  // «campeón» keeps its gold in the words
  expect(await color(band.locator(".foco-cifra__txt b.t-belt"))).toBe(GOLD);
});

// d-7: Fiorot, Tsarukyan and Kape opened with a giant red «#1» while being the
// 3 and the 2. The figure is the place where the chart ends: today's.
test("la cifra grande es su puesto de hoy, nunca su mejor puesto", async ({ page }) => {
  for (const url of ["/fighters/1798", "/fighters/1698", "/fighters/6179"]) {
    const rk = await open(page, url);
    const panel = rk.locator(".rk__panel:not([hidden])");
    const end = ((await panel.locator(".now text").first().textContent()) ?? "").trim();
    if (!end.startsWith("#")) continue; // champion now: «C»
    await expect(rk.locator(".foco-cifra b.num-foco"), `${url}: la cifra`).toHaveText(end);
  }
});

test("el título ganado va en oro en el gráfico y en la lista, y los momentos llenan el ancho", async ({ page }) => {
  const rk = await open(page, OLIVEIRA);
  const panel = rk.locator(".rk__panel:not([hidden])");
  await expect(panel.locator(".hitos li", { hasText: "Gana el título" }).locator(".n--belt")).toHaveCount(1);
  const gold = await panel.locator(".hitos .n--belt").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(gold).toBe(GOLD);
  expect(await panel.locator(".mk--belt:visible rect").first().evaluate((el) => getComputedStyle(el).fill)).toBe(GOLD);

  const list = (await panel.locator(".hitos").boundingBox())!;
  const boxes = await Promise.all((await panel.locator(".hitos li").all()).map(async (li) => (await li.boundingBox())!));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  expect(Math.abs(list.x + list.width - right), "sin columna vacía a la derecha").toBeLessThan(2);
});

test("pestañas sueltas: 6 px entre ellas y 44 px de alto", async ({ page }) => {
  const rk = await open(page, OLIVEIRA);
  const tabs = rk.getByRole("tab");
  const a = (await tabs.nth(0).boundingBox())!;
  const b = (await tabs.nth(1).boundingBox())!;
  expect(a.height).toBeGreaterThanOrEqual(44);
  expect(b.x - (a.x + a.width)).toBeCloseTo(6, 0);
});

test("fuera del ranking: el último número cabe en el gráfico y no tapa la etiqueta final", async ({ page }) => {
  // Kowalkiewicz (6584), Adesanya (7090, libra por libra), Oliveira (6493, libra por libra)
  for (const url of [LONG_OUT, "/fighters/6584", "/fighters/7090", OLIVEIRA]) {
    const rk = await open(page, url);
    const tabs = rk.getByRole("tab");
    if (await tabs.count()) await tabs.last().click();
    const panel = rk.locator(".rk__panel:not([hidden])");
    const box = (await panel.boundingBox())!;
    const label = (await panel.locator(".now text:visible").boundingBox())!;
    expect(label.x + label.width, `${url}: la etiqueta cabe`).toBeLessThanOrEqual(box.x + box.width + 1);
    for (const mark of await panel.locator(".mk:visible rect").all()) {
      const m = (await mark.boundingBox())!;
      expect(m.x + m.width, `${url}: el número cabe`).toBeLessThanOrEqual(box.x + box.width + 1);
      const w = Math.min(m.x + m.width, label.x + label.width) - Math.max(m.x, label.x);
      const h = Math.min(m.y + m.height, label.y + label.height) - Math.max(m.y, label.y);
      expect(w > 1 && h > 1, `${url}: un número encima de la etiqueta (${w}×${h})`).toBe(false);
    }
  }
});
