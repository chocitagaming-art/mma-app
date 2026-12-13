import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» · T5 · Silueta de golpes (Op-AC-foco-y-esquinas, section 5).
// The band opens with ONE protagonist figure on a flat plate with its rule,
// in the corner code of the duels (D7): what he lands is red (his corner),
// what he receives is blue (the rivals'). In the lede, his figure red and the
// rivals' blue. The two figures go grey; only the zone the headline speaks of
// takes its side's colour. Read-only against the real database.

// Charles Oliveira: lands 565/246/143 (59/26/15 %), receives 658/168/74
// (73/19/8 %). The biggest figure is the 73 % he receives at the head → blue.
const OLIVEIRA = "/fighters/6493";
// Sean Strickland: lands 81 % at the head, receives at most 42 % → red.
const STRICKLAND = "/fighters/7083";

const BAND = 'section[aria-labelledby="sl-t"]';
const NBSP = " ";

const TALLY_FILL = "rgb(210, 10, 10)";
const TALLY_HOT = "rgb(255, 79, 86)";
const BLUE_HOT = "rgb(90, 166, 245)";
const INK_3 = "rgb(154, 150, 160)";
const INK_2 = "rgb(194, 190, 183)";
const PLATE = "rgb(26, 26, 32)";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "color y estructura: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  // visible, not just attached: the section streams in inside a hidden box (~0.2 s)
  // and has no size until React puts it in its place
  await expect(page.locator(BAND)).toBeVisible();
}

const style = (loc: Locator) =>
  loc.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, color: cs.color, border: cs.borderLeftColor, borderTop: cs.borderTopColor };
  });

test("Oliveira: la banda foco de la silueta, «73 %» en azul (lo que recibe) sobre la placa con su filete azul", async ({
  page,
}) => {
  await open(page, OLIVEIRA);
  const band = page.locator(`${BAND} .foco-cifra`);
  await expect(band).toHaveCount(1);
  await expect(band).toHaveClass(/foco-cifra--blue/);
  const figure = band.locator(".titular > b.num-foco");
  await expect(figure).toHaveText(`73${NBSP}%`);
  await expect(band.locator(".titular")).toContainText(/de lo que le conectan va a la cabeza/i);
  expect((await style(figure)).color).toBe(BLUE_HOT);
  const plate = await style(band);
  expect(plate.border, "el filete de la izquierda, en azul").toBe(BLUE_HOT);
  expect(plate.bg, "placa lisa (D5)").toBe(PLATE);
  // one band, one headline in the section
  await expect(page.locator(`${BAND} .titular`)).toHaveCount(1);
});

test("Oliveira: en la entradilla, su 59 % en rojo y el 73 % de los rivales en azul", async ({ page }) => {
  await open(page, OLIVEIRA);
  const lede = page.locator(`${BAND} .foco-cifra small`);
  await expect(lede).toHaveText(
    `Reparte menos a la cabeza: 59${NBSP}% de lo que conecta, frente al 73${NBSP}% de lo que recibe.`,
  );
  const his = lede.locator("b:not(.t-blue)");
  const theirs = lede.locator("b.t-blue");
  await expect(his).toHaveText(`59${NBSP}%`);
  await expect(theirs).toHaveText(`73${NBSP}%`);
  expect((await style(his)).color).toBe(TALLY_HOT);
  expect((await style(theirs)).color).toBe(BLUE_HOT);
});

test("Oliveira: las siluetas en gris, la cabeza de «Recibe» en azul, y las muestras rojo/azul junto a «Lanza»/«Recibe»", async ({
  page,
}) => {
  await open(page, OLIVEIRA);
  const offense = page.locator(`${BAND} .sil__col--o`);
  const defense = page.locator(`${BAND} .sil__col--d`);
  await expect(offense.getByRole("heading", { name: "Lanza", exact: true })).toBeAttached();
  await expect(defense.getByRole("heading", { name: "Recibe", exact: true })).toBeAttached();
  expect((await style(offense.locator("h3 .sw--r"))).bg).toBe(TALLY_FILL);
  expect((await style(defense.locator("h3 .sw--b"))).border).toBe(BLUE_HOT);

  await expect(offense.locator(".body__z--hot")).toHaveCount(0);
  for (const zone of await offense.locator(".body__z:not(.body__z--base)").all()) {
    expect((await style(zone)).bg, "Lanza en gris").toBe(INK_3);
  }
  const hot = defense.locator(".body__z--hot");
  await expect(hot).toHaveCount(1);
  await expect(hot).toHaveClass(/body__z--h\b/);
  expect((await style(hot)).bg).toBe(BLUE_HOT);
  for (const zone of await defense.locator(".body__z:not(.body__z--base):not(.body__z--hot)").all()) {
    expect((await style(zone)).bg, "el resto de Recibe en gris").toBe(INK_3);
  }
  // the label of the hot zone, in blue too
  expect((await style(defense.locator(".body__lab--hot .num"))).color).toBe(BLUE_HOT);
});

test("Strickland: su mayor cifra es lo que lanza, «81 %» en rojo, y la cabeza de «Lanza» en rojo", async ({ page }) => {
  await open(page, STRICKLAND);
  const band = page.locator(`${BAND} .foco-cifra`);
  await expect(band).toHaveClass(/foco-cifra--key/);
  const figure = band.locator(".titular > b.num-foco");
  await expect(figure).toHaveText(`81${NBSP}%`);
  expect((await style(figure)).color).toBe(TALLY_HOT);
  expect((await style(band)).border).toBe(TALLY_HOT);
  await expect(band.locator(".titular")).toContainText(/de lo que conecta va a la cabeza/i);
  const hot = page.locator(`${BAND} .sil__col--o .body__z--hot`);
  await expect(hot).toHaveCount(1);
  expect((await style(hot)).bg).toBe(TALLY_FILL);
  await expect(page.locator(`${BAND} .sil__col--d .body__z--hot`)).toHaveCount(0);
});

test("Oliveira: las barras de Distancia, Clinch y Suelo van en gris en las dos columnas (ni tinta blanca ni rojo)", async ({
  page,
}) => {
  // The d-13 drawing painted «Lanza»'s bars in --ink, the brightest thing of
  // the column; the mock-up has no white there (meta 2: the rest goes grey).
  await open(page, OLIVEIRA);
  for (const col of ["o", "d"]) {
    const bars = page.locator(`${BAND} .sil__col--${col} .pos .tr i`);
    expect(await bars.count(), `columna ${col}: sus barras de posición`).toBeGreaterThan(0);
    for (const bar of await bars.all()) expect((await style(bar)).bg, `columna ${col}`).toBe(INK_3);
  }
});

test("Oliveira: solo la cifra protagonista lleva color; las demás (zonas, totales, posiciones) en gris y el total a 28 px", async ({
  page,
}) => {
  await open(page, OLIVEIRA);
  const grey = page.locator(
    `${BAND} .body__lab:not(.body__lab--hot) .num, ${BAND} .sil__tot .num, ${BAND} .pos .num`,
  );
  // 5 zones (the sixth is the hot one), 2 totals, 6 positions
  await expect(grey).toHaveCount(13);
  for (const figure of await grey.all()) expect((await style(figure)).color).toBe(INK_2);
  for (const total of await page.locator(`${BAND} .sil__tot .num`).all()) {
    expect(await total.evaluate((el) => getComputedStyle(el).fontSize)).toBe("28px");
  }
});

test("Oliveira: de 600 px en adelante los datos van al lado de la figura; en el móvil, debajo", async ({ page }) => {
  await open(page, OLIVEIRA);
  for (const width of [390, 600, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const column = page.locator(`${BAND} .sil__col--o`);
    const label = (await column.locator(".body__lab").first().boundingBox())!;
    const data = (await column.locator(".sil__rest").boundingBox())!;
    if (width >= 600) expect(data.x, `a ${width}: al lado`).toBeGreaterThan(label.x + label.width);
    else expect(data.y, `a ${width}: debajo`).toBeGreaterThan(label.y + label.height);
    await expectNoHorizontalOverflow(page, `${OLIVEIRA} a ${width} px`);
  }
});

test("Oliveira: sin desbordes a 390 y 1440", async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, OLIVEIRA);
    await expectNoHorizontalOverflow(page, `${OLIVEIRA} a ${width} px`);
  }
});
