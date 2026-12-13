import { expect, test, type Locator, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» (T4): «Cómo gana» keeps the drawing of option C (the owner's
// choice, Op-AC-foco-y-esquinas section 4):
//   · a bare headline (no plate, no rule: crítica A7) whose figure is the red
//     as text, at the size of its words;
//   · ONE method in red in both bars and in the legend: the one he wins by
//     most over his CAREER (D4, crítica A8), the same as the headline's; the
//     red segment carries WHITE letters (contrast, crítica C);
//   · KO in ink, decision hollow, the first-round fact in white.
// Against the real base (read-only): the checks tie the figures to each other,
// not to this week's numbers.

const OLIVEIRA = "/fighters/6493"; // 10 KO, 22 sum., 5 dec. (11-dic-2026)
const MERAB = "/fighters/6204"; // Merab Dvalishvili: 3 KO, 2 sum., 16 dec.
const TOPURIA = "/fighters/5828";
const SOLDIC = "/fighters/9137"; // Roberto Soldić: one submission among 22 wins, the thinnest segment
const PEREIRA = "/fighters/6601"; // Alex Pereira: 11 KO, 0 sum., 2 dec.

const RED_TEXT = "rgb(255, 79, 86)"; // --tally-hot (= --acc)
const RED_FILL = "rgb(210, 10, 10)"; // --tally-fill
const WHITE = "rgb(255, 255, 255)";
const INK = "rgb(245, 243, 239)"; // --air-ink
const NONE = "rgba(0, 0, 0, 0)";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "colores y estructura: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string) {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  const section = page.locator('section[aria-labelledby="w-t"]');
  await section.scrollIntoViewIfNeeded();
  await expect(section).toBeVisible();
  return section;
}

/** A computed style, read in the page (the property goes as an argument: a
 *  closure would not survive the trip to the browser). */
const css = (locator: Locator, prop: string) =>
  locator.evaluate((node, p) => getComputedStyle(node).getPropertyValue(p), prop);

test("Oliveira: titular C sin placa, la sumisión en rojo en las dos barras y en la leyenda", async ({ page }) => {
  const section = await open(page, OLIVEIRA);

  // the headline: bare, one figure, red as text
  const band = section.locator(".foco-cifra");
  await expect(band).toHaveCount(1);
  await expect(band).toHaveClass(/foco-cifra--bare/);
  expect(await css(band, "background-color")).toBe(NONE);
  expect(await css(band, "border-left-width")).toBe("0px");
  const figure = section.locator(".titular.wins-t > b");
  await expect(figure).toHaveCount(1);
  expect(await css(figure, "color")).toBe(RED_TEXT);
  await expect(section.locator(".titular.wins-t")).toContainText(/victorias,\s*por sumisión/);
  // the figure is no bigger than its words (option C, not the 84-128 px of the bands)
  const [figSize, txtSize] = await section
    .locator(".titular.wins-t")
    .evaluate((t) => [
      parseFloat(getComputedStyle(t.querySelector("b")!).fontSize),
      parseFloat(getComputedStyle(t).fontSize),
    ]);
  expect(figSize).toBe(txtSize);
  expect(txtSize).toBeGreaterThanOrEqual(32);
  expect(txtSize).toBeLessThanOrEqual(48);

  // one dominant, the headline's: submission
  await expect(section.locator(".wins")).toHaveAttribute("data-dominant", "sub");
  const top = section.locator(".seg.seg--top");
  await expect(top).toHaveCount(2);
  await expect(section.locator(".seg--sub.seg--top")).toHaveCount(2);
  for (const seg of await top.all()) {
    expect(await css(seg, "background-color")).toBe(RED_FILL);
    expect(await css(seg, "color")).toBe(WHITE);
  }
  // the career bar's red figure IS the headline's figure
  const careerTop = (await section.getByTestId("wins-career").locator(".seg--top b").textContent()) ?? "";
  expect(careerTop.trim()).toMatch(new RegExp(`^${(await figure.textContent())?.trim()} `));

  // the rest stays grey: KO ink, decision hollow
  for (const ko of await section.locator(".seg--ko").all()) {
    expect(await css(ko, "background-color")).toBe(INK);
  }
  for (const dec of await section.locator(".seg--dec").all()) {
    expect(await css(dec, "background-color")).toBe(NONE);
  }

  // the legend: one red swatch, the same method
  const legendTop = section.locator(".wbar__legend .is-top");
  await expect(legendTop).toHaveCount(1);
  await expect(legendTop).toContainText("Sumisión");
  expect(await css(legendTop.locator("i"), "background-color")).toBe(RED_FILL);

  // the first-round fact in white, no red
  const fact = section.getByTestId("first-round").locator(".num");
  if ((await fact.count()) > 0) expect(await css(fact, "color")).toBe(INK);

  // no more than two red figures in the headline (entonación), nothing overflows
  await expect(section.locator(".titular > b")).toHaveCount(1);
  await expectNoHorizontalOverflow(page, `${OLIVEIRA} (Cómo gana)`);
});

test("ningún texto de las barras sale cortado: cada palabra entera o no está, y la cifra siempre", async ({ page }) => {
  // «5 de», «4 KO/», «1 s» on a phone: the words used to be clipped by the bar.
  for (const [name, url] of [
    ["Oliveira", OLIVEIRA],
    ["Topuria", TOPURIA],
    ["Soldić", SOLDIC],
  ]) {
    const section = await open(page, url);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      // toPass: while the page still streams, a resize can be read half styled.
      await expect(async () => {
        const segs = await section.locator(".seg").evaluateAll((nodes) =>
          nodes.map((seg) => {
            const box = seg.getBoundingClientRect();
            const clip = seg.querySelector("b")!.getBoundingClientRect();
            return [...seg.querySelectorAll("b > span")].map((word) => {
              const r = word.getBoundingClientRect();
              return {
                text: word.textContent,
                // display: none, or on the second line that the bar does not show
                hidden: r.width === 0 || r.top >= clip.bottom - 1,
                whole:
                  r.left >= box.left && r.right <= box.right + 0.5 && r.top >= clip.top - 1 && r.bottom <= clip.bottom + 1,
              };
            });
          }),
        );
        expect(segs.length, `${name}: hay barras`).toBeGreaterThan(0);
        for (const [figure, ...words] of segs) {
          expect(figure, `${name} a ${width}: la cifra «${figure.text}» se ve entera`).toMatchObject({
            hidden: false,
            whole: true,
          });
          for (const word of words) {
            expect(word.hidden || word.whole, `${name} a ${width}: «${figure.text} ${word.text}» cortado`).toBe(true);
          }
        }
      }).toPass({ timeout: 5_000 });
      await expectNoHorizontalOverflow(page, `${url} a ${width} px (Cómo gana)`);
    }
  }
});

test("Merab: gana a los puntos, y la decisión es la roja (D4)", async ({ page }) => {
  const section = await open(page, MERAB);
  await expect(section.locator(".wins")).toHaveAttribute("data-dominant", "dec");
  await expect(section.locator(".titular.wins-t")).toContainText("a los puntos");
  await expect(section.getByTestId("wins-career").locator(".seg--dec.seg--top")).toHaveCount(1);
  await expect(section.locator(".seg--top:not(.seg--dec)")).toHaveCount(0);
  await expect(section.locator(".wbar__legend .is-top")).toContainText("Decisión");
});

test("Pereira: gana por KO, y el KO es el rojo", async ({ page }) => {
  const section = await open(page, PEREIRA);
  await expect(section.locator(".wins")).toHaveAttribute("data-dominant", "ko");
  await expect(section.locator(".titular.wins-t")).toContainText("por KO");
  const ko = section.getByTestId("wins-career").locator(".seg--ko.seg--top");
  await expect(ko).toHaveCount(1);
  expect(await css(ko, "background-color")).toBe(RED_FILL);
  expect(await css(ko, "color")).toBe(WHITE);
  await expect(section.locator(".wbar__legend .is-top")).toContainText("KO / TKO");
});
