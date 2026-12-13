import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// d-7 «A + C» · T8 · Noticias (Op-AC-foco-y-esquinas, section 9). One big story
// (a flat plate with a white rule on the left, photo and text side by side) and
// four cards, each with its 16:9 photo. D9: a story without a photo, or whose
// CDN blocks it, is a text card, never a broken image nor the old octagon. From
// the sixth story on, folded text rows. All of it inside ONE
// [data-testid=fighter-news] (ficha-retransmision.spec.ts:114). Read-only
// against the real database.

const OLIVEIRA = "/fighters/6493";
// Ilia Topuria: the most written-about fighter (43 stories on 11-dic-2026).
const TOPURIA = "/fighters/5828";

const AIR_PLATE = "rgb(26, 26, 32)";
const AIR_INK = "rgb(245, 243, 239)";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-dark",
    "estructura y color: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  await expect(page.locator('section[aria-labelledby="nw-t"]')).toBeAttached();
}

test("Oliveira: una noticia grande y cuatro tarjetas, cada una con su marco 16:9, en un solo fighter-news", async ({
  page,
}) => {
  await open(page, OLIVEIRA);
  const box = page.getByTestId("fighter-news");
  await expect(box).toHaveCount(1);
  await box.scrollIntoViewIfNeeded();
  await expect(box.locator(".nw--lead")).toHaveCount(1);
  await expect(box.locator(".nw--card")).toHaveCount(4);
  // five frames, each born with its photo (server-rendered <img>)
  const frames = box.locator(".nw__m");
  await expect(frames).toHaveCount(5);
  expect(await box.locator("img").count(), "las fotos de las noticias").toBeGreaterThan(0);
  for (const frame of await frames.all()) {
    if (!(await frame.isVisible())) continue; // a CDN that blocks it: the card is text (next test)
    const rect = (await frame.boundingBox())!;
    expect(Math.abs(rect.width / rect.height - 16 / 9), "marco 16:9").toBeLessThan(0.03);
  }
  // the big story: a flat plate with a white rule on the left
  const lead = box.locator(".nw--lead");
  const look = await lead.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, image: cs.backgroundImage, rule: cs.borderLeftColor, width: cs.borderLeftWidth };
  });
  expect(look.bg).toBe(AIR_PLATE);
  expect(look.image, "placa lisa, sin degradado (D5)").toBe("none");
  expect(look.rule).toBe(AIR_INK);
  expect(look.width).toBe("5px");
  // each story keeps its way out
  await expect(box.locator("a.nw__go")).toHaveCount(5);
  await expectNoHorizontalOverflow(page, `${OLIVEIRA} (noticias)`);
  const viewport = page.viewportSize()!;
  for (const item of await box.locator("li").all()) {
    const rect = (await item.boundingBox())!;
    expect(rect.x + rect.width, "la tarjeta cabe en la pantalla").toBeLessThanOrEqual(viewport.width + 1);
  }
});

test("Oliveira: si el CDN bloquea las fotos, las tarjetas se quedan en texto, sin octógono ni hueco", async ({
  page,
}) => {
  await page.route(/estaticos-marca\.com|espncdn\.com/, (route) =>
    route.request().resourceType() === "image" ? route.abort() : route.continue(),
  );
  await open(page, OLIVEIRA);
  const box = page.getByTestId("fighter-news");
  await box.scrollIntoViewIfNeeded();
  // lazy photos: bring each card into view so the browser asks for it (and fails)
  for (const item of await box.locator("li").all()) await item.scrollIntoViewIfNeeded();
  await expect(box.locator(".nw__m:visible")).toHaveCount(0);
  await expect(box.locator(".octagon:visible")).toHaveCount(0);
  // the stories are still there, as text
  await expect(box.locator(".nw--card")).toHaveCount(4);
  for (const heading of await box.locator("h3").all()) await expect(heading).toBeVisible();
});

test("Topuria: más de cinco noticias, cinco a la vista y el resto plegado dentro del mismo fighter-news", async ({
  page,
}) => {
  await open(page, TOPURIA);
  const box = page.getByTestId("fighter-news");
  await expect(box).toHaveCount(1);
  await expect(box.locator(".nw--lead")).toHaveCount(1);
  await expect(box.locator(".nw--card")).toHaveCount(4);
  const more = box.locator("details.nw-more");
  await expect(more).toHaveCount(1);
  const summary = more.locator("summary");
  const label = (await summary.textContent()) ?? "";
  const folded = Number(label.match(/Ver (\d+) noticias? más/)?.[1]);
  expect(folded, `«${label}»`).toBeGreaterThan(0);
  await expect(more.locator("li.nw-row")).toHaveCount(folded);
  await expect(more.locator("li.nw-row").first()).toBeHidden();
  await summary.click();
  await expect(more.locator("li.nw-row").first()).toBeVisible();
  // folded rows are text: no photo
  await expect(more.locator("img")).toHaveCount(0);
  await expectNoHorizontalOverflow(page, `${TOPURIA} (noticias abiertas)`);
});

// Between a phone and a desktop the photo goes above the text: it was capped at
// 620 px and left a grey hole at its right (81 px at 768, 133 at 820).
test("la noticia grande: la foto llega al borde cuando va encima del texto", async ({ page }) => {
  for (const width of [700, 768, 820, 860, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, OLIVEIRA);
    const lead = page.getByTestId("fighter-news").locator(".nw--lead");
    await lead.scrollIntoViewIfNeeded();
    const outer = (await lead.boundingBox())!;
    const photo = (await lead.locator(".nw__m").boundingBox())!;
    const text = (await lead.locator(".nw__b").boundingBox())!;
    if (text.y >= photo.y + photo.height - 1) {
      expect(Math.abs(outer.x + outer.width - (photo.x + photo.width)), `hueco a ${width}`).toBeLessThan(2);
    } else {
      expect(text.x, `al lado a ${width}`).toBeGreaterThanOrEqual(photo.x + photo.width - 1);
    }
  }
});

test("Conoce a…: la flecha de desplegar, a la altura del título", async ({ page }) => {
  await open(page, OLIVEIRA);
  const summary = page.locator("#info summary.more__s");
  await expect(summary.locator(".more__i")).toBeVisible();
  // one reading of the three boxes: nothing moves between them
  const m = await summary.evaluate((el) => {
    const arrow = el.querySelector(".more__i")!.getBoundingClientRect();
    const title = el.querySelector("h2")!.getBoundingClientRect();
    return { middle: arrow.top + arrow.height / 2, top: title.top, bottom: title.bottom, height: el.getBoundingClientRect().height };
  });
  expect(m.middle).toBeGreaterThan(m.top);
  expect(m.middle).toBeLessThan(m.bottom);
  expect(m.height).toBeGreaterThanOrEqual(44);
});
