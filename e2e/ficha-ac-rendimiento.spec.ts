import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» (T3, Op-AC-foco-y-esquinas §3): the fighter page's «Perfil de
// rendimiento». One protagonist figure in its «banda foco» (SLpM in red, «y
// recibe» SApM in blue); a duel with him red and filled against the blue hatch
// of what he takes; the minis and the meters in grey, with a swatch on the two
// per-minute figures; and the percentiles as a radar, his red pentagon against
// the blue dashed one of the division's 50th percentile, next to the bars (a
// figure under 50 goes grey, D6).
// Structure and colours, not this week's numbers: run against the real base
// (read-only), like the rest of the suite.

const OLIVEIRA = "/fighters/6493";
// Lucas Camacho: no UFC fight, so no performance at all (ficha-retransmision.spec.ts).
const DEBUTANT = "/fighters/263";

const RED_TEXT = "rgb(255, 79, 86)"; // --tally-hot: red as text or line
const RED_FILL = "rgb(210, 10, 10)"; // --tally-fill: the red fill
const BLUE = "rgb(90, 166, 245)"; // --blue-hot
const GREY_FILL = "rgb(154, 150, 160)"; // --air-ink-3
const INK_2 = "rgb(194, 190, 183)"; // --air-ink-2

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "estructura y colores: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<Locator> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  await expect(page.locator("h1").first()).toBeVisible();
  return page.locator('section[aria-labelledby="pf-t"]');
}

const css = (locator: Locator, property: string) =>
  locator.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property);

test("la banda foco: los golpes que conecta en rojo, «y recibe» en azul, y la cifra se oye una sola vez", async ({
  page,
}) => {
  const perf = await open(page, OLIVEIRA);
  const band = perf.locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveClass(/(^|\s)foco-cifra--key(\s|$)/);

  // The figure: the DIRECT child of the .titular (entonacion.spec counts `:scope > b`).
  const figure = band.locator(".titular > b.num-foco");
  await expect(figure).toHaveCount(1);
  await expect(figure).toHaveText(/^\d+,\d{2}$/);
  expect(await css(figure, "color")).toBe(RED_TEXT);

  // «y recibe 3,05»: the other side, in blue.
  const received = band.locator(".titular b.t-blue");
  await expect(received).toHaveCount(1);
  await expect(received).toHaveText(/^\d+,\d{2}$/);
  expect(await css(received, "color")).toBe(BLUE);

  // Crítica E: «3,23 · Conecta 3,23…» must not be read twice. What a screen
  // reader gets (the text outside aria-hidden) carries the figure once. The
  // blue «y recibe» figure is left out of the count: it may equal the red one.
  const figureText = (await figure.textContent())!.trim();
  const spoken = await band.locator(".titular").evaluate((titular) => {
    const out: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) out.push(node.textContent ?? "");
      else if (node instanceof Element && node.getAttribute("aria-hidden") !== "true" && !node.classList.contains("t-blue"))
        node.childNodes.forEach(walk);
    };
    walk(titular);
    return out.join(" ").replace(/\s+/g, " ");
  });
  expect(spoken.split(figureText).length - 1, `«${spoken}» lee la cifra una sola vez`).toBe(1);
  expect(spoken).toMatch(/recibe/);

  // The legend: him (red swatch) and the other side (blue hatch).
  const legend = band.locator(".foco-cifra__aside");
  await expect(legend.locator(".sw--r")).toHaveCount(1);
  await expect(legend.locator(".sw--b")).toHaveCount(1);
  await expect(legend).toContainText("Oliveira");
});

test("duelo de golpeo y minis: él en rojo lleno, lo que recibe en azul rayado; los medidores en gris", async ({
  page,
}) => {
  const perf = await open(page, OLIVEIRA);
  const values = perf.locator(".duel__v .num");
  await expect(values).toHaveCount(2);
  expect(await css(values.nth(0), "color")).toBe(RED_TEXT);
  expect(await css(values.nth(1), "color")).toBe(BLUE);

  const landed = perf.locator(".dbar .a");
  const absorbed = perf.locator(".dbar .b");
  expect(await css(landed, "background-color")).toBe(RED_FILL);
  await expect(absorbed).toHaveClass(/(^|\s)hb(\s|$)/);
  expect(await css(absorbed, "border-top-color")).toBe(BLUE);
  await expect(perf.locator(".dbar-cap")).toContainText("Recibe (rayado)");

  // SLpM with the red swatch, SApM with the blue hatch; the minis' figures in grey.
  await expect(perf.locator(".minis .sw--r")).toHaveCount(1);
  await expect(perf.locator(".minis .sw--b")).toHaveCount(1);
  for (const dd of await perf.locator(".minis dd").all()) expect(await css(dd, "color")).toBe(INK_2);

  // The meters: grey fills (only the duels carry colour).
  const fills = perf.locator(".perf .meter__fill");
  expect(await fills.count()).toBeGreaterThan(0);
  for (const fill of await fills.all()) expect(await css(fill, "background-color")).toBe(GREY_FILL);
});

test("percentiles: el radar con su pentágono rojo frente al P50 azul discontinuo, y las barras con su marca en el 50", async ({
  page,
}) => {
  await open(page, OLIVEIRA);
  const pctl = page.getByTestId("fighter-percentiles");
  // Five rows still (ficha-retransmision.spec.ts): the radar is drawn without <li>.
  await expect(pctl.locator("li")).toHaveCount(5);

  const radar = pctl.locator("svg.prad");
  await expect(radar).toHaveCount(1);
  await expect(radar).toHaveAttribute("role", "img");
  await expect(radar).toHaveAttribute("aria-label", /percentil 50/);
  await expect(radar.locator(".prad__own")).toHaveCount(1);
  await expect(radar.locator(".prad__dot")).toHaveCount(5);
  const p50 = radar.locator(".prad__p50");
  await expect(p50).toHaveCount(1);
  expect(await css(p50, "stroke")).toBe(BLUE);
  expect(await css(p50, "stroke-dasharray")).not.toBe("none");
  expect(await css(radar.locator(".prad__own"), "stroke")).toBe(RED_TEXT);

  // Each bar: red fill, the blue mark at 50, the figure red from 50 up and grey below (D6).
  for (const li of await pctl.locator("li").all()) {
    const value = Number((await li.locator(".num").textContent())?.trim());
    expect(Number.isFinite(value)).toBe(true);
    expect(await css(li.locator(".pctl__fill"), "background-color")).toBe(RED_FILL);
    expect(await css(li.locator(".pctl__p50"), "background-color")).toBe(BLUE);
    expect(await css(li.locator(".num"), "color"), `percentil ${value}`).toBe(value >= 50 ? RED_TEXT : INK_2);
  }
  await expectNoHorizontalOverflow(page, "ficha de Oliveira, rendimiento");
});

test("percentiles: un 100 cabe en su columna a 390 y a 1440", async ({ page }) => {
  await open(page, OLIVEIRA);
  const figure = page.getByTestId("fighter-percentiles").locator("li .num").first();
  // Nobody has a 100 today, but the formula allows it.
  await figure.evaluate((el) => {
    el.textContent = "100";
  });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const [wide, box] = await figure.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(wide, `a ${width} px`).toBeLessThanOrEqual(box);
  }
});

test("a 768 la cifra va a la izquierda, su titular al lado y la leyenda debajo; el «VS», a la altura del texto", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 900 });
  const perf = await open(page, OLIVEIRA);
  const box = async (selector: string) => (await perf.locator(selector).first().boundingBox())!;
  const figure = await box(".foco-cifra .num-foco");
  const words = await box(".foco-cifra__txt");
  const legend = await box(".foco-cifra__aside");
  expect(words.x).toBeGreaterThan(figure.x + figure.width);
  expect(legend.y).toBeGreaterThanOrEqual(words.y + words.height);
  const versus = await box(".duel__k");
  const value = await box(".duel__v .num");
  expect(versus.y, "el «VS» por debajo de las cifras").toBeGreaterThanOrEqual(value.y + value.height);
});

test("percentiles sin datos (Soldić): el aviso deja aire bajo la raya del título", async ({ page }) => {
  await open(page, "/fighters/9137");
  const pctl = page.getByTestId("fighter-percentiles");
  const empty = pctl.locator(".empty");
  test.skip((await empty.count()) === 0, "Soldić ya tiene tres peleas con estadísticas");
  const title = (await pctl.locator(".sub").boundingBox())!;
  expect((await empty.boundingBox())!.y - (title.y + title.height)).toBeGreaterThanOrEqual(19);
});

test("un debutante sin peleas en la UFC: ni banda foco ni radar en el rendimiento", async ({ page }) => {
  const perf = await open(page, DEBUTANT);
  await expect(page.getByTestId("perf-empty")).toBeVisible();
  await expect(perf.locator(".foco-cifra")).toHaveCount(0);
  await expect(perf.locator("svg.prad")).toHaveCount(0);
});
