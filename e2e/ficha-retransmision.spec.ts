import { expect, test, type Page } from "@playwright/test";

import { expectNoHorizontalOverflow } from "./helpers";

// The fighter page in the Retransmisión design (s22, tanda 4, «ficha-orden»;
// final/ficha.html, DESIGN.md §12 and the owner's amendments of 28-nov):
//   · the cinta (results ticker) with its «▶ Shorts», and no strip above it;
//   · the «volver» to «Luchadores» at the top, ≥ 44 px tall on a phone;
//   · one h1 (the name), the streak in squares with the NEWEST ON THE LEFT;
//   · «Carrera» / «En la UFC» labelled, percentiles against his division;
//   · the whole history (UFC and outside it) with event and video per fight;
//   · a debutant with no fight: empty states, never a row of zeros;
//   · no horizontal overflow at 390 / 768 / 1024 / 1440.
// Run against the real database (read-only), like the rest of the suite: the
// checks are about structure, not this week's numbers.

const OLIVEIRA = "/fighters/6493";
// Lucas Camacho: in `fighters` (6-1-0, ufcstats), not a single row in `fights`,
// 7 fights outside the UFC in fight_history_espn and no news (read-only query,
// 1-dic-2026). u-i6e: until then it was 9133 (Kropschot, no fight anywhere),
// which is merged into 9150 on 2-dic and becomes a 308. No other profile in the
// base has no fight at all, so «Sin peleas registradas.» has no real case left.
const DEBUTANT = "/fighters/263";
// u-i6e: two real Bruno Silva. 7007 «Blindado» (middleweight) is never merged.
const HOMONYM = "/fighters/7007";

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "escritorio-dark" && testInfo.project.name !== "movil-light",
    "estructura y anchos: un proyecto de escritorio y uno móvil bastan",
  );
});

async function open(page: Page, url: string): Promise<void> {
  const response = await page.goto(url);
  expect(response?.status(), `${url} responde`).toBe(200);
  await expect(page.locator("h1").first()).toBeVisible();
}

test("la cinta de resultados con «Shorts» encabeza la ficha, sin la franja encima", async ({ page }) => {
  await open(page, OLIVEIRA);
  const ticker = page.locator("main .ticker");
  await expect(ticker).toHaveCount(1);
  await expect(page.locator("main .ticker__item").first()).toContainText(/gana a/);
  const shorts = page.locator("main .ticker__sh");
  await expect(shorts).toHaveCount(1);
  await expect(shorts).toHaveAttribute("aria-expanded", "false");
  await shorts.click();
  await expect(shorts).toHaveAttribute("aria-expanded", "true");
  const pop = page.locator("main .shpop");
  await expect(pop).toHaveAttribute("data-open", "true");
  await expect(pop.locator('a[href^="https://www.youtube.com/shorts/"]')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(shorts).toHaveAttribute("aria-expanded", "false");
  await expect(shorts).toBeFocused();
  // Two strips, never three: the header's strip is not drawn on this page.
  await expect(page.locator("[data-site-header] .c1__strip")).toHaveCount(0);
  await expect(page.locator("[data-site-header]")).toHaveClass(/(^|\s)c1--fused(\s|$)/);
});

test("presentación: un h1, el volver arriba y la racha con la más reciente a la IZQUIERDA", async ({ page }) => {
  await open(page, OLIVEIRA);
  const visibleH1 = await page.locator("h1").evaluateAll((hs) => hs.filter((h) => (h as HTMLElement).offsetParent).length);
  expect(visibleH1, "un solo h1 visible").toBe(1);
  await expect(page.locator("h1")).toHaveText(/Charles Oliveira/i);

  const back = page.locator("main a.back");
  await expect(back).toHaveCount(1);
  await expect(back).toHaveAttribute("href", "/fighters");
  const backBox = await back.boundingBox();
  const h1Box = await page.locator("h1").boundingBox();
  expect(backBox!.y, "el volver va encima del nombre").toBeLessThan(h1Box!.y);
  expect(backBox!.height, "el volver mide ≥ 44 px de alto").toBeGreaterThanOrEqual(44);

  await expect(page.locator(".rec__lbl")).toContainText("Carrera");
  await expect(page.getByTestId("ufc-record")).toContainText("En la UFC");

  // The streak: its first square (leftmost) is the most recent UFC fight.
  const squares = page.locator(".fh .racha li");
  expect(await squares.count()).toBeGreaterThan(0);
  const [first, second] = await squares.evaluateAll((lis) =>
    lis.slice(0, 2).map((li) => (li as HTMLElement).getBoundingClientRect().left),
  );
  expect(first, "el primer cuadro va a la izquierda").toBeLessThan(second);
  const firstUfcRow = page.locator('#historial li.hr[data-origin="ufc"]').first();
  const rival = (await firstUfcRow.locator(".hr__who b a, .hr__who b").first().textContent())?.replace("Título", "").trim() ?? "";
  await expect(squares.first()).toHaveAttribute("title", new RegExp(`ante ${rival.split(" ")[0]}`));
  await expect(page.locator(".fh .racha-t .num-xl")).toHaveCount(1);
  await expect(page.locator(".num-xl"), "una sola cifra XL en la página").toHaveCount(1);

  // Next bout and last fight (functions 3.9 and 3.10).
  await expect(page.getByTestId("last-fight")).toContainText("Última pelea");
});

test("rendimiento con percentiles, cómo gana rotulado y el historial completo con evento y vídeo", async ({ page }) => {
  await open(page, OLIVEIRA);
  await expect(page.getByTestId("fighter-percentiles").locator("li")).toHaveCount(5);
  await expect(page.getByTestId("wins-career")).toContainText("Carrera");
  await expect(page.getByTestId("wins-ufc")).toContainText("Solo UFC");

  const rows = page.locator("#historial li.hr");
  const total = await rows.count();
  expect(total, "Oliveira tiene más de diez peleas registradas").toBeGreaterThan(10);
  // Ten in sight, the rest folded but in the page (function 3.28).
  await expect(page.locator("#historial > .wrap > .hist li.hr")).toHaveCount(10);
  await expect(page.locator('#historial li.hr[data-origin="espn"]').first()).toBeAttached();
  // Every row: event link or name, promotion badge and a video link (3.29, 3.32).
  for (const row of await rows.all()) {
    await expect(row.locator("span.org[title]")).toHaveCount(1);
    await expect(row.locator("a.hr__video")).toHaveAttribute("href", /youtube\.com/);
  }
  await expect(page.locator('#historial li.hr[data-origin="ufc"] a[href^="/eventos/"]').first()).toBeAttached();
  // News or its empty state (3.36, 3.37).
  await expect(page.locator('[data-testid="fighter-news"], [data-testid="news-empty"]')).toHaveCount(1);
});

test("un debutante sin peleas en la UFC: estados vacíos, nunca una fila de ceros", async ({ page }) => {
  await open(page, DEBUTANT);
  await expect(page.getByTestId("fighter-debutant")).toBeVisible();
  await expect(page.getByTestId("fighter-debutant")).toContainText("Su carrera fuera de la UFC está en el historial");
  await expect(page.locator(".fh .racha")).toHaveCount(0);
  await expect(page.getByTestId("perf-empty")).toBeVisible();
  // His history is only from outside the UFC: no UFC row, and no empty state.
  await expect(page.locator('#historial li.hr[data-origin="espn"]').first()).toBeAttached();
  await expect(page.locator('#historial li.hr[data-origin="ufc"]')).toHaveCount(0);
  await expect(page.getByTestId("news-empty")).toBeVisible();
  // No zero dressed as a figure: no performance figures and no first-round 0.
  await expect(page.locator(".minis, .meter, .pctl")).toHaveCount(0);
  await expect(page.getByTestId("first-round")).not.toContainText(/^\s*0/);
});

// u-i6e: a real homonym carries its weight class in the h1 and the tab title,
// and that holds before and after the merges of 2-dic (7007 is never merged).
test("un homónimo real: el h1 y el título llevan su categoría", async ({ page }) => {
  await open(page, HOMONYM);
  const h1 = page.locator("h1");
  await expect(h1).toHaveCount(1);
  await expect(h1).toHaveText(/^\s*Bruno Silva · Peso Medio\s*$/);
  // The weight class is a smaller label inside the h1, not part of the name.
  await expect(h1.locator(".fh__homonym")).toHaveText(/^\s*·\s*Peso Medio\s*$/);
  await expect(page).toHaveTitle(/Bruno Silva · Peso Medio/);
});

// u-i6b/u-i6c: a merged duplicate is a REAL 308 to the profile that stays
// (next.config.ts, src/lib/merged-fighters.ts), read WITHOUT following it.
test("una ficha fusionada es un 308 a la que se queda: /fighters/9152 → /fighters/1807", async ({ request }) => {
  const res = await request.get("/fighters/9152", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers()["location"]).toMatch(/\/fighters\/1807$/);
});

for (const url of [OLIVEIRA, DEBUTANT, HOMONYM]) {
  test(`${url}: sin desbordes a 390, 768, 1024 y 1440, y táctiles ≥ 32 px a 768`, async ({ page }) => {
    for (const width of [390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, url);
      await expectNoHorizontalOverflow(page, `${url} a ${width} px`);
      if (width === 768) {
        const small = await page
          .locator("main .fh a, main .fh button, main #historial a")
          .evaluateAll((els) =>
            els
              .map((el) => {
                const r = (el as HTMLElement).getBoundingClientRect();
                return { text: (el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 40), w: r.width, h: r.height };
              })
              .filter((b) => b.w > 0 && b.h > 0 && (b.w < 32 || b.h < 32)),
          );
        expect(small, `${url} a 768: enlaces de menos de 32 px`).toEqual([]);
      }
    }
  });
}

// [b-regionales] review (7-dic): «Título WEF Global 17 and Kingdom Professional Fight NWPA» (Nursulton
// Ruziboev, 6996) was capped at 16rem (256 px), wider than the history row at 320 px (~217 px): the page
// scrolled sideways by 8 px. The plate is cut to the row; at 360 and 390 it already fitted.
test("la placa «Título <promotora larga>» no desborda la fila del historial a 320, 360 y 390", async ({ page }) => {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, "/fighters/6996");
    await expect(page.locator("main #historial .hr__tit").first()).toBeVisible();
    await expectNoHorizontalOverflow(page, `/fighters/6996 a ${width} px`);
  }
});

// banderas review (6-dic): option 3 («apretar la letra») was only from 901 px, and at 320-375 the
// longest surname of the base, Zabit Magomedsharipov (1256, 15 letters), was split «MAGOMEDSHARIPO»
// + «V». Measured letter by letter: no word of the h1 may break across two lines, at any width.
test("el apellido más largo de la base no se parte a media palabra, de 320 a 1440", async ({ page }) => {
  await open(page, "/fighters/1256");
  await page.evaluate(() => document.fonts.ready);
  for (const ancho of [320, 340, 360, 375, 390, 600, 900, 901, 1024, 1440]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    const partidas = await page.locator("h1.fh__name").evaluate((h1) => {
      const range = document.createRange();
      const rotas: string[] = [];
      const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? "";
        for (const match of text.matchAll(/\S+/g)) {
          const tops = new Set<number>();
          for (let i = match.index; i < match.index + match[0].length; i++) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const box = range.getBoundingClientRect();
            if (box.height) tops.add(Math.round(box.top / 4));
          }
          if (tops.size > 1) rotas.push(match[0]);
        }
      }
      return rotas;
    });
    expect(partidas, `a ${ancho} px se parte a media palabra`).toEqual([]);
  }
});
