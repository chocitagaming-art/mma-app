import { expect, test, type Page } from "@playwright/test";

import { esperarHidratacion, expectNoHorizontalOverflow, fakeYouTubeEmbeds, needsUfcTvLoop } from "./helpers";

// The home's polish of 14-dic-2026 against final/v2/portada.html, measured in
// the browser: portada-5, portada-8, portada-11, portada-14 and juez-14. One
// project is enough: each test sets its own widths.

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "movil-dark", "sets its own widths: one project");
  await fakeYouTubeEmbeds(page);
});

const open = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await esperarHidratacion(page);
};

test("portada-5: «Última pelea» has the letter of the cells beside it, and its longest words fit", async ({ page }) => {
  for (const width of [320, 390, 820, 1440]) {
    await open(page, width);
    const seen = await page.evaluate(() => {
      const cells = [...document.querySelectorAll<HTMLElement>(".ctape .ctape__c")];
      const cell = (label: string) => cells.find((c) => c.textContent?.includes(label));
      const last = cell("Última pelea");
      const height = cell("Altura");
      if (!last || !height) return null;
      const style = (el: Element) => {
        const s = getComputedStyle(el);
        return `${s.fontFamily} ${s.fontWeight} ${s.fontSize}`;
      };
      const probe = (color: string) => {
        const s = document.createElement("i");
        s.style.color = color;
        last.append(s);
        const out = getComputedStyle(s).color;
        s.remove();
        return out;
      };
      const inks = [probe("var(--ink)"), probe("var(--ink-2)"), probe("var(--ink-3)")];
      const values = [...last.querySelectorAll<HTMLElement>(".v")];
      const out = {
        same: values.map((v) => style(v) === style(height.querySelector(".v")!)),
        inks: values.map((v) => inks.includes(getComputedStyle(v).color)),
        clash: [] as string[],
      };
      // The longest words any fighter can have in these two cells.
      for (const label of ["Última pelea", "Guardia"]) {
        const c = cell(label)!;
        const vs = [...c.querySelectorAll<HTMLElement>(".v")];
        const key = [...c.children].find((e) => !e.classList.contains("v"))!;
        for (const word of label === "Guardia" ? ["Ortodoxa", "Cambiante"] : ["Sin resultado", "Derrota"]) {
          for (const v of vs) {
            const text = [...v.childNodes].find((n) => n.nodeType === 3);
            if (text) text.textContent = word;
          }
          // Width, the text's; height, the box's (the font's own box is taller than its line).
          const boxes = vs.map((v) => {
            const r = document.createRange();
            r.selectNodeContents(v);
            const [x, y] = [r.getBoundingClientRect(), v.getBoundingClientRect()];
            return new DOMRect(x.left, y.top, x.width, y.height);
          });
          const box = c.getBoundingClientRect();
          const k = document.createRange();
          k.selectNodeContents(key);
          const kr = new DOMRect(k.getBoundingClientRect().left, key.getBoundingClientRect().top, k.getBoundingClientRect().width, key.getBoundingClientRect().height);
          const hit = (a: DOMRect, b: DOMRect) =>
            a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          if (boxes.some((b) => b.left < box.left - 1 || b.right > box.right + 1)) out.clash.push(`${word}: out`);
          if (hit(boxes[0], boxes[1]) || boxes.some((b) => hit(b, kr))) out.clash.push(`${word}: overlaps`);
        }
      }
      return out;
    });
    test.skip(seen === null, "no face-off in the home right now");
    expect(seen!.same, `letter at ${width}`).toEqual([true, true]);
    expect(seen!.inks, `colour at ${width}`).toEqual([true, true]);
    expect(seen!.clash, `words at ${width}`).toEqual([]);
  }
});

test("juez-14: the squares of «Favorito de las casas» stay in one row, whatever the card", async ({ page }) => {
  await open(page, 1440);
  // the same box lives in that card's own page, with its own CSS (evento.css)
  const card = await page.locator('.hres a[href^="/eventos/"]').first().getAttribute("href");
  for (const [where, width] of [null, card].flatMap((w) => [320, 390, 820, 1000, 1440].map((n) => [w, n] as const))) {
    if (where === null) await open(page, width);
    else {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(where.split("#")[0]);
      await page.locator(".evd:not(.carga) h1").first().waitFor();
    }
    const list = page.locator(where === null ? ".hres .acierto__cells" : ".evd .acierto__cells");
    test.skip((await list.count()) === 0, "the last card has no favourites to count");
    const rows = await list.evaluate((el) => {
      const measure = () => {
        const boxes = [...el.children].map((c) => c.getBoundingClientRect());
        const box = el.getBoundingClientRect();
        return {
          rows: new Set(boxes.map((b) => Math.round(b.top))).size,
          out: boxes.some((b) => b.right > box.right + 1),
          min: Math.round(Math.min(...boxes.map((b) => b.width))),
        };
      };
      const now = measure();
      while (el.children.length < 15) el.append(el.children[0].cloneNode(true)); // the biggest card
      return [now, measure()];
    });
    for (const r of rows) {
      expect(r.rows, `rows at ${width}`).toBe(1);
      expect(r.out, `out of the box at ${width}`).toBe(false);
      expect(r.min, `square at ${width}`).toBeGreaterThanOrEqual(12);
    }
  }
});

test("portada-8: «Preliminares» opens without moving what is above, and its faces wait until then", async ({ page }) => {
  for (const width of [390, 1440]) {
    await open(page, width);
    const fold = page.locator(".hres details.prel");
    // Skips only when the whole card fits on the board: the section's line says how many fights it had.
    const meta = (await page.locator(".hres .rotulo__m").textContent()) ?? "";
    const fights = Number(/(\d+) peleas?$/.exec(meta.trim())?.[1]);
    expect(fights, meta).toBeGreaterThan(0);
    test.skip(fights <= (await page.locator(".hres .wrap > ol.board > li").count()), "the whole card is on the board");
    await expect(fold).toHaveCount(1);
    const summary = fold.locator("summary");
    await expect(summary).toHaveText(/^(Preliminares|Resto de la cartelera) \(\d+ combates?\)$/);
    expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const rows = fold.locator("ol.board > li");
    const total = Number((await summary.textContent())!.match(/\((\d+)/)![1]);
    await expect(rows).toHaveCount(total);
    await summary.scrollIntoViewIfNeeded();
    await expect(rows.first()).toBeHidden();
    const loaded = () => fold.locator(".fr__av img").evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);
    expect(await loaded(), "faces downloaded while folded").toBe(0);
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(rows.last()).toBeVisible();
    await expectNoHorizontalOverflow(page, `preliminares abiertas a ${width}`);
    await expect.poll(loaded).toBeGreaterThan(0);
  }
});

test("portada-14: UFC TV's label sits in the corner, like the channel's, with no «Toca para ver»", async ({ page }) => {
  for (const width of [320, 390, 1440]) {
    await open(page, width);
    await needsUfcTvLoop(page);
    const plate = page.locator(".hvids .tv--live .tv__bug");
    await expect(plate).toBeVisible();
    const [p, screen] = [(await plate.boundingBox())!, (await page.locator(".hvids .tv--live .tv__screen").boundingBox())!];
    expect(p.x - screen.x).toBeLessThanOrEqual(12);
    expect(p.y - screen.y).toBeLessThanOrEqual(12);
    expect(p.x + p.width).toBeLessThanOrEqual(screen.x + screen.width);
    await expect(page.locator(".hvids").getByText(/Toca para/)).toHaveCount(0);
  }
});

test("portada-11: on a phone every row is compact and the stance is not there", async ({ page }) => {
  for (const width of [360, 390]) {
    await open(page, width);
    const rows = page.locator("#p4p-panel-masculino .p4r");
    test.skip((await rows.count()) === 0, "no pound for pound list");
    for (const height of await rows.evaluateAll((l) => l.map((r) => r.getBoundingClientRect().height))) {
      expect(height, `row at ${width}`).toBeLessThanOrEqual(150);
    }
    for (const stance of await page.locator(".p4r__meta--stance").all()) await expect(stance).toBeHidden();
  }
});
